# SPDX-License-Identifier: AGPL-3.0-or-later
"""Relieve antártico iluminado con trazado de rayos (Blender Cycles), visto desde arriba en EPSG:3031.

    python relief.py ibcso.npz salida.webp [--size 4096] [--samples 32] [--rows 2048] [--bed]
    blender -b -P relief.py -- ibcso.npz salida.webp --size 8192 --gpu

El .npz trae z (int16, metros, norte del plano arriba, -32768 = sin dato) y half (metros). La forma es
la del dato; exageración vertical, colores y sol son decisiones de dibujo. Funciona en CPU o GPU.
"""
import argparse
import math
import sys
from pathlib import Path

import bpy
import numpy as np

SEA = [(-7000, 2, 9, 26), (-5000, 5, 24, 56), (-3500, 10, 46, 92), (-2000, 20, 78, 128), (-800, 42, 122, 160), (-300, 78, 162, 184), (0, 128, 200, 206)]
ICE = [(0, 176, 200, 214), (300, 206, 224, 234), (1500, 226, 238, 245), (3000, 240, 247, 251), (4600, 252, 254, 255)]
BED = [(0, 92, 112, 84), (400, 128, 134, 96), (1200, 158, 144, 112), (2200, 178, 160, 136), (4600, 214, 206, 196)]


def ramp(table, z):
    t = np.array(table, float)
    return np.stack([np.interp(z, t[:, 0], t[:, k]) for k in (1, 2, 3)], -1) / 255


def main():
    p = argparse.ArgumentParser()
    p.add_argument("source"); p.add_argument("target"); p.add_argument("--size", type=int, default=4096); p.add_argument("--samples", type=int, default=32)
    p.add_argument("--rows", type=int, default=2048); p.add_argument("--texture", type=int, default=4096); p.add_argument("--exaggeration", type=float, default=14); p.add_argument("--bed", action="store_true"); p.add_argument("--gpu", action="store_true")
    a = p.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:])
    with np.load(a.source, allow_pickle=False) as d:
        z, half = d["z"].astype("f4"), float(d["half"])
    z[z < -20000] = np.nan
    n = z.shape[0]
    edge = np.isnan(z); z = np.where(edge, -3500, z)
    k = max(1, n // a.rows); m = n // k
    zz = z[:m * k, :m * k].reshape(m, k, m, k).mean((1, 3))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    axis = np.linspace(-1, 1, m)
    xy = np.stack(np.meshgrid(axis, -axis), -1).reshape(-1, 2)
    verts = np.column_stack([xy, zz.reshape(-1) / half * a.exaggeration]).astype("f4")
    i = np.arange((m - 1) * m).reshape(m - 1, m)[:, :-1].reshape(-1)
    faces = np.stack([i, i + m, i + m + 1, i + 1], -1).astype("i4")
    mesh = bpy.data.meshes.new("relieve")
    mesh.vertices.add(len(verts)); mesh.vertices.foreach_set("co", verts.reshape(-1))
    mesh.loops.add(faces.size); mesh.loops.foreach_set("vertex_index", faces.reshape(-1))
    mesh.polygons.add(len(faces)); mesh.polygons.foreach_set("loop_start", np.arange(0, faces.size, 4, dtype="i4"))
    mesh.update(calc_edges=True); mesh.shade_smooth()
    if a.texture < n:  # menos memoria: el color no necesita más detalle que la imagen
        q = n // a.texture; n = n // q; z = z[:n * q, :n * q].reshape(n, q, n, q).mean((1, 3))
    colour = np.where((z < 0)[..., None], ramp(SEA, z), ramp(BED if a.bed else ICE, z)) ** 2.2
    image = bpy.data.images.new("color", n, n, float_buffer=True); image.colorspace_settings.name = "Non-Color"
    image.pixels.foreach_set(np.dstack([colour, np.ones((n, n))])[::-1].astype("f4").reshape(-1))
    mat = bpy.data.materials.new("relieve"); mat.use_nodes = True
    t = mat.node_tree; t.nodes.clear()
    out, bsdf, tex, geo, mapping = (t.nodes.new(x) for x in ("ShaderNodeOutputMaterial", "ShaderNodeBsdfDiffuse", "ShaderNodeTexImage", "ShaderNodeNewGeometry", "ShaderNodeMapping"))
    tex.image = image; tex.interpolation = "Cubic"; mapping.inputs["Location"].default_value = (.5, .5, 0); mapping.inputs["Scale"].default_value = (.5, .5, 1)
    t.links.new(geo.outputs["Position"], mapping.inputs["Vector"]); t.links.new(mapping.outputs["Vector"], tex.inputs["Vector"])
    t.links.new(tex.outputs["Color"], bsdf.inputs["Color"]); t.links.new(bsdf.outputs[0], out.inputs["Surface"])
    mesh.materials.append(mat); s.collection.objects.link(bpy.data.objects.new("relieve", mesh))
    sun = bpy.data.lights.new("sol", "SUN"); sun.energy = 2.9; sun.angle = math.radians(4)
    o = bpy.data.objects.new("sol", sun); o.rotation_euler = (math.radians(61), 0, math.radians(38)); s.collection.objects.link(o)
    world = bpy.data.worlds.new("cielo"); world.use_nodes = True; world.node_tree.nodes["Background"].inputs[0].default_value = (.72, .84, 1, 1); world.node_tree.nodes["Background"].inputs[1].default_value = .55; s.world = world
    cam = bpy.data.cameras.new("c"); cam.type = "ORTHO"; cam.ortho_scale = 2; co = bpy.data.objects.new("c", cam); co.location = (0, 0, 3); s.collection.objects.link(co); s.camera = co
    s.render.engine = "CYCLES"; s.cycles.samples = a.samples; s.cycles.max_bounces = 3; s.cycles.use_denoising = True
    if a.gpu:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        for kind in ("OPTIX", "CUDA"):
            try:
                prefs.compute_device_type = kind; prefs.get_devices()
                if any(d.type == kind for d in prefs.devices):
                    for d in prefs.devices: d.use = True
                    s.cycles.device = "GPU"; break
            except TypeError:
                continue
    s.view_settings.view_transform = "Standard"
    s.render.resolution_x = s.render.resolution_y = a.size; s.render.image_settings.file_format = "PNG"
    raw = Path(a.target).with_suffix(".png"); s.render.filepath = str(raw.resolve()); bpy.ops.render.render(write_still=True)
    try:
        from PIL import Image
    except ImportError:  # el Python que trae Blender no incluye Pillow: queda el PNG
        print(raw, raw.stat().st_size); return
    Image.MAX_IMAGE_PIXELS = None
    Image.open(raw).convert("RGB").save(a.target, "WEBP", quality=82, method=6); print(a.target, Path(a.target).stat().st_size)


if __name__ == "__main__":
    main()
