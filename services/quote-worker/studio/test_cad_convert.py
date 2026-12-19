import hashlib
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import unittest
from OCP.BRep import BRep_Builder
from OCP.TopoDS import TopoDS_Compound
from OCP.gp import gp_Pnt
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox
from OCP.STEPControl import STEPControl_Writer, STEPControl_AsIs
from OCP.IGESControl import IGESControl_Writer
from OCP.IFSelect import IFSelect_RetDone


class Cad(unittest.TestCase):
    def test_box(self):
        box = BRepPrimAPI_MakeBox(11,22,33).Shape()
        self.check_dimensions(box, (11, 22, 33))

    def test_offset_assembly(self):
        builder = BRep_Builder()
        assembly = TopoDS_Compound()
        builder.MakeCompound(assembly)
        # Nonuniform gaps and negative origins detect recentering of each part.
        for index in range(12):
            origin = gp_Pnt(-35 + index * 17, -8 + (index % 3) * 23, index * 2)
            builder.Add(assembly, BRepPrimAPI_MakeBox(origin, 7, 11, 13).Shape())
        self.check_dimensions(assembly, (194, 57, 35), 12)

    def check_dimensions(self, box, bounds, parts=1):
        for kind in ('STEP','IGES'):
            with self.subTest(kind=kind), tempfile.TemporaryDirectory() as work:
                path = Path(work)/'input.cad'
                if kind == 'STEP':
                    writer = STEPControl_Writer()
                    self.assertEqual(writer.Transfer(box,STEPControl_AsIs),IFSelect_RetDone)
                    self.assertEqual(writer.Write(str(path)),IFSelect_RetDone)
                else:
                    writer = IGESControl_Writer()
                    self.assertTrue(writer.AddShape(box))
                    self.assertTrue(writer.Write(str(path)))
                digest = hashlib.sha256(path.read_bytes()).digest()
                result = subprocess.run([sys.executable,'-B',str(Path(__file__).resolve().with_name('cad_convert.py'))],
                                        cwd=work,env={},capture_output=True,timeout=60)
                self.assertEqual(result.returncode,0,result.stderr)
                self.assertEqual(hashlib.sha256(path.read_bytes()).digest(),digest)
                data = (Path(work)/'converted.stl').read_bytes()
                self.assertEqual(len(data),84+50*struct.unpack_from('<I',data,80)[0])
                vertices = [face[i:i+3] for face in struct.iter_unpack('<12fH',data[84:]) for i in (3,6,9)]
                self.assertEqual(len(vertices), parts * 12 * 3)
                for coords, expected in zip(zip(*vertices), bounds):
                    self.assertAlmostEqual(max(coords)-min(coords),expected,places=4)


if __name__ == '__main__':
    unittest.main()
