"""Seated hall figure: a Hunyuan3D-2 body and throne with the scan head of the original akidai model grafted on.

Inputs: refs/hf/seated_hunyuan.glb (Hunyuan3D-2 from a front photo of the statue) and refs/hf/seated_scan.glb
(the akidai scan, already cut from its chair). Output: public/models/seated.glb.
Run: blender -b --python tools/statues/seated_hf.py   (PREVIEW_DIR=... writes Workbench previews)
Tunable via env: ZC, SC, HS, CROWN, HDY, VOX, SEAM, RATIO, HEIGHT.
"""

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


def ring(bm, z):
    """Centre and width of the cut ring at height z."""
    vs = [v.co for v in bm.verts if abs(v.co.z - z) < 1e-4]
    c = sum(vs, Vector()) / len(vs)
    return c, max(v.x for v in vs) - min(v.x for v in vs)


clear()
# Body: Hunyuan units, about 2 high, centred, facing -Y. Drop everything above the neck (ZC is just under the collar; the scan brings its own).
body = load(os.path.join(REF, "seated_hunyuan.glb"))
ZC = float(E("ZC", 0.575))
bm = bmesh.new()
bm.from_mesh(body.data)
bmesh.ops.bisect_plane(
    bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, ZC), plane_no=(0, 0, 1), clear_outer=True
)
NECK, NW = ring(bm, ZC)
bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
bm.to_mesh(body.data)
bm.free()

# Head: cut the scan below its collar, undo its (1.2, 0.8, 1.1) stretch, size it by head width and set the crown on the
# generated head's crown; the scan neck sinks into the collar and the remesh below fuses the two.
head_src = load(os.path.join(REF, "seated_scan.glb"))
bm = bmesh.new()
bm.from_mesh(head_src.data)
zmax = max(v.co.z for v in bm.verts)
SC = float(E("SC", 0.9))
zcut = zmax - SC
bmesh.ops.bisect_plane(
    bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, zcut), plane_no=(0, 0, 1), clear_inner=True
)
HC, HW = ring(bm, zcut)
bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
hs = float(E("HS", 0.53))
CROWN = float(E("CROWN", 0.974))
bmesh.ops.transform(
    bm,
    matrix=Matrix.Translation((NECK.x, NECK.y + float(E("HDY", 0.0)), CROWN))
    @ Matrix.Scale(hs, 4)
    @ Matrix.Diagonal((1 / 1.2, 1 / 0.8, 1 / 1.1, 1))
    @ Matrix.Translation((-HC.x, -HC.y, -zmax)),
    verts=bm.verts,
)
print("NECK", NECK, "ring width body", round(NW, 3), "head", round(HW / 1.2 * hs, 3), "HS", round(hs, 3))
bpy.data.objects.remove(head_src)
head = mk("head", bm)

# Cloth shoes: the photo's feet were hidden by flowers, so the hem reached the floor. Round toes peek out in front.
shoes = []
for sx in (-1, 1):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=12, radius=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * 0.062, v.co.y * 0.11, max(v.co.z, -0.15) * 0.05))
    bmesh.ops.translate(bm, verts=bm.verts, vec=(sx * 0.075 - 0.01, -0.44, -0.995))
    shoes.append(mk("shoe", bm))

# Fuse everything into one closed surface, ease the neck seam, then bring the count down.
bpy.ops.object.select_all(action="DESELECT")
for o in [body, head] + shoes:
    o.select_set(True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.join()
rm = body.modifiers.new("vox", "REMESH")
rm.mode = "VOXEL"
rm.voxel_size = float(E("VOX", 0.0035))
bpy.ops.object.modifier_apply(modifier=rm.name)
vg = body.vertex_groups.new(name="seam")
for v in body.data.vertices:
    w = max(0.0, 1.0 - abs(v.co.z - ZC) / float(E("SEAM", 0.03)))
    if w > 0 and (v.co.xy - NECK.xy).length < 0.2:
        vg.add([v.index], w, "REPLACE")
sm = body.modifiers.new("seamsm", "SMOOTH")
sm.factor, sm.iterations, sm.vertex_group = 0.5, 12, "seam"
bpy.ops.object.modifier_apply(modifier=sm.name)
dc = body.modifiers.new("dec", "DECIMATE")
dc.ratio = float(E("RATIO", 0.085))
bpy.ops.object.modifier_apply(modifier=dc.name)

# Scene units: floor of the throne on z=0, centred, crown at the old figure's height above the pedestal.
lo = Vector([min(v.co[i] for v in body.data.vertices) for i in range(3)])
hi = Vector([max(v.co[i] for v in body.data.vertices) for i in range(3)])
k = float(E("HEIGHT", 4.4)) / (hi.z - lo.z)
common.PREVIEW_VIEWS = [("front", (0, -1, 0.05)), ("three", (-0.7, -0.8, 0.35)), ("side", (-1, 0, 0.1))]
finish(
    [body],
    os.path.join(HERE, "../../public/models/seated.glb"),
    k,
    Vector((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z)),
    preview=os.path.join(E("PREVIEW_DIR"), "seated") if E("PREVIEW_DIR") else None,
)
