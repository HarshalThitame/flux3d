import io
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import unittest
import zipfile


def archive(model, name='3D/3dmodel.model'):
    data = io.BytesIO()
    with zipfile.ZipFile(data,'w') as z:
        z.writestr(name,model)
        z.writestr('ignored.gcode','M104 S300')
    return data.getvalue()


class Conversion(unittest.TestCase):
    def run_job(self, data, reject=False):
        with tempfile.TemporaryDirectory() as work:
            path = Path(work)
            (path/'input.mesh').write_bytes(data)
            result = subprocess.run([sys.executable,'-B',str(Path(__file__).resolve().with_name('mesh_convert.py'))],
                                    cwd=work,env={},capture_output=True,timeout=15)
            if reject:
                self.assertNotEqual(result.returncode,0)
                return
            self.assertEqual(result.returncode,0,result.stderr)
            return (path/'converted.stl').read_bytes()

    def test_obj_binary_ascii(self):
        out = self.run_job(b'v 0 0 0\nv 10 0 0\nv 0 20 0\nf -3 -2 -1')
        self.assertEqual(len(out),134)
        self.assertEqual(struct.unpack_from('<9f',out,96),(0,0,0,10,0,0,0,20,0))
        self.assertEqual(self.run_job(out),out)
        self.assertEqual(self.run_job(b"""solid test
facet normal 0 0 1
outer loop
vertex 0 0 0
vertex 10 0 0
vertex 0 20 0
endloop
endfacet
endsolid test"""),out)

    def test_three_mf(self):
        model = """<model xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" unit="inch">
        <resources><object id="1"><mesh><vertices><vertex x="0" y="0" z="0"/>
        <vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/></vertices>
        <triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object>
        <object id="2"><components><component objectid="1" transform="1 0 0 0 1 0 0 0 1 2 0 0"/>
        </components></object></resources><build><item objectid="1"/><item objectid="2"/></build></model>"""
        out = self.run_job(archive(model))
        self.assertEqual(len(out),184)
        self.assertAlmostEqual(struct.unpack_from('<f',out,108)[0],25.4,places=4)
        self.assertAlmostEqual(struct.unpack_from('<f',out,146)[0],50.8,places=4)
        self.run_job(archive(model,'../bad.model'),True)
        self.run_job(archive('<!DOCTYPE model>'+model),True)
        self.run_job(archive(model.replace('component objectid="1"','component objectid="2"')),True)

    def test_invalid(self):
        for data in (b'PKbad',b'solid bad',b'v nan 0 0\nv 0 1 0\nv 1 0 0\nf 1 2 3',b'G28'):
            self.run_job(data,True)


if __name__ == '__main__':
    unittest.main()
