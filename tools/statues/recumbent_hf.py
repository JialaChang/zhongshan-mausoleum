"""Recumbent tomb figure: a Hunyuan3D-2 body and pillow with the scan head of the akidai model grafted on.

Inputs: refs/hf/recumbent_hunyuan.glb (Hunyuan3D-2 from the 1930s side photo of the figure) and refs/hf/seated_scan.glb
(head). Output: public/models/recumbent.glb.
Run: blender -b --python tools/statues/recumbent_hf.py   (PREVIEW_DIR=... writes Workbench previews)
Tunable via env: ZS, PZ, HS, SC, HX, HY, HZ, TILT, FEET, LEGW, SHY, VOX, RATIO, LENGTH.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh
import bpy
import common
from common import clear, finish, load, mk
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
E = os.environ.get
REF = os.path.join(HERE, "../../refs/hf")

clear()
# Body: Hunyuan units, lying along X with the head at -X, face up (+Z). It stands on a ragged slab (top near
# z = -0.17); cut the slab away so figure and pillow sit on a flat plane, which becomes the bier top.
body = load(os.path.join(REF, "recumbent_hunyuan.glb"))
ZS = float(E("ZS", -0.165))
HX0 = float(E("HX0", -0.56))
bm = bmesh.new()
bm.from_mesh(body.data)
bmesh.ops.bisect_plane(
    bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, ZS), plane_no=(0, 0, 1), clear_inner=True
)
# The generated head is featureless and the feet are bare lumps; drop both (the pillow below the head stays).
FEET = float(E("FEET", 0.72))
kill = [
    f
    for f in bm.faces
    if ((c := f.calc_center_median()).x < HX0 and abs(c.y - 0.025) < 0.13 and c.z > float(E("PZ", -0.04)))
    or c.x > FEET
    # Slab scraps standing up beside the ankles.
    or (c.x > FEET - 0.2 and abs(c.y - 0.025) > float(E("LEGW", 0.15)))
]
bmesh.ops.delete(bm, geom=kill, context="FACES")
# Loose specks of the slab survive the cut; keep only large pieces.
bm.verts.ensure_lookup_table()
seen, parts = set(), []
for v in bm.verts:
    if v in seen:
        continue
    stack, part = [v], []
    seen.add(v)
    while stack:
        u = stack.pop()
        part.append(u)
        for e in u.link_edges:
            w = e.other_vert(u)
            if w not in seen:
                seen.add(w)
                stack.append(w)
    parts.append(part)
small = [v for p in parts if len(p) < 2000 for v in p]
bmesh.ops.delete(bm, geom=small, context="VERTS")
bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
bm.to_mesh(body.data)
bm.free()

# Scan head, cut below its collar and unstretched (1.2, 0.8, 1.1); turned so the crown points -X and the face +Z,
# then tipped chin-down by TILT as it rests on the pillow.
src = load(os.path.join(REF, "seated_scan.glb"))
bm = bmesh.new()
bm.from_mesh(src.data)
zmax = max(v.co.z for v in bm.verts)
zcut = zmax - float(E("SC", 0.9))
bmesh.ops.bisect_plane(
    bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, zcut), plane_no=(0, 0, 1), clear_inner=True
)
bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
cx = sum(v.co.x for v in bm.verts) / len(bm.verts)
cy = sum(v.co.y for v in bm.verts) / len(bm.verts)
# Columns: scan x -> y, scan y (back) -> -z, scan z (up) -> -x.
LIE = Matrix(((0, 0, -1, 0), (1, 0, 0, 0), (0, -1, 0, 0), (0, 0, 0, 1)))
hs = float(E("HS", 0.38))
bmesh.ops.transform(
    bm,
    matrix=Matrix.Rotation(math.radians(float(E("TILT", 12))), 4, "Y")
    @ LIE
    @ Matrix.Scale(hs, 4)
    @ Matrix.Diagonal((1 / 1.2, 1 / 0.8, 1 / 1.1, 1))
    @ Matrix.Translation((-cx, -cy, -zmax)),
    verts=bm.verts,
)
lo = Vector([min(v.co[i] for v in bm.verts) for i in range(3)])
hi = Vector([max(v.co[i] for v in bm.verts) for i in range(3)])
shift = Vector(
    (float(E("HX", -0.86)) - lo.x, float(E("HY", 0.025)) - (lo.y + hi.y) / 2, float(E("HZ", 0.0)) - (lo.z + hi.z) / 2)
)
bmesh.ops.translate(bm, verts=bm.verts, vec=shift)
print("HEAD size", (hi - lo).to_tuple(3))
bpy.data.objects.remove(src)
head = mk("head", bm)

# Cloth shoes standing toes-up at the ends of the legs.
shoes = []
for sy in (-1, 1):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=16, radius=1.0)
    for v in bm.verts:
        # Sole toward +X, toes up and slightly forward, flat where it meets the bier.
        z = max(v.co.z, -0.8)
        v.co = Vector((v.co.x * 0.055 + max(z, 0) * 0.025, v.co.y * 0.042, z * 0.09))
    bmesh.ops.transform(bm, matrix=Matrix.Rotation(math.radians(sy * 8), 4, "X"), verts=bm.verts)
    bmesh.ops.translate(bm, verts=bm.verts, vec=(FEET + 0.03, 0.025 + sy * float(E("SHY", 0.06)), ZS + 0.072))
    shoes.append(mk("shoe", bm))

# Fuse into one surface, ease the neck seam, reduce.
bpy.ops.object.select_all(action="DESELECT")
for o in [body, head] + shoes:
    o.select_set(True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.join()
rm = body.modifiers.new("vox", "REMESH")
rm.mode, rm.voxel_size = "VOXEL", float(E("VOX", 0.003))
bpy.ops.object.modifier_apply(modifier=rm.name)
for name, weight in (
    ("ankle", lambda co: max(0.0, 1.0 - abs(co.x - FEET) / 0.03) if co.z > ZS + 0.01 else 0.0),
    ("neck", lambda co: max(0.0, 1.0 - abs(co.x - HX0) / 0.05) if abs(co.y - 0.025) < 0.2 else 0.0),
):
    vg = body.vertex_groups.new(name=name)
    for v in body.data.vertices:
        w = weight(v.co)
        if w > 0:
            vg.add([v.index], w, "REPLACE")
    sm = body.modifiers.new(name, "SMOOTH")
    sm.factor, sm.iterations, sm.vertex_group = 0.6, 10, name
    bpy.ops.object.modifier_apply(modifier=sm.name)
dc = body.modifiers.new("dec", "DECIMATE")
dc.ratio = float(E("RATIO", 0.1))
bpy.ops.object.modifier_apply(modifier=dc.name)

# Scene units: along +Y with the head at +Y, bier plane on z = 0, centred, LENGTH metres long.
body.data.transform(Matrix.Rotation(-math.pi / 2, 4, "Z"))
lo = Vector([min(v.co[i] for v in body.data.vertices) for i in range(3)])
hi = Vector([max(v.co[i] for v in body.data.vertices) for i in range(3)])
k = float(E("LENGTH", 2.5)) / (hi.y - lo.y)
common.PREVIEW_VIEWS = [
    ("side", (-1, 0, 0.05)),
    ("top", (0.01, -0.3, 1)),
    ("three", (-0.8, -0.3, 0.5)),
    ("cam", (3.2, 0.6, 3.4)),
]
finish(
    [body],
    os.path.join(HERE, "../../public/models/recumbent.glb"),
    k,
    Vector((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2 + float(E("OFFY", 0.04)) * (hi.y - lo.y), -lo.z)),
    preview=os.path.join(E("PREVIEW_DIR"), "recumbent") if E("PREVIEW_DIR") else None,
)
