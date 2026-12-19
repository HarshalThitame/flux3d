"""Private worker entry point for priority formats. Never accepts caller paths."""
import hashlib
import math
from pathlib import Path
import struct
import subprocess
import sys
import tempfile


def prepare(original: bytes, allowed=None):
    if not 0 < len(original) <= 50 << 20:
        raise ValueError('Choose a non-empty file up to 50 MiB.')
    header = original[:256]
    cad = header.lstrip().startswith(b'ISO-10303-21;') or (
        header[72:73] == b'S' and header[73:80].lstrip(b' 0') == b'1')
    detected = ('step' if header.lstrip().startswith(b'ISO-10303-21;') else 'iges') if cad else (
        '3mf' if header.lstrip().startswith(b'PK') else 'obj')
    if allowed is not None and detected not in allowed:
        raise ValueError('Format disabled')
    kind = 'cad' if cad else 'mesh'
    script = Path(__file__).resolve().with_name(kind + '_convert.py')
    with tempfile.TemporaryDirectory() as work:
        folder = Path(work)
        (folder / ('input.' + kind)).write_bytes(original)
        try:
            subprocess.run([sys.executable, '-B', str(script)], cwd=work, env={},
                           stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                           stderr=subprocess.DEVNULL, timeout=60, check=True)
        except (subprocess.TimeoutExpired, subprocess.CalledProcessError) as exc:
            raise ValueError('Unable to convert this model. Check the geometry or export a simpler file.') from exc
        output = folder / 'converted.stl'
        if output.is_symlink() or not output.is_file() or not 134 <= output.stat().st_size <= 50 << 20:
            raise ValueError('Invalid converted file.')
        data = output.read_bytes()
    if len(data) != 84 + 50 * struct.unpack_from('<I',data,80)[0]:
        raise ValueError('Incomplete conversion.')
    for face in struct.iter_unpack('<12fH',data[84:]):
        if not all(math.isfinite(c) and abs(c)<=100000 for c in face[:12]):
            raise ValueError('Invalid coordinates.')
    return hashlib.sha256(original).hexdigest(), data


if __name__ == '__main__':
    # File descriptor 1 carries binary STL only.
    _, model = prepare(sys.stdin.buffer.read((50 << 20) + 1), sys.argv[1].split(",") if len(sys.argv)>1 else None)
    sys.stdout.buffer.write(model)
