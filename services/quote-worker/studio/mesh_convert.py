"""Geometry-only import. Run in an empty job directory with input.mesh."""
import math
import os
from pathlib import Path
import resource
import struct
import zipfile
from defusedxml import ElementTree
from isolated import restrict

MAX = 50 << 20
LIMIT = (MAX - 84) // 50
FACE = struct.Struct('<12fH')


def require(ok):
    if not ok:
        raise ValueError('Invalid or unsupported geometry')


def obj(lines):
    points = []
    for line in lines:
        fields = line.partition('#')[0].split()
        if not fields:
            continue
        if fields[0] == 'v':
            require(len(fields) == 4 and len(points) < 1500000)
            points.append(tuple(map(float, fields[1:])))
        elif fields[0] == 'f':
            require(len(fields) in (4, 5))
            indices = [int(v.split('/')[0]) for v in fields[1:]]
            require(all(i and abs(i) <= len(points) for i in indices))
            face = [points[i-1 if i > 0 else i] for i in indices]
            yield face[:3]
            if len(face) == 4:
                yield [face[0], face[2], face[3]]
        else:
            require(fields[0] in ('vt','vn','s','o','g','mtllib','usemtl'))


def stl(source):
    header = source.read(84)
    count = int.from_bytes(header[80:84], 'little')
    if 84 + 50 * count == os.fstat(source.fileno()).st_size:
        for _ in range(count):
            values = FACE.unpack(source.read(50))
            yield [values[i:i+3] for i in (3,6,9)]
        return
    source.seek(0)
    lines = (line.split() for line in source if line.strip())
    inside = False
    for line in lines:
        if line[0] == b'solid':
            require(not inside)
            inside = True
        elif line[0] == b'endsolid':
            require(inside)
            inside = False
        else:
            require(inside and line[:2] == [b'facet', b'normal'] and len(line)==5)
            require(next(lines,None) == [b'outer',b'loop'])
            face = []
            for _ in range(3):
                vertex = next(lines, [])
                require(len(vertex)==4 and vertex[0]==b'vertex')
                face.append(tuple(map(float,vertex[1:])))
            require(next(lines,None)==[b'endloop'] and next(lines,None)==[b'endfacet'])
            yield face
    require(not inside)


def three_mf(source):
    with zipfile.ZipFile(source) as archive:
        entries = archive.infolist()
        require(len(entries)<=256 and sum(i.file_size for i in entries)<=100<<20)
        names = set()
        for entry in entries:
            name = entry.filename.lower()
            require(name not in names and not name.startswith('/') and '..' not in name.split('/')
                    and '\\' not in name and not entry.flag_bits & 1
                    and entry.file_size <= 150 * max(1,entry.compress_size)
                    and entry.compress_type in (0,8))
            names.add(name)
        models = [i for i in entries if i.filename.lower().endswith('.model')]
        require(len(models)==1 and models[0].file_size<=32<<20)
        root = ElementTree.fromstring(archive.read(models[0]), forbid_dtd=True)
    ns = '{http://schemas.microsoft.com/3dmanufacturing/core/2015/02}'
    require(root.tag==ns+'model' and not root.get('requiredextensions'))
    scale = dict(micron=.001,millimeter=1,centimeter=10,inch=25.4,foot=304.8,meter=1000)[root.get('unit','millimeter')]
    objects = {}
    for item in root.findall(ns+'resources/'+ns+'object'):
        key = item.attrib['id']
        require(key not in objects)
        objects[key] = item
    budget = 10000

    def expand(ref, stack):
        nonlocal budget
        budget -= 1
        key = ref.attrib['objectid']
        require(budget>=0 and len(stack)<24 and key not in stack)
        require(not any(k.endswith('}path') for k in ref.attrib))
        node = objects[key]
        require(node.get('type','model')=='model')
        m = list(map(float,ref.get('transform','1 0 0 0 1 0 0 0 1 0 0 0').split()))
        require(len(m)==12 and all(map(math.isfinite,m)))
        det = sum(m[i]*(m[3+(i+1)%3]*m[6+(i+2)%3]-m[3+(i+2)%3]*m[6+(i+1)%3]) for i in range(3))
        require(math.isfinite(det) and det!=0)
        def faces():
            mesh = node.find(ns+'mesh')
            if mesh is None:
                for child in node.findall(ns+'components/'+ns+'component'):
                    yield from expand(child, stack+(key,))
                return
            require(node.find(ns+'components') is None)
            points = [tuple(float(v.attrib[c]) for c in 'xyz') for v in mesh.findall(ns+'vertices/'+ns+'vertex')]
            for t in mesh.findall(ns+'triangles/'+ns+'triangle'):
                ids = [int(t.attrib[c]) for c in ('v1','v2','v3')]
                require(min(ids)>=0)
                yield [points[i] for i in ids]
        for face in faces():
            yield [tuple(x*m[i]+y*m[i+3]+z*m[i+6]+m[i+9] for i in range(3))
                   for x,y,z in (face if det>0 else reversed(face))]
    for ref in root.findall(ns+'build/'+ns+'item'):
        if ref.get('printable','1') in ('0','false'):
            continue
        for face in expand(ref, ()):
            yield [tuple(c*scale for c in p) for p in face]


def convert(path, output):
    require(0 < path.stat().st_size <= MAX)
    with path.open('rb') as source, output.open('xb') as target:
        prefix = source.read(256).lstrip()
        source.seek(0)
        if prefix.startswith(b'PK'):
            faces = three_mf(source)
        elif prefix.startswith(b'solid') or path.stat().st_size == 84+50*int.from_bytes(source.peek(84)[80:84],'little'):
            faces = stl(source)
        else:
            faces = obj(line.decode('utf8') for line in source)
        target.write(bytes(84))
        count = 0
        for count, face in enumerate(faces,1):
            coords = [x for p in face for x in p]
            require(count<=LIMIT and all(abs(x)<=100000 for x in coords))
            a,b,c = face
            u,v = [[p[i]-a[i] for i in range(3)] for p in (b,c)]
            n = [u[i-2]*v[i-1]-u[i-1]*v[i-2] for i in range(3)]
            length = math.hypot(*n)
            require(length>0)
            target.write(FACE.pack(*(x/length for x in n),*coords,0))
        require(count>0)
        target.seek(80)
        target.write(struct.pack('<I',count))


if __name__ == '__main__':
    restrict(os.getcwd())
    resource.setrlimit(resource.RLIMIT_CPU,(45,45))
    resource.setrlimit(resource.RLIMIT_AS,(2<<30,2<<30))
    resource.setrlimit(resource.RLIMIT_FSIZE,(MAX,MAX))
    convert(Path('input.mesh'),Path('converted.stl'))
