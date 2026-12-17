"""Convert Bambu's deposited support moves to plate-relative preview segments."""
import base64
import gzip
import math
import re
import struct

WORD = re.compile(rb'([XYIJE])([-+]?(?:\d+\.?\d*|\.\d+))')


def arc(x, y, nx, ny, i, j, clockwise):
    """Tessellate relative-centre arcs within 0.04 mm chord error."""
    radius = math.hypot(i, j)
    if radius:
        start = math.atan2(-j, -i)
        end = math.atan2(ny-y-j, nx-x-i)
        sign = -1 if clockwise else 1
        sweep = (sign * (end-start)) % math.tau or math.tau
        steps = min(4096, math.ceil(sweep / math.sqrt(.32/radius)))
        for k in range(1, steps):
            angle = start + sign * sweep * k / steps
            yield x+i+radius*math.cos(angle), y+j+radius*math.sin(angle)
    yield nx, ny


def support_paths(path, transform):
    # Undo any in-plane arrangement performed on the single combined STL.
    a,b,_,c,d,_,_,_,_,cx,cy,_ = map(float, transform.split())
    def point(x,y):
        return round(100*((x-cx)*a+(y-cy)*b)), round(100*((x-cx)*c+(y-cy)*d))
    x = y = z = height = None
    support = False
    data = bytearray()
    with path.open('rb') as lines:
        for line in lines:
            if line.startswith(b'; Z_HEIGHT:'):
                z = float(line.split()[2])
            elif line.startswith(b'; LAYER_HEIGHT:'):
                height = float(line.split()[2])
            elif line.startswith(b'; FEATURE:'):
                support = line.lower().startswith((b'; feature: support', b'; feature: raft'))
            elif z is not None and line.startswith((b'G0 ',b'G1 ',b'G2 ',b'G3 ')):
                move = line.partition(b';')[0]
                if b' X' not in move and b' Y' not in move:
                    continue
                words = {key:float(value) for key,value in WORD.findall(move)}
                nx,ny = words.get(b'X',x), words.get(b'Y',y)
                if support and words.get(b'E',0)>0 and x is not None and y is not None:
                    ends = [(nx,ny)]
                    if line[1:2] in (b'2',b'3'):
                        ends = arc(x,y,nx,ny,words.get(b'I',0),words.get(b'J',0),line[1:2]==b'2')
                    start = point(x,y)
                    for px,py in ends:
                        end = point(px,py)
                        if end != start:
                            if len(data) >= 12000000:
                                return None  # do not show a truncated preview
                            data.extend(struct.pack('<hhhhH',*start,*end,round((z-(height or 0)/2)*100)))
                        start = end
                x,y = nx,ny
    return base64.b64encode(gzip.compress(data,compresslevel=2)).decode() if data else None
