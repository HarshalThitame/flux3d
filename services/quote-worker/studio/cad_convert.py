"""Run as a subprocess in a fresh private directory with only input.cad.
Caller must set a wall timeout, clear environment and verify the output STL.
"""
import os
import resource
from pathlib import Path
from OCP.STEPControl import STEPControl_Reader
from OCP.IGESControl import IGESControl_Reader
from OCP.IFSelect import IFSelect_RetDone
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.StlAPI import StlAPI_Writer
from OCP.BRepCheck import BRepCheck_Analyzer
from isolated import restrict


def convert():
    restrict(os.getcwd())
    for kind, limit in [(resource.RLIMIT_CPU, 45), (resource.RLIMIT_AS, 2 << 30),
                        (resource.RLIMIT_FSIZE, 50 << 20)]:
        resource.setrlimit(kind, (limit, limit))
    source = Path('input.cad')
    if not 80 <= source.stat().st_size <= 50 << 20:
        raise ValueError('Invalid CAD file size')
    with source.open('rb') as stream:
        header = stream.read(256)
    if header.lstrip().startswith(b'ISO-10303-21;'):
        reader = STEPControl_Reader()
    elif header[72:73] == b'S' and header[73:80].lstrip(b' 0') == b'1':
        reader = IGESControl_Reader()
    else:
        raise ValueError('Expected STEP or IGES')
    if reader.ReadFile(str(source)) != IFSelect_RetDone:
        raise ValueError('CAD import failed')
    roots = reader.NbRootsForTransfer()
    if not 1 <= roots <= 1000 or reader.TransferRoots() != roots:
        raise ValueError('Incomplete CAD assembly')
    shape = reader.OneShape()
    if shape.IsNull() or not BRepCheck_Analyzer(shape).IsValid():
        raise ValueError('Invalid CAD shape')
    mesh = BRepMesh_IncrementalMesh(shape, 0.03, False, 0.2, False)
    writer = StlAPI_Writer()
    writer.ASCIIMode = False
    if not mesh.IsDone() or not writer.Write(shape, 'converted.stl'):
        raise ValueError('Tessellation failed')


if __name__ == '__main__':
    convert()
