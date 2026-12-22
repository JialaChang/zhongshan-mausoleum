"""Shared Blender helpers for the statue generators.

Models are built in a Z-up scene with forward = -Y so that glTF's Y-up export faces +Z.
Run a generator with: blender -b --python tools/statues/<script>.py
"""

import os

import bmesh
import bpy
from mathutils import Matrix, Vector


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def load(path):
    """Import a GLB's first mesh with its transform applied and its UV/colour layers dropped (stale UVs speckle the marble)."""
    bpy.ops.import_scene.gltf(filepath=path)
    ob = [o for o in bpy.context.selected_objects if o.type == "MESH"][0]
    ob.data.transform(ob.matrix_world)
    ob.parent = None
    ob.matrix_world = Matrix.Identity(4)
    for l in list(ob.data.uv_layers):
        ob.data.uv_layers.remove(l)
    for l in list(ob.data.color_attributes):
        ob.data.color_attributes.remove(l)
    return ob


def mk(name, bm):
    """Turn a bmesh into a smooth-shaded object in the active collection; consumes `bm`."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    for p in me.polygons:
        p.use_smooth = True
    return ob


def finish(objs, out, scale, offset, preview=None):
    """Join `objs`, apply scale then offset, export a material-less GLB to `out`."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = os.path.basename(out)
    ob.data.transform(Matrix.Scale(scale, 4) @ Matrix.Translation(offset))
    for p in ob.data.polygons:
        p.use_smooth = True
    me = ob.data
    me.calc_loop_triangles()
    print("TRIANGLES", len(me.loop_triangles))
    bpy.ops.export_scene.gltf(
        filepath=out,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_materials="NONE",
        use_selection=True,
    )
    if preview:
        render(ob, preview)


def render(ob, base):
    """Write one PNG per entry of PREVIEW_VIEWS, framed on `ob` (or on env FOCUS="x,y,z,size")."""
    # NOTE: Workbench only. EEVEE/Cycles renders in headless mode have exhausted RAM and killed the
    # desktop session; keep every Blender run under a memory cap (systemd-run -p MemoryMax=3G).
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "SINGLE"
    sc.display.shading.single_color = (0.9, 0.9, 0.88)
    sc.display.shading.show_cavity = True
    sc.render.resolution_x, sc.render.resolution_y = 640, 800
    bpy.context.view_layer.update()
    corners = [ob.matrix_world @ v.co for v in ob.data.vertices]
    lo = Vector([min(c[i] for c in corners) for i in range(3)])
    hi = Vector([max(c[i] for c in corners) for i in range(3)])
    ctr = (lo + hi) / 2
    size = max(hi - lo)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    bpy.context.collection.objects.link(cam)
    sc.camera = cam
    cam.data.lens = 60
    focus = os.environ.get("FOCUS")
    if focus:
        f = [float(t) for t in focus.split(",")]
        ctr, size = Vector(f[:3]), f[3]
    for name, dirv in PREVIEW_VIEWS:
        pos = ctr + Vector(dirv).normalized() * size * 2.6
        cam.location = pos
        cam.rotation_euler = (ctr - pos).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = f"{base}_{name}.png"
        bpy.ops.render.render(write_still=True)


PREVIEW_VIEWS = [("front", (0, -1, 0.05)), ("three", (-0.7, -0.8, 0.35))]
if os.environ.get("TOP"):
    PREVIEW_VIEWS = [("top", (0.01, -0.35, 1)), ("three", (-0.7, -0.8, 0.45))]
