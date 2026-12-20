"""Loopback-only Bambu Studio workbench for trusted local STL files."""
import json
import os
import math
import struct
from support_paths import support_paths
import zipfile
from xml.etree import ElementTree
import sys

import re
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BBL = Path('/snap/bambu-studio/current/opt/bambu-studio/resources/profiles/BBL')
LAYERS = {'0.28':'Extra Draft','0.20':'Standard','0.12':'Fine','0.08':'Extra Fine'}
PROCESSES = {
    'A1': LAYERS, 'X1C': LAYERS,
    'A2L': {'0.24': 'Standard', '0.20': 'Standard', '0.12': 'High Quality', '0.08': 'High Quality'},
}
# Both printers offer these layer labels. Each loads its own machine-specific JSON.
PROCESSES['X2D'] = PROCESSES['A2L']
VOLUME = {'X2D':(256,256,261),'X1C':(256,256,250),'A1': (256,256,256), 'A2L': (330,320,325)}
MATERIALS = {'ABS':'Generic ABS','ASA':'Generic ASA','PLA':'Bambu PLA Basic', 'PETG':'Generic PETG', 'TPU':'Generic TPU', 'PLA Matte':'Bambu PLA Matte', 'PLA Basic':'Bambu PLA Basic'}

def machine_name(printer):
    return 'Bambu Lab X1 Carbon' if printer=='X1C' else 'Bambu Lab '+printer

def profile(group, name):
    data = json.loads((BBL/group/(name+'.json')).read_text())
    parent = data.pop('inherits', None)
    for item in data.pop("include", []):
        for key, value in profile(group,item).items():
            if key not in ("name","instantiation","version","type"):
                data.setdefault(key,value)
    if parent:
        data = profile(group, parent) | data
    data['version'] = json.loads(BBL.with_suffix('.json').read_text())['version']
    return data

def slice_stl(work, layer='0.20', material='PLA', options=None, printer='A1'):
    if printer not in PROCESSES or material not in MATERIALS:
        raise ValueError
    if material in ('ABS','ASA') and printer not in ('X1C','X2D'):
        raise ValueError
    machine = profile('machine', machine_name(printer)+' 0.4 nozzle')
    process = profile('process', layer+'mm '+PROCESSES[printer][layer]+' @BBL '+printer)
    label = MATERIALS[material] + ' @BBL ' + printer
    if printer=='X1C' and label.startswith('Generic '):
        label=MATERIALS[material]
    if printer=='X2D' or (printer=='A2L' and label.startswith('Bambu PLA')):
        label+=' 0.4 nozzle'
    filament = profile('filament', label)
    # X1C also carries high-flow values. Keep the second channel intact.
    for key,value in (options or {}).items():
        original=process.get(key)
        process[key]=[value,*original[1:]] if isinstance(original,list) else value
    for name, data in [('machine',machine),('process',process),('filament',filament)]:
        (work/(name+'.json')).write_text(json.dumps(data))
    cmd = ['bambu-studio','--curr-bed-type','Textured PEI Plate','--load-settings',
           f'{work}/machine.json;{work}/process.json','--load-filaments',str(work/'filament.json'),
           '--orient','0','--arrange','1','--slice','0','--outputdir',str(work),'--export-3mf','result.3mf',str(work/'part.stl')]
    if os.environ.get('FLUX_ISOLATED') == '1':
        cmd = [sys.executable, '-I', str(ROOT/'isolated.py'), *cmd[1:]]
    # Stream only fixed stage identifiers. Never relay model paths or CLI logs.
    import threading
    stages = [(b'Slicing volumes', 'layers'), (b'Generating walls', 'walls'),
              (b'Preparing fill surfaces', 'infill'), (b'detect_overhangs]', 'overhangs'),
              (b'Support generator - Start', 'supports'),
              (b'Tree support overhang detection done', 'supports'),
              (b'Generating support', 'supports'),
              (b'Exporting G-code...', 'gcode')]
    with subprocess.Popen([*cmd, '--debug', '3'], cwd=work, stdout=subprocess.PIPE,
                          stderr=subprocess.STDOUT) as process:
        def monitor():
            seen = set()
            while line := process.stdout.readline(4096):
                for marker, stage in stages:
                    if marker in line and stage not in seen:
                        seen.add(stage)
                        if stage != 'supports' or supports_enabled:
                            print(stage, file=sys.stderr, flush=True)
        supports_enabled = (options or {}).get('enable_support') == '1'
        reader = threading.Thread(target=monitor, daemon=True)
        reader.start()
        try:
            process.wait(timeout=120)
        except subprocess.TimeoutExpired:
            process.kill()
            raise
        reader.join()
        return process

LIMIT = 50 * 1024**2

def material_split(path, header, grams, has_support):
    """Estimate the mass allocation, keeping Bambu's reported total authoritative."""
    if '; use_relative_e_distances = 1\n' not in header:
        return None
    length = re.search(r'; total filament length \[mm\] : ([0-9.]+)', header)
    if not length:
        return None
    total_mm = float(length[1])
    groups = {'model': 0., 'support': 0., 'other': 0.}
    model_features = {'inner wall', 'outer wall', 'overhang wall', 'sparse infill',
                      'internal solid infill', 'top surface', 'bottom surface',
                      'bridge', 'internal bridge', 'floating vertical shell',
                      'gap infill', 'ironing'}
    # Only deposited toolpaths count. Ignore startup, travel, retract and prime moves.
    extrude = re.compile(rb' E([+]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+))(?:\s|$)')
    group = None
    with path.open('rb') as stream:
        for line in stream:
            if line.startswith(b'; FEATURE: '):
                feature = line[11:].strip().decode(errors='replace').lower()
                if feature in model_features:
                    group = 'model'
                elif feature.startswith(('support', 'raft')):
                    group = 'support'
                elif feature in ('skirt', 'brim', 'skirt/brim', 'prime tower', 'wipe tower'):
                    group = 'other'
                else:
                    group = None
            elif group and line.startswith((b'G1 ', b'G2 ', b'G3 ')):
                move = line.split(b';',1)[0]
                if b' X' in move or b' Y' in move:
                    match = extrude.search(move)
                    if match:
                        groups[group] += float(match[1])
    measured = sum(groups.values())
    if (total_mm <= 0 or groups['model'] <= 0 or
        abs(measured-total_mm) > max(0.5, total_mm*.02) or
        bool(groups['support']) != has_support):
        return None
    # Proportionally absorb rounding/flow differences across known features.
    cents = round(round(grams,2)*100)
    support = round(cents*groups['support']/measured)
    other = round(cents*groups['other']/measured)
    return dict(model=(cents-support-other)/100,support=support/100,other=other/100)

def calculate(data, params):
    layer = params['layer']
    material = params['material']
    printer = params.get('printer', 'A1')
    if printer not in PROCESSES or layer not in PROCESSES[printer] or material not in MATERIALS:
        raise ValueError
    if len(data) < 134 or 84 + 50*struct.unpack_from('<I',data,80)[0] != len(data):
        raise ValueError
    lo, hi = [math.inf]*3, [-math.inf]*3
    for triangle in struct.iter_unpack('<12fH',memoryview(data)[84:]):
        if not all(math.isfinite(n) and abs(n) <= 1e5 for n in triangle[:-1]):
            raise ValueError
        for axis in range(3):
            values = triangle[3+axis:12:3]
            lo[axis] = min(lo[axis], *values)
            hi[axis] = max(hi[axis], *values)
    if any(not 0 < high-low <= limit+1e-5 for low, high, limit in zip(lo,hi,VOLUME[printer])):
        raise ValueError
    def integer(key, lo, hi):
        number = int(params[key])
        if not lo <= number <= hi:
            raise ValueError
        return str(number)
    support = params['support']
    if support not in ('off','tree','normal','auto') or params.get('pattern') not in (None,'grid','gyroid','cubic','honeycomb'):
        raise ValueError
    options = dict(sparse_infill_density=integer('infill',0,95)+'%',
                   wall_loops=integer('walls',1,8),
                   enable_support='0' if support=='off' else '1',
                   support_type='normal(auto)' if support=='normal' else 'tree(auto)',
                   brim_type={'auto':'auto_brim','none':'no_brim','outer':'outer_only'}[params['brim']])
    if 'pattern' in params:
        options['sparse_infill_pattern']=params['pattern']
    if support in ('auto','off'):
        options.pop('support_type')
    if support=='off' and int(params.get('raft_layers',0)):
        raise ValueError
    for field, allowed in {
        'seam_position': ('aligned','back','nearest','random'),
        'wall_generator': ('classic','arachne'),
        'ironing_type': ('no ironing','top'),
    }.items():
        if field in params:
            if params[field] not in allowed:
                raise ValueError
            options[field]=params[field]
    if 'raft_layers' in params:
        options['raft_layers']=integer('raft_layers',0,3)
    if 'support_threshold_angle' in params:
        options['support_threshold_angle']=integer('support_threshold_angle',0,90)
    for field in ['sparse_infill_speed','outer_wall_speed','inner_wall_speed','initial_layer_speed','top_shell_layers','bottom_shell_layers']:
        if params.get(field):
            options[field] = integer(field,1,12 if field.endswith('layers') else 300)
    # Snap cannot access the host /tmp. Use a private, non-hidden home directory.
    with tempfile.TemporaryDirectory(dir=Path.home(),prefix='flux-slice-') as tmp:
        work = Path(tmp)
        (work/'part.stl').write_bytes(data)
        result = slice_stl(work,layer,material,options,printer)
        if result.returncode:

            raise ValueError
        report = json.loads((work/'result.json').read_text())
        plate, = report['sliced_plates']
        filament, = plate['filaments']
        with (work/'plate_1.gcode').open('rb') as stream:
            header = stream.read(131072).decode(errors='replace')
        layers = int(re.search(r'; total layer number: (\d+)',header)[1])
        seconds = plate['total_predication']
        grams = filament['total_used_g']
        if not (0 < seconds < 1e8 and 0 < grams < 1e5 and layers > 0):
            raise ValueError
        if float(re.search(r'; layer_height = ([\d.]+)',header)[1]) != float(layer):
            raise ValueError
        for key,value in {'printer_model':machine_name(printer),'filament_type':material.split()[0], **options}.items():
            field=re.search(r'^; '+re.escape(key)+r' = ([^,;\n]+)',header,re.M)
            if not field or field[1].strip()!=value:
                print('Unconfirmed setting',key,file=sys.stderr)
                raise ValueError
        version = re.search(r'^; BambuStudio ([0-9.]+)',header,re.M)[1]
        weight = float(re.search(r'; total filament weight \[g\] : ([0-9.]+)',header)[1])
        if abs(weight-grams)>.02:
            raise ValueError
        with zipfile.ZipFile(work/'result.3mf') as archive:
            build=ElementTree.fromstring(archive.read('3D/3dmodel.model'))
            placement=build.find('.//{*}build/{*}item').attrib['transform']
            metadata=ElementTree.fromstring(archive.read('Metadata/slice_info.config'))
        spool,=metadata.iter('filament')
        if abs(float(spool.attrib['used_g'])-grams)>.02:
            raise ValueError
        support_used=spool.attrib['used_for_support']
        if support_used not in ('true','false'):
            raise ValueError
        print("metrics", file=sys.stderr, flush=True)
        split=material_split(work/'plate_1.gcode',header,grams,support_used=='true')
        message=str(plate.get('warning_message') or '').lower()
        needs_support = support=='off' and any(s in message for s in (
            'floating cantilever', 'floating regions', 'enable support generation', 'floating parts'))
        paths=None
        if support_used=='true' and params.get('paths')=='1':
            paths=support_paths(work/'plate_1.gcode',placement)
        return dict(paths=paths,needsSupport=needs_support,split=split,printer=printer,support=support_used=='true',seconds=round(seconds),grams=round(grams,2),layers=layers,
                    warning=bool(plate.get('warning_message')), version=version,material=material,layer=layer,
                    dimensions=[round(b-a,2) for a,b in zip(lo,hi)])

if __name__ == '__main__':
    os.nice(8)
    os.sched_setaffinity(0,sorted(os.sched_getaffinity(0))[:4])
    try:
        params = json.loads(sys.argv[1])
        data = sys.stdin.buffer.read(LIMIT+1)
        if len(data)>LIMIT:
            raise ValueError
        print(json.dumps(calculate(data,params),allow_nan=False))
    except subprocess.TimeoutExpired:
        sys.exit(124)
    except (KeyError,ValueError,TypeError,IndexError,OSError):
        sys.exit(1)
