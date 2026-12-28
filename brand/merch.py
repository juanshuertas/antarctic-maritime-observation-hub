# SPDX-License-Identifier: AGPL-3.0-or-later
"""Traza los mockups de la marca con luz simulada (Blender Cycles, módulo bpy).

    python brand/merch.py camiseta taza botella gorro bolsa libretas pines afiches

Son bocetos para mostrar cómo se vería cada objeto: todavía no se fabrica ni se vende ninguno.
"""
import math, re, sys, tempfile
from pathlib import Path

import bpy, bmesh, cairosvg
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from mathutils import Vector, noise
from mathutils.geometry import delaunay_2d_cdt

sys.path.insert(0, str(Path(__file__).resolve().parent)); import assets

ROOT = Path(__file__).resolve().parents[1] / "apps/web"; OUT = ROOT / "public/marca/merch"; OUT.mkdir(parents=True, exist_ok=True)
DRAFT = "--borrador" in sys.argv; T = Path(tempfile.mkdtemp()); src = (ROOT / "src/lib/brand.ts").read_text("utf-8")
MARK, WORD = (re.search(rf"export const {k} = '([^']+)'", src)[1] for k in ("MARK", "WORD"))
C = dict(noche="#000078", azul="#0071bb", rojo="#e4154c", amarillo="#ffc30c", verde="#71b03c", violeta="#9a166f", naranja="#f26a1b", turquesa="#12a7a7", rosa="#ef7fae", hielo="#cfe8f5", hueso="#f4efe4", blanco="#ffffff", kril="#ff8a73", aurora="#b9a5ee", esmeralda="#00845c", cafe="#6b3a21")
LINE = ["amarillo", "rojo", "violeta", "azul", "verde"]
mark = lambda x, y, r, c: f'<path transform="translate({x} {y}) scale({r / 50})" fill="{c}" fill-rule="evenodd" d="{MARK}"/>'
logo = lambda x, y, r, c: f'<g transform="translate({x} {y}) scale({r / 50})" fill="{c}"><path fill-rule="evenodd" d="{MARK}"/><path d="{WORD}"/></g>'
line = lambda x, y, w, h: "".join(f'<rect x="{x + i * w / 5:.2f}" y="{y}" width="{w / 5 + .5:.2f}" height="{h}" fill="{C[c]}"/>' for i, c in enumerate(LINE))


def art(name, w, h, body, px=2400):
    """Dibujo de la marca con fondo transparente."""
    p = T / f"{name}.png"; cairosvg.svg2png(bytestring=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}">{body}</svg>'.encode(), write_to=str(p), output_width=px)
    return bpy.data.images.load(str(p))


FONT = {}
def words(t, x, y, size, c, w=800):
    f = FONT.setdefault(w, instantiateVariableFont(TTFont(ROOT / "public/fonts/Jost-Variable.woff2"), {"wght": w})); g, m, k = f.getGlyphSet(), f.getBestCmap(), size / f["head"].unitsPerEm; o = ""
    for ch in t:
        p = SVGPathPen(g); g[m[ord(ch)]].draw(p); o += f'<path fill="{c}" transform="translate({x:.2f} {y}) scale({k:.5f} {-k:.5f})" d="{p.getCommands()}"/>'; x += f["hmtx"][m[ord(ch)]][0] * k * .975
    return o


def hole(n=10):
    """Puntos de la silueta del símbolo."""
    d = MARK.split("Z")[1]; v = [tuple(map(float, q)) for q in re.findall(r"(-?[\d.]+) (-?[\d.]+)", d)]; out = []
    for i in range(0, len(v) - 1, 3):
        a, b, c, e = v[i:i + 4]; out += [tuple((1 - t) ** 3 * a[j] + 3 * (1 - t) ** 2 * t * b[j] + 3 * (1 - t) * t * t * c[j] + t ** 3 * e[j] for j in (0, 1)) for t in (q / n for q in range(n))]
    return [(x, -y) for x, y in out]


def rgb(c):
    c = C.get(c, c).lstrip("#"); v = [int(c[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return (*[x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in v], 1)


def material(name, color, rough=.5, metal=0., image=None, uv="UVMap", weave=0, coat=0., sheen=0., scale=900, bump=.12):
    m = bpy.data.materials.new(name); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; b = n["Principled BSDF"]
    b.inputs["Base Color"].default_value = rgb(color); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal; b.inputs["Coat Weight"].default_value = coat; b.inputs["Coat Roughness"].default_value = .06; b.inputs["Sheen Weight"].default_value = sheen
    if image:
        q = n.new("ShaderNodeUVMap"); q.uv_map = uv; t = n.new("ShaderNodeTexImage"); t.image = image; t.extension = "CLIP"; x = n.new("ShaderNodeMix"); x.data_type = "RGBA"; x.inputs[6].default_value = rgb(color)
        l.new(q.outputs[0], t.inputs[0]); l.new(t.outputs[0], x.inputs[7]); l.new(t.outputs[1], x.inputs[0]); l.new(x.outputs[2], b.inputs["Base Color"])
    if weave:
        c = n.new("ShaderNodeTexCoord"); w = n.new("ShaderNodeTexWave"); w.inputs["Scale"].default_value = scale; w2 = n.new("ShaderNodeTexWave"); w2.bands_direction = "Y"; w2.inputs["Scale"].default_value = scale; a = n.new("ShaderNodeMath"); a.operation = "MULTIPLY"; z = n.new("ShaderNodeTexNoise"); z.inputs["Scale"].default_value = scale / 6; z.inputs["Detail"].default_value = 6; s = n.new("ShaderNodeMath"); u = n.new("ShaderNodeBump"); u.inputs["Strength"].default_value = weave; u.inputs["Distance"].default_value = bump / 100
        for k in (w, w2, z): l.new(c.outputs["Object"], k.inputs["Vector"])
        l.new(w.outputs[1], a.inputs[0]); l.new(w2.outputs[1], a.inputs[1]); l.new(a.outputs[0], s.inputs[0]); l.new(z.outputs[0], s.inputs[1]); l.new(s.outputs[0], u.inputs["Height"]); l.new(u.outputs[0], b.inputs["Normal"])
    return m


def concha(kind, x=0, y=0, w=100, h=None):
    """Las texturas de nácar de la marca (src/lib/art.ts) dentro de un dibujo."""
    s = (Path(__file__).parent / f"texturas/{kind}.svg").read_text(); box_ = float(re.search(r'viewBox="0 0 ([\d.]+)', s)[1]); k = max(w, h or w) / box_; return f'<g transform="translate({x} {y}) scale({k})">{s[s.index(">") + 1:s.rindex("</svg>")]}</g>'


def marca_nacar(x, y, r, base, kind="marea"):
    """El símbolo relleno de nácar: disco con textura y el continente del color de la tela."""
    i = f"c{int(x * 10)}{int(y * 10)}{int(r * 10)}"; return f'<clipPath id="{i}"><circle cx="{x}" cy="{y}" r="{r}"/></clipPath><g clip-path="url(#{i})">{concha(kind, x - r, y - r, 2 * r)}</g><path transform="translate({x} {y}) scale({r / 50})" fill="{C.get(base, base)}" d="{MARK.split("Z")[1]}Z"/>'


def nacarado(name, kind="marea", scale=1., dark=1., rough=.16):
    """Nácar en una superficie: la textura de la marca con una película delgada que cambia de tono con el ángulo."""
    m = material(name, "blanco", rough, metal=.45, coat=1.); n, l = m.node_tree.nodes, m.node_tree.links; b = n["Principled BSDF"]; p = T / f"tx_{kind}.png"
    if not p.exists(): cairosvg.svg2png(url=str(Path(__file__).parent / f"texturas/{kind}.svg"), write_to=str(p), output_width=2048)
    co = n.new("ShaderNodeTexCoord"); mp = n.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (scale,) * 3; mp.inputs["Location"].default_value = (.5, .5, .5); t = n.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(str(p), check_existing=True); t.projection = "BOX"; t.projection_blend = .08
    l.new(co.outputs["Object"], mp.inputs[0]); l.new(mp.outputs[0], t.inputs[0]); l.new(t.outputs[0], b.inputs["Base Color"]); b.inputs["Thin Film Thickness"].default_value = 420; b.inputs["Thin Film IOR"].default_value = 1.5; return m


def piedra(c):
    """Fondo neutro de la receta: piedra con un recuerdo del color de la marca."""
    v = [int(C.get(c, c).lstrip("#")[i:i + 2], 16) for i in (0, 2, 4)]; return "#" + "".join(f"{round(a * .13 + g * .87):02x}" for a, g in zip(v, (158, 152, 143)))


def stage(floor, eye, look, lens=70, sweep=True, key=(-3.4, -2.2, 4.6), power=1., size=2.6):
    if floor in C: floor = piedra(floor)
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = "CYCLES"; s.cycles.device = "CPU"; s.cycles.samples = 18 if DRAFT else 64; s.cycles.use_adaptive_sampling = True; s.cycles.adaptive_threshold = .04; s.cycles.use_light_tree = False; s.cycles.use_denoising = True; s.cycles.max_bounces = 4; s.cycles.caustics_reflective = s.cycles.caustics_refractive = False
    s.render.resolution_x = s.render.resolution_y = 480 if DRAFT else 1200; s.view_settings.view_transform = "Standard"; s.view_settings.look = "None"
    w = bpy.data.worlds.new("w"); s.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.82, .88, 1, 1); w.node_tree.nodes["Background"].inputs[1].default_value = .34
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); s.collection.objects.link(cam); s.camera = cam; cam.location = eye; cam.data.lens = lens; cam.rotation_euler = (Vector(look) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
    for at, e, z, tint in ((key, 172 * power, size, (1, .955, .9)), ((3.8, -1.4, 2.4), 34 * power, 3.4, (.86, .93, 1)), ((.6, 2.2, 4.2), 40 * power, 1.6, (1, 1, 1))):
        a = bpy.data.objects.new("luz", bpy.data.lights.new("luz", "AREA")); s.collection.objects.link(a); a.location = at; a.data.energy = e; a.data.size = z; a.data.color = tint; a.rotation_euler = (-Vector(at)).to_track_quat("-Z", "Y").to_euler()
    # Fondo sin fin: piso que sube en curva.
    prof = [(-9, 0), (2.2, 0)] + [(2.2 + 1.6 * math.sin(t), 1.6 - 1.6 * math.cos(t)) for t in (i / 24 * math.pi / 2 for i in range(1, 25))] + [(3.8, 9)] if sweep else [(-9, 0), (9, 0)]
    me = bpy.data.meshes.new("fondo"); me.from_pydata([(x, y, z) for y, z in prof for x in (-14, 14)], [], [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(prof) - 1)]); o = link(me, "fondo", material("fondo", floor, .85)); [setattr(p, "use_smooth", True) for p in me.polygons]
    return s


def link(me, name, *mats):
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    for m in mats: me.materials.append(m)
    return o


def lathe(name, profile, mat, n=192, at=(0, 0, 0), wrap=None, wobble=None):
    """Torno: perfil (radio, altura). wrap=(ángulo, z0, z1) pone el dibujo en el costado."""
    v, f = [], []; m = len(profile)
    for i in range(n):
        a = 2 * math.pi * i / n
        for j, (r, z) in enumerate(profile):
            k = wobble(a, z, r, j) if wobble else r; v.append((k * math.sin(a), -k * math.cos(a), z))
    f = [(i * m + j, ((i + 1) % n) * m + j, ((i + 1) % n) * m + j + 1, i * m + j + 1) for i in range(n) for j in range(m - 1)]
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); me.update(); o = link(me, name, mat); o.location = at
    for p in me.polygons: p.use_smooth = True
    if wrap:
        u = me.uv_layers.new(name="UVMap"); w, z0, z1 = wrap
        for p in me.polygons:
            for li in p.loop_indices:
                q = me.vertices[me.loops[li].vertex_index].co; a = math.atan2(q.x, -q.y); u.data[li].uv = (a / w + .5, (q.z - z0) / (z1 - z0))
    b = o.modifiers.new("n", "WEIGHTED_NORMAL") if False else None
    return o


def tube(name, pts, r, mat, flat=1., cyclic=False):
    c = bpy.data.curves.new(name, "CURVE"); c.dimensions = "3D"; c.bevel_depth = r; c.bevel_resolution = 8; c.resolution_u = 24; s = c.splines.new("BEZIER"); s.bezier_points.add(len(pts) - 1); s.use_cyclic_u = cyclic
    for p, q in zip(s.bezier_points, pts): p.co = q; p.handle_left_type = p.handle_right_type = "AUTO"
    o = bpy.data.objects.new(name, c); bpy.context.scene.collection.objects.link(o); c.materials.append(mat); o.scale = (1, 1, flat); return o


def box(name, w, d, h, mat, at=(0, 0, 0), turn=0., bevel=.02, face=None, seg=5):
    bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.object; o.name = name; o.scale = (w, d, h); bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    b = o.modifiers.new("b", "BEVEL"); b.width = bevel; b.segments = seg; o.location = (at[0], at[1], at[2] + h / 2); o.rotation_euler[2] = turn; o.data.materials.append(mat)
    for p in o.data.polygons: p.use_smooth = True
    if face:
        o.data.materials.append(face); u = o.data.uv_layers[0]
        for p in o.data.polygons:
            if p.normal.z > .9:
                p.material_index = 1
                for li in p.loop_indices: q = o.data.vertices[o.data.loops[li].vertex_index].co; u.data[li].uv = (q.x / w + .5, q.y / d + .5)
    return o


def drape(name, outline, holes, mat, art_box, seed=3, step=.024, lift=.03):
    """Prenda extendida y peinada a mano: volumen bajo la tela, pliegues desde las axilas y la cintura, y costuras."""
    import numpy as np; from shapely.geometry import Polygon, Point; from shapely import contains_xy, distance, points, prepare
    g = np.random.default_rng(seed); whole = Polygon(outline); x0, y0, x1, y1 = whole.bounds; bw = max(x1 - x0, y1 - y0); ax, ay, aw, ah = art_box
    # Contorno suave: ninguna tela tiene esquinas vivas.
    soft = lambda q, k=.035: q.buffer(-k, join_style=1).buffer(2 * k, join_style=1).buffer(-k, join_style=1); front = soft(whole).difference(holes[0]) if holes else soft(whole); front = max(front.geoms, key=lambda q: q.area) if hasattr(front, "geoms") else front
    pit = min((q for q in outline if q[0] > .5 and -.6 < q[1] < .8), key=lambda q: abs(q[0] - 1) + abs(q[1] - .4), default=(1, .3)); folds = []
    for sx in (-1, 1):
        for k in range(5): folds.append((sx * (pit[0] - .04), pit[1] - .04 - .07 * k, math.pi / 2 + sx * (math.pi / 2 + (-.62 + .3 * k) + g.normal(0, .09)), g.uniform(.55, 1.05), g.uniform(.028, .05), g.uniform(.022, .042), sx * g.uniform(-.22, .22)))
        sleeve = [q for q in outline if q[0] * sx > 1.05]; cx, cy = np.mean(sleeve, axis=0) if sleeve else (sx * 1.3, .5)
        for k in range(4): a = math.atan2(cy - pit[1] - .5, cx - sx * .9) + math.pi / 2; folds.append((cx + g.normal(0, .16) - .22 * math.cos(a), cy + g.normal(0, .2) - .22 * math.sin(a), a + g.normal(0, .35), g.uniform(.3, .55), g.uniform(.025, .045), g.uniform(.014, .03), g.uniform(-.3, .3)))
    for k in range(9): folds.append((g.uniform(-.8, .5), g.uniform(y0 + .15, y0 + 1.15), g.normal(.15, .42), g.uniform(.45, .95), g.uniform(.03, .06), g.uniform(.012, .03), g.uniform(-.25, .25)))
    for k in range(5): folds.append((g.uniform(-.85, .85), y0 + .02, math.pi / 2 + g.normal(0, .25), g.uniform(.35, .8), g.uniform(.04, .07), g.uniform(.014, .03), g.uniform(-.2, .2)))
    def height(P, poly, tall):
        d = distance(poly.boundary, points(P)); z = tall * (1 - np.exp(-d / .16)) + .02 * np.sin(P[:, 0] * 2.1 + seed) * np.sin(P[:, 1] * 1.7 + 1) * np.minimum(1, d / .3)
        for x, y, a, L, w, h, bend in folds:
            u = (P[:, 0] - x) * math.cos(a) + (P[:, 1] - y) * math.sin(a); v = -(P[:, 0] - x) * math.sin(a) + (P[:, 1] - y) * math.cos(a) - bend * u * u; t = np.clip(u / L, 0, 1); env = np.where((u > 0) & (u < L), np.sin(np.pi * t ** .75) ** .8, 0); side = np.where(v > 0, v / w, v / (w * 2.1)); z = z + 1.75 * h * env * (np.exp(-side ** 2) - .38 * np.exp(-((v / w - 1.7) / 1.1) ** 2)) * np.minimum(1, d / .05 + .25)
        return z + .0022 * np.array([noise.noise(Vector((q[0] * 13, q[1] * 13, seed))) for q in P])
    def sheet(poly, tall, z0, arts):
        prepare(poly); rings, links, pts = [poly.exterior, *poly.interiors], [], []
        for q in rings:
            n, k0 = max(12, round(q.length / step)), len(pts); pts += [(w.x, w.y) for w in (q.interpolate(i * q.length / n) for i in range(n))]; links += [(k0 + i, k0 + (i + 1) % n) for i in range(n)]
        X, Y = np.meshgrid(np.arange(x0, x1, step), np.arange(y0, y1, step * .866)); X[1::2] += step / 2; Q = np.c_[X.ravel(), Y.ravel()] + g.uniform(-.1, .1, (X.size, 2)) * step; Q = Q[contains_xy(poly.buffer(-step * .6), Q)]; allp = [Vector(q) for q in pts] + [Vector(q) for q in Q]
        v, _, f, *_ = delaunay_2d_cdt(allp, links, [], 1, 1e-5); P = np.array([[q.x, q.y] for q in v]); f = [q for q in f if contains_xy(poly, *P[list(q)].mean(axis=0))]; P = P + .011 * np.array([[noise.noise(Vector((q[0] * 1.9, q[1] * 1.9, seed + 4))), noise.noise(Vector((q[0] * 1.9, q[1] * 1.9, seed + 9)))] for q in P]); Z = height(P, poly, tall) + z0; me = bpy.data.meshes.new(name); me.from_pydata([(a, b, c) for (a, b), c in zip(P, Z)], [], f); u1 = me.uv_layers.new(name="UVMap"); u2 = me.uv_layers.new(name="Todo")
        for q in me.polygons:
            q.use_smooth = True
            for li in q.loop_indices: a, b = P[me.loops[li].vertex_index]; u1.data[li].uv = ((a - ax) / aw, (b - ay) / ah) if arts else (-9, -9); u2.data[li].uv = ((a - x0) / bw, (b - y0) / bw)
        o = link(me, name, mat); m = o.modifiers.new("s", "SOLIDIFY"); m.thickness = .016; m.offset = -1; return o
    if holes: back = soft(whole.buffer(-.012)).difference(holes[1]); sheet(max(back.geoms, key=lambda q: q.area) if hasattr(back, "geoms") else back, .012, .004, False)
    o = sheet(front, .072, lift, True); img, _ = stitches(o, outline, holes, mat); n, l = mat.node_tree.nodes, mat.node_tree.links; b = n["Principled BSDF"]; q = n.new("ShaderNodeUVMap"); q.uv_map = "Todo"; t = n.new("ShaderNodeTexImage"); t.image = img; l.new(q.outputs[0], t.inputs[0]); u = n.new("ShaderNodeBump"); u.name = "Costura"; u.inputs["Strength"].default_value = .7; u.inputs["Distance"].default_value = .014; l.new(t.outputs[0], u.inputs["Height"]); l.new(u.outputs[0], b.inputs["Normal"]); return o


def cloth(name, outline, holes, step, mat, art_box, frames=(16, 70), puff=2.2, seed=3, stiff=8, lift=.05, folds=.0, open_edges=()):
    """Dos telas unidas por el borde que se inflan un poco y caen: las arrugas salen de la física."""
    if name != "bolsa": return drape(name, outline, holes, mat, art_box, seed)
    import random; from shapely.geometry import Polygon, Point
    rnd = random.Random(seed); front, back = Polygon(outline).difference(holes[0]) if holes else Polygon(outline), Polygon(outline).difference(holes[1]) if holes else Polygon(outline)
    def sheet(poly):
        ring = [poly.exterior.interpolate(d) for d in [i * poly.exterior.length / round(poly.exterior.length / step) for i in range(round(poly.exterior.length / step))]]; pts = [Vector((p.x, p.y)) for p in ring]; k = len(pts)
        x0, y0, x1, y1 = poly.bounds; inner = poly.buffer(-step * .6); y, row = y0, 0
        while y < y1:
            x = x0 + (row % 2) * step / 2
            while x < x1:
                q = (x + rnd.uniform(-.12, .12) * step, y + rnd.uniform(-.12, .12) * step)
                if inner.contains(Point(q)): pts.append(Vector(q))
                x += step
            y += step * .866; row += 1
        out = delaunay_2d_cdt(pts, [(i, (i + 1) % k) for i in range(k)], [], 1, 1e-5); return out[0], out[2]
    bm = bmesh.new(); lay = bm.loops.layers.uv.new("UVMap"); seam = bm.loops.layers.uv.new("Todo"); ax, ay, aw, ah = art_box; bx0, by0, bx1, by1 = Polygon(outline).bounds; bw = max(bx1 - bx0, by1 - by0)
    for poly, z, flip in ((front, lift + .05, False), (back, lift, True)):
        v, f = sheet(poly); vs = [bm.verts.new((*p, z + folds * noise.noise(Vector((p.x * 2.4, p.y * 2.4, seed))))) for p in v]
        for t in f:
            try: q = bm.faces.new([vs[i] for i in (reversed(t) if flip else t)])
            except ValueError: continue
            q.smooth = True
            for lp in q.loops: lp[lay].uv = ((lp.vert.co.x - ax) / aw, (lp.vert.co.y - ay) / ah); lp[seam].uv = ((lp.vert.co.x - bx0) / bw, (lp.vert.co.y - by0) / bw)
    # Se cosen los bordes que comparten las dos piezas.
    edge = [v for v in bm.verts if v.is_boundary and not any(a <= v.co.x <= c and b <= v.co.y <= d for a, b, c, d in open_edges)]; bmesh.ops.remove_doubles(bm, verts=edge, dist=step * .55)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o = link(me, name, mat)
    bpy.context.view_layer.objects.active = o; o.select_set(True); m = o.modifiers.new("tela", "CLOTH"); c = m.settings; c.quality = 8; c.mass = .25; c.tension_stiffness = c.compression_stiffness = 18; c.shear_stiffness = 8; c.bending_stiffness = stiff / 160; c.air_damping = 2; c.use_pressure = True
    col = m.collision_settings; col.distance_min = .006; col.use_self_collision = True; col.self_distance_min = .004; col.collision_quality = 4
    s = bpy.context.scene; c.uniform_pressure_force = puff; c.keyframe_insert("uniform_pressure_force", frame=1); c.uniform_pressure_force = puff; c.keyframe_insert("uniform_pressure_force", frame=frames[0]); c.uniform_pressure_force = -.12; c.keyframe_insert("uniform_pressure_force", frame=frames[0] + 8)
    fl = bpy.data.objects["fondo"]; bpy.context.view_layer.objects.active = fl; fl.modifiers.new("choque", "COLLISION"); fl.collision.cloth_friction = 12; fl.collision.thickness_outer = .008
    m.point_cache.frame_end = frames[1]; s.frame_end = frames[1]
    for i in range(1, frames[1] + 1): s.frame_set(i)
    ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); done = bpy.data.meshes.new_from_object(ev); o.modifiers.clear(); o.data = done
    sd = o.modifiers.new("s", "SOLIDIFY"); sd.thickness = .011
    img, _ = stitches(o, outline, holes, mat); n, l = mat.node_tree.nodes, mat.node_tree.links; b = n["Principled BSDF"]; q = n.new("ShaderNodeUVMap"); q.uv_map = "Todo"; t = n.new("ShaderNodeTexImage"); t.image = img; l.new(q.outputs[0], t.inputs[0]); u = n.new("ShaderNodeBump"); u.name = "Costura"; u.inputs["Strength"].default_value = .5; u.inputs["Distance"].default_value = .012; l.new(t.outputs[0], u.inputs["Height"]); l.new(u.outputs[0], b.inputs["Normal"])
    return o


def scan(m, name, scale=1., space="Object", normal=1., tint=None, colour=0., rough=None, disp=0.):
    """Pone sobre un material el relieve y la rugosidad de una superficie escaneada (Poly Haven, CC0)."""
    f = assets.surface(name); nt = m.node_tree; n, l = nt.nodes, nt.links; b = n["Principled BSDF"]; co = n.new("ShaderNodeTexCoord"); mp = n.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (scale,) * 3; l.new(co.outputs[space], mp.inputs[0])
    def tex(key, data=True):
        t = n.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(f[key], check_existing=True); t.projection = "BOX"; t.projection_blend = .25; l.new(mp.outputs[0], t.inputs[0])
        if data: t.image.colorspace_settings.name = "Non-Color"
        return t
    if normal and "height" in f:
        # El relieve entra como altura: sirve en cualquier cara sin depender de las coordenadas de la malla.
        u = n.new("ShaderNodeBump"); u.inputs["Strength"].default_value = min(1, .55 * normal); u.inputs["Distance"].default_value = .012 / scale; l.new(tex("height").outputs[0], u.inputs["Height"])
        old = b.inputs["Normal"].links; keep = old[0].from_socket if old and old[0].from_node.name.startswith("Costura") else None
        if keep: l.new(keep, u.inputs["Normal"])
        l.new(u.outputs[0], b.inputs["Normal"])
    if rough is not None:
        k = n.new("ShaderNodeMapRange"); k.inputs[1].default_value = 0; k.inputs[2].default_value = 1; k.inputs[3].default_value = rough[0]; k.inputs[4].default_value = rough[1]; l.new(tex("rough").outputs[0], k.inputs[0]); l.new(k.outputs[0], b.inputs["Roughness"])
    if colour:
        t = tex("color", False); g = n.new("ShaderNodeRGBToBW"); l.new(t.outputs[0], g.inputs[0]); from PIL import Image; import numpy as np
        v = np.asarray(Image.open(f["color"]).convert("RGB").resize((64, 64))) / 255.; mean = float((((v + .055) / 1.055) ** 2.4 @ [.2126, .7152, .0722]).mean()); d = n.new("ShaderNodeMath"); d.operation = "DIVIDE"; d.inputs[1].default_value = mean; l.new(g.outputs[0], d.inputs[0]); x = n.new("ShaderNodeMix"); x.data_type = "RGBA"; x.blend_type = "MULTIPLY"; x.inputs[0].default_value = colour
        prev = b.inputs["Base Color"].links; l.new(prev[0].from_socket, x.inputs[6]) if prev else setattr(x.inputs[6], "default_value", b.inputs["Base Color"].default_value)
        if tint == "propio": l.new(t.outputs[0], b.inputs["Base Color"])
        else: c = n.new("ShaderNodeCombineColor"); [l.new(d.outputs[0], c.inputs[i]) for i in range(3)]; l.new(c.outputs[0], x.inputs[7]); l.new(x.outputs[2], b.inputs["Base Color"])
    return m


# Escenario de cada foto: superficie, tamaño de la textura, si conserva el color de la marca, luz y foco.
WOOD, CONCRETE, PLASTER, OAK, DARK = "wood_table_001", "concrete_floor_worn_001", "white_plaster_02", "oak_veneer_01", "black_oak_veneer"
SET = {k: (CONCRETE, .22, True) for k in ("camiseta", "frase", "noche", "manga", "sudadera", "bolsa", "tenis", "tablas", "pines", "correa", "reloj90", "gorro", "botella", "paraguas", "tope", "pinguinos", "rov")}
SET.update({k: (CONCRETE, .22, True) for k in ("anillo", "collar", "buzo", "goteo", "pisapapeles", "gafas", "aretes")})
SET.update({k: (OAK, .3, False) for k in ("libretas", "taza", "bandeja")}, kril=(PLASTER, .2, True), radio=(PLASTER, .2, True), reloj=(PLASTER, .2, True), afiches=(PLASTER, .16, True))
FABRIC = (("algodon", "cotton_jersey", 1.5), ("felpa", "jogging_melange", 1.2), ("lona", "hessian_380", 1.1), ("asa", "hessian_380", 1.1), ("tapa", "hessian_380", 1.6), ("cara", "hessian_380", 1.6), ("funda", "hessian_380", 1.8))


def shoot(name):
    """La toma: luz de estudio medida, superficies escaneadas, foco con profundidad y revelado de cámara."""
    from PIL import Image; import numpy as np
    s = bpy.context.scene; cam = s.camera; dark = s.world.node_tree.nodes["Background"].inputs[1].default_value < .31; look = cam.matrix_world.to_quaternion() @ Vector((0, 0, -1)); floor = bpy.data.objects.get("fondo")
    if name in SET and "negro" not in bpy.data.materials: bandera_negra()
    w = s.world.node_tree; bg = w.nodes["Background"]; env = w.nodes.new("ShaderNodeTexEnvironment"); env.image = bpy.data.images.load(assets.light("studio_small_09" if not dark else "studio_small_03")); co = w.nodes.new("ShaderNodeTexCoord"); mp = w.nodes.new("ShaderNodeMapping"); mp.inputs["Rotation"].default_value = (0, 0, math.radians(150)); w.links.new(co.outputs["Generated"], mp.inputs[0]); w.links.new(mp.outputs[0], env.inputs[0]); w.links.new(env.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = .16 if dark else .26 if "Costura" in str([n.name for m in bpy.data.materials if m.use_nodes for n in m.node_tree.nodes]) else .5
    for o in s.objects:
        if o.type == "LIGHT": o.data.energy *= .95 if dark else .72
    if floor and not floor.hide_render:
        if name in SET: surf, k, own = SET[name]; scan(bpy.data.materials["fondo"], surf, k, normal=.9, tint=None if own else "propio", colour=.75 if own else 1, rough=(.42, .8))
        elif dark: scan(bpy.data.materials["fondo"], DARK, .3, normal=.6, colour=.6, rough=(.16, .5))
    if "pared" in bpy.data.materials or "cal" in bpy.data.materials: scan(bpy.data.materials.get("cal") or bpy.data.materials["pared"], PLASTER, .2, normal=1, colour=.6, rough=(.6, .95))
    for m in bpy.data.materials:
        if not m.use_nodes or m.name == "fondo" or "Principled BSDF" not in m.node_tree.nodes: continue
        b = m.node_tree.nodes["Principled BSDF"]; f = next((q for q in FABRIC if m.name.startswith(q[0])), None)
        if f and not (m.name.startswith("tapa") and b.inputs["Coat Weight"].default_value > .1): scan(m, f[1], f[2], normal=1.5, colour=.55); b.inputs["Roughness"].default_value = .92; b.inputs["Sheen Weight"].default_value = .05
        elif not b.inputs["Roughness"].links and b.inputs["Roughness"].default_value < .6:
            # Nada está impecable: huellas y roces cambian un poco el brillo.
            n, l = m.node_tree.nodes, m.node_tree.links; r0 = b.inputs["Roughness"].default_value; c = n.new("ShaderNodeTexCoord"); z = n.new("ShaderNodeTexNoise"); z.inputs["Scale"].default_value = 3.2; z.inputs["Detail"].default_value = 9; z.inputs["Roughness"].default_value = .72; l.new(c.outputs["Object"], z.inputs["Vector"]); k = n.new("ShaderNodeMapRange"); k.inputs[1].default_value = .3; k.inputs[2].default_value = .75; k.inputs[3].default_value = max(.03, r0 * .78); k.inputs[4].default_value = r0 * 1.35 + .03; l.new(z.outputs[0], k.inputs[0]); l.new(k.outputs[0], b.inputs["Roughness"])
    if cam.data.type == "PERSP":
        # El foco va a la primera pieza que mira la cámara, no al fondo.
        bpy.context.view_layer.update(); look = cam.matrix_world.to_quaternion() @ Vector((0, 0, -1)); hide = floor and floor.hide_viewport; near = []
        if floor: floor.hide_viewport = True
        dg = bpy.context.evaluated_depsgraph_get(); up, side = cam.matrix_world.to_quaternion() @ Vector((0, 1, 0)), cam.matrix_world.to_quaternion() @ Vector((1, 0, 0))
        for i in range(-3, 4):
            for j in range(-3, 4):
                hit, at, *_ = s.ray_cast(dg, cam.location, (look + side * i * .05 + up * j * .05).normalized())
                if hit: near.append((at - cam.location).dot(look))
        if floor: floor.hide_viewport = hide
        near.sort(); cam.data.dof.use_dof = True; cam.data.dof.focus_distance = near[len(near) // 3] if near else (Vector((0, 0, .6)) - cam.location).length; cam.data.dof.aperture_fstop = 1.6 if name in SET or not dark else 1.2; cam.data.dof.aperture_blades = 9
    s.view_settings.view_transform = "AgX"; s.view_settings.look = "AgX - Medium High Contrast"; s.view_settings.exposure = .45 if not dark else .3
    if not DRAFT: s.render.resolution_x = s.render.resolution_x * 9 // 10; s.render.resolution_y = s.render.resolution_y * 9 // 10; s.cycles.samples = 36; s.cycles.adaptive_threshold = .05; s.cycles.max_bounces = 5
    s.render.filepath = str(T / f"{name}.png"); bpy.ops.render.render(write_still=True); a = np.asarray(Image.open(T / f"{name}.png").convert("RGB")).astype("float32"); g = np.random.default_rng(7).normal(0, 1.7, a.shape[:2])[..., None]; Image.fromarray(np.clip(a + g * (1.15 - a / 255 * .8), 0, 255).astype("uint8")).save(OUT / f"{name}.webp", quality=88, method=6); print("listo", name, flush=True)


def stitches(o, outline, holes, mat):
    """Costuras: cuello acanalado, dobladillos y puntadas, como relieve y sombra sobre toda la prenda."""
    from shapely.geometry import Polygon
    p = Polygon(outline); x0, y0, x1, y1 = p.bounds; W = max(x1 - x0, y1 - y0); k = 1000 / W; me = o.data; u = me.uv_layers.get("Todo") or me.uv_layers.new(name="Todo"); path = lambda g: "".join("M" + "L".join(f"{(x - x0) * k:.1f} {1000 - (y - y0) * k:.1f}" for x, y in q.exterior.coords) + "Z" for q in (g.geoms if hasattr(g, "geoms") else [g]) if len(q.exterior.coords) > 3)
    line = lambda d, w=2.4, dash="7 4", c="#fff": f'<path d="{d}" fill="none" stroke="{c}" stroke-width="{w}" stroke-dasharray="{dash}" stroke-linecap="round"/>'
    body = "".join(line(path(p.buffer(-q))) for q in (.075, .1)); front = p.difference(holes[0]) if holes else p; neck = ""
    if holes: h = holes[0]; ring = h.buffer(.13); neck = f'<path d="{path(ring)}" fill="#808080"/>' + "".join(f'<path d="M{(h.centroid.x - x0) * k:.1f} {1000 - (h.centroid.y - y0) * k:.1f}l{math.cos(a) * 400:.1f} {math.sin(a) * 400:.1f}" stroke="#fff" stroke-width="1.6"/>' for a in (i / 260 * 2 * math.pi for i in range(260))); neck = f'<clipPath id="c"><path d="{path(ring)}"/></clipPath><g clip-path="url(#c)">{neck}</g>' + line(path(h.buffer(.155)))
    img = art("costuras" + o.name, 1000, 1000, f'<rect width="1000" height="1000" fill="#808080"/>' + body + neck, px=4000); img.colorspace_settings.name = "Non-Color"
    return img, (x0, y0, W)


def camiseta():
    from shapely.geometry import Polygon
    stage("hielo", (0, -1.5, 7.4), (0, .02, 0), 66, sweep=False, key=(-4.4, 2.4, 2.9), power=1.15, size=1.5)
    half = [(0, -1.42), (.98, -1.42), (.95, -.4), (.96, .42), (1.62, .02), (1.98, .5), (1.32, 1.2), (.92, 1.36), (.42, 1.46), (0, 1.46)]; o = half + [(-x, y) for x, y in reversed(half[1:-1])]
    ell = lambda ry, y: Polygon([(.43 * math.cos(a), y + ry * math.sin(a)) for a in (i / 60 * 2 * math.pi for i in range(60))])
    m = material("algodon", "noche", .95, weave=.5, scale=240, image=art("cam", 100, 100, marca_nacar(50, 50, 43, "noche", "marea")))
    cloth("camiseta", o, (ell(.62, 1.5), ell(.2, 1.5)), .042, m, (-.53, -.42, 1.06, 1.06), puff=3.4, folds=.05, open_edges=((-.5, .9, .5, 1.6), (-1.02, -1.5, 1.02, -1.39)))
    shoot("camiseta")


def tee(name, floor, cloth_color, body, seed):
    from shapely.geometry import Polygon
    stage(floor, (0, -1.5, 7.4), (0, .02, 0), 66, sweep=False, key=(-4.4, 2.4, 2.9), power=1.15, size=1.5)
    half = [(0, -1.42), (.98, -1.42), (.95, -.4), (.96, .42), (1.62, .02), (1.98, .5), (1.32, 1.2), (.92, 1.36), (.42, 1.46), (0, 1.46)]; o = half + [(-x, y) for x, y in reversed(half[1:-1])]
    ell = lambda ry, y: Polygon([(.43 * math.cos(a), y + ry * math.sin(a)) for a in (i / 60 * 2 * math.pi for i in range(60))])
    cloth(name, o, (ell(.62, 1.5), ell(.2, 1.5)), .042, material("algodon", cloth_color, .95, weave=.5, scale=240, image=art(name, 100, 100, body)), (-.72, -.72, 1.44, 1.44), puff=3.4, folds=.05, seed=seed, open_edges=((-.5, .9, .5, 1.6), (-1.02, -1.5, 1.02, -1.39))); shoot(name)


def frase():
    lines = ("Aquí no hay", "osos. Ya", "preguntaron."); tee("frase", "rojo", "hueso", "".join(words(t, 9, 27 + i * 14.4, 13.6, C["noche"]) for i, t in enumerate(lines)) + marca_nacar(16, 73, 7.4, "hueso", "trenza"), 9)


def taza():
    stage("naranja", (.35, -5.2, 2.05), (.14, 0, .64), 76)
    body = [(0, .06), (.5, .06), (.53, .02), (.56, .02), (.6, .06), (.62, .12), (.62, 1.22), (.632, 1.245), (.632, 1.262), (.615, 1.272), (.6, 1.262), (.592, 1.23), (.59, .16), (.56, .1), (0, .1)]
    dense = [body[0]]
    for a, b in zip(body, body[1:]): dense += [(a[0] + (b[0] - a[0]) * t / 6, a[1] + (b[1] - a[1]) * t / 6) for t in range(1, 7)]
    w = 2.1; h = w * .62; m = material("esmalte", "blanco", .16, coat=.7, image=art("taza", 100, 100 * 1.0 / h, logo(18, 44, 10.4, C["noche"]) + f'<clipPath id="f"><rect x="-40" y="60" width="200" height="11"/></clipPath><g clip-path="url(#f)">{concha("escama", -10, 30, 60)}{concha("escama", 50, 30, 60)}</g>'))
    lathe("taza", dense, m, wrap=(w, .17, 1.17)); lathe("filo", [(.62 + .016 * math.cos(t), 1.262 + .016 * math.sin(t)) for t in (i / 20 * 2 * math.pi for i in range(21))], material("filo", "noche", .2, coat=.6))
    lathe("cafe", [(0, 1.08), (.59, 1.08)], material("cafe", "#2a1208", .08)); a = tube("asa", [(.6, 0, 1.0), (.86, 0, 1.02), (1.0, 0, .72), (.87, 0, .36), (.6, 0, .32)], .052, material("asa", "blanco", .16, coat=.7)); a.rotation_euler[2] = -.42
    shoot("taza")


def botella():
    stage("turquesa", (0, -7.4, 1.9), (0, 0, 1.18), 80, power=1.1)
    p = [(0, 0), (.38, 0), (.42, .03), (.43, .08)] + [(.43, .08 + 1.52 * i / 20) for i in range(1, 21)] + [(.43 - .15 * (1 - math.cos(t)), 1.6 + .28 * math.sin(t)) for t in (i / 14 * math.pi / 2 for i in range(1, 15))] + [(.275, 1.94)]
    lathe("cuerpo", p, material("pintura", "naranja", .36, metal=.0, coat=.35, weave=.1, scale=160, image=art("bot", 100, 100 * 1.4 / (1.7 * .43), f'<g transform="translate(50 96) rotate(-90)">{logo(-52, 0, 20, "#fff")}</g>')), wrap=(1.7, .16, 1.56)); lathe("concha", [(.431, .1), (.4345, .11), (.4345, .50), (.431, .51)], nacarado("concha", "marea", .9)); steel = material("acero", "#c9ced6", .22, metal=1)
    lathe("cuello", [(.272, 1.9), (.276, 1.92), (.276, 1.99), (.272, 2.0)], steel); lathe("tapa", [(.27, 2.0), (.3, 2.005), (.305, 2.03), (.305, 2.24), (.29, 2.27), (.0, 2.275)], material("tapa", "noche", .5), wobble=lambda a, z, r, j: r + (.005 * math.cos(a * 48) if 2.03 <= z <= 2.24 else 0), n=768)
    tube("aro", [(-.2, 0, 2.26), (-.17, 0, 2.48), (0, 0, 2.55), (.17, 0, 2.48), (.2, 0, 2.26)], .035, material("aro", "noche", .5))
    shoot("botella")


def gorro():
    stage("rosa", (.1, -6.2, 1.55), (0, 0, 1.0), 70, key=(-3.2, -2.6, 3.4))
    yarn = lambda c: material("lana" + c, c, 1.); ribs = 76
    def rib(depth, soft): return lambda a, z, r, j: r + depth * (abs(math.sin(a * ribs / 2)) ** .6 - .5) + soft * noise.noise(Vector((math.sin(a) * 1.7, math.cos(a) * 1.7, z * 1.6)))
    dome = [(.86, .3)] + [(.86 + .03 * math.sin(i / 14 * math.pi), .3 + .72 * i / 14) for i in range(1, 15)] + [(.86 * math.cos(t) ** .72, 1.02 + .68 * math.sin(t)) for t in (i / 26 * math.pi / 2 for i in range(1, 26))] + [(.02, 1.7)]
    lathe("copa", dome, yarn("amarillo"), n=1520, wobble=lambda a, z, r, j: rib(.034 * min(1, r / .5), .05)(a, z, r, j))
    fold = [(.86, .03), (.9, .0), (.95, .02), (.975, .1)] + [(.98, .1 + .42 * i / 10) for i in range(1, 11)] + [(.965, .57), (.92, .6), (.86, .58)]
    lathe("doblez", fold, yarn("amarillo"), n=1520, wobble=rib(.04, .02))
    # Parche tejido, curvado sobre el doblez.
    n = 48; w, h, r = .56, .4, 1.012; v = [(r * math.sin((i / n - .5) * w / r), -r * math.cos((i / n - .5) * w / r), .1 + h * j / n) for i in range(n + 1) for j in range(n + 1)]; me = bpy.data.meshes.new("parche"); me.from_pydata(v, [], [(i * (n + 1) + j, (i + 1) * (n + 1) + j, (i + 1) * (n + 1) + j + 1, i * (n + 1) + j + 1) for i in range(n) for j in range(n)]); u = me.uv_layers.new(name="UVMap")
    for p in me.polygons:
        p.use_smooth = True
        for li in p.loop_indices: k = me.loops[li].vertex_index; u.data[li].uv = (k // (n + 1) / n, k % (n + 1) / n)
    o = link(me, "parche", material("hilo", "noche", .9, sheen=.3, weave=.7, scale=170, image=art("par", 140, 100, f'<g>{concha("tejido", 0, -20, 140)}</g><rect x="12" y="15" width="116" height="70" rx="3" fill="{C["noche"]}"/>{logo(33, 50, 15.5, "#fff")}'))); s = o.modifiers.new("s", "SOLIDIFY"); s.thickness = .022
    # Borla.
    import random; rnd = random.Random(2); pm = bpy.data.meshes.new("borla"); vs, fs = [], []
    for _ in range(5200):
        a, b = rnd.uniform(0, 2 * math.pi), math.acos(rnd.uniform(-1, 1)); d = Vector((math.sin(b) * math.cos(a), math.sin(b) * math.sin(a), math.cos(b))); L = .3 * rnd.uniform(.86, 1.05); t = d.cross(Vector((rnd.random(), rnd.random(), rnd.random()))).normalized() * .011; e = d * L + Vector((0, 0, -.04 * L)); k = len(vs); vs += [d * .06 - t, d * .06 + t, e + t * .8, e - t * .8]; fs.append((k, k + 1, k + 2, k + 3))
    pm.from_pydata(vs, [], fs); o = link(pm, "borla", material("borla", "blanco", 1., sheen=.6)); o.location = (0, 0, 1.92)
    shoot("gorro")


def bolsa():
    stage("violeta", (0, -1.1, 7.2), (0, .1, 0), 72, sweep=False, key=(-4.2, 2.6, 3.2), power=1.1, size=1.5)
    m = material("lona", "hueso", .95, sheen=.2, weave=.9, scale=95, bump=.5, image=art("bol", 100, 100, marca_nacar(50, 46, 34, "hueso", "marea")))
    q = [(-1.02, -1.45), (1.02, -1.45), (1.0, .75), (-1.0, .75)]; d = [(q[i][0] + (q[(i + 1) % 4][0] - q[i][0]) * t / 8, q[i][1] + (q[(i + 1) % 4][1] - q[i][1]) * t / 8) for i in range(4) for t in range(8)]
    cloth("bolsa", d, None, .044, m, (-.86, -1.22, 1.72, 1.72), puff=2.6, folds=.05, stiff=30, open_edges=((-1.1, .7, 1.1, .8),))
    strap = material("asa", "hueso", .95, sheen=.2, weave=.9, scale=95, bump=.5)
    for x, z, k in ((.0, .05, 1.), (.1, .03, .86)):
        pts = [(-.5 + x * .4, .5, z + .05), (-.52 + x, .95, z), (-.38 + x, 1.45 * k + .1, z), (0 + x, 1.68 * k + .1, z), (.36 + x, 1.42 * k + .1, z), (.5 + x, .95, z), (.5 + x * .4, .5, z + .05)]; c = tube("asa", pts, .001, strap); c.data.bevel_depth = 0; c.data.extrude = .058; c.data.twist_mode = "Z_UP"; [setattr(q, "tilt", math.pi / 2) for q in c.data.splines[0].bezier_points]; s = c.modifiers.new("s", "SOLIDIFY"); s.thickness = .018; c.scale[2] = .3; c.location[2] = .055
    shoot("bolsa")


def libretas():
    stage("amarillo", (1.5, -5.2, 5.6), (.05, .06, .12), 68, sweep=False, key=(-3.6, 1.6, 4.2), size=2)
    paper = material("papel", "#f6f1e6", .9)
    for i, (c, ink, x, y, z, a) in enumerate((("azul", "#fff", .72, .56, 0, -.34), ("rojo", "#fff", -.66, .42, 0, .22), ("noche", "#fff", .02, -.28, .17, .05))):
        body = f'<rect width="100" height="142" fill="{C[c]}"/>' + (marca_nacar(50, 70, 34, c, "escama") if i == 2 else f'<clipPath id="l"><rect width="24" height="142"/></clipPath><g clip-path="url(#l)">{concha(("trenza", "marea")[i], 0, 0, 142)}</g>' + logo(38, 124, 8, ink)) + (f'<g opacity=".95">{mark(64, 34, 62, "#ffffff22")}</g>' if i != 2 else "")
        cov = material("tapa" + c, c, .62, weave=.35, scale=260, bump=.08); face = material("cara" + c, c, .62, image=art("lib" + c, 100, 142, body), weave=.35, scale=260, bump=.08); kw = dict(turn=a)
        box("hojas", 1.36, 1.96, .125, paper, (x, y, z + .018), bevel=.012, **kw); box("dorso", 1.42, 2.02, .018, cov, (x, y, z), bevel=.008, **kw); box("frente", 1.42, 2.02, .018, cov, (x, y, z + .143), bevel=.008, face=face, **kw)
        ex = .6; b = box("elastico", .035, 2.035, .172, material("liga" + c, "amarillo" if i != 2 else "naranja", .8), (x + ex * math.cos(a), y + ex * math.sin(a), z - .003), bevel=.01, **kw)
    shoot("libretas")


def pines():
    stage("azul", (0, -2.6, 5.4), (0, .02, 0), 62, sweep=False, key=(-3, 1.8, 3.6), size=1.6)
    gold = material("oro", "#e9b44c", .2, metal=1); shape = hole(4)
    for i, c in enumerate(("noche", "naranja", "amarillo", "blanco", "verde", "rosa")):
        x, y = (i % 3 - 1) * 1.02, (.5 - i // 3) * 1.04; r = .42; g = bpy.data.objects.new("pin", None); a = (i * 37 % 11 - 5) * .06
        lathe("canto", [(0, 0), (r + .02, 0), (r + .035, .02), (r + .035, .075), (r + .022, .088), (r, .088), (r - .003, .07), (0, .07)], gold, at=(x, y, 0)); lathe("esmalte", [(r - .002, .06), (r - .002, .079), (r - .02, .083), (0, .083)], nacarado("esm" + c, ("marea", "trenza", "escama", "tejido", "marea", "escama")[i], 1.5, rough=.1), at=(x, y, 0))
        k = r / 50 * .97; bm = bmesh.new(); vs = [bm.verts.new((px * k, py * k, 0)) for px, py in shape]; fa = bm.faces.new(vs); e = bmesh.ops.extrude_face_region(bm, geom=[fa]); [setattr(q.co, "z", .096) for q in e["geom"] if isinstance(q, bmesh.types.BMVert)]; bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4]); me = bpy.data.meshes.new("tierra"); bm.to_mesh(me); bm.free(); o = link(me, "tierra", gold); o.location = (x, y, 0); o.rotation_euler[2] = a
    shoot("pines")


def afiches():
    from PIL import Image
    stage("hueso", (.0, -7.2, 1.62), (0, 1.2, 1.62), 60, sweep=False, key=(-4, -3.2, 5), power=1.25)
    wall = bpy.data.meshes.new("pared"); wall.from_pydata([(-14, 1.3, 0), (14, 1.3, 0), (14, 1.3, 9), (-14, 1.3, 9)], [], [(0, 1, 2, 3)]); link(wall, "pared", material("cal", "#eef1f6", .95, weave=.25, scale=14, bump=2)); wood = material("madera", "#c79a67", .5)
    for i, (c, ink, big, small) in enumerate((("naranja", "#fff", "¿Quién vive", "aquí?"), ("noche", "#fff", "El vacío", "es la Antártida."), ("turquesa", "#fff", "Mira", "hacia el sur."))):
        x = (i - 1) * 1.72; sz = 11.6; body = f'<rect width="100" height="140" fill="{C[c]}"/>' + f'<g opacity="{1 if i == 1 else .96}">{mark(50 if i == 1 else (66 if i == 0 else 34), 50 if i == 1 else (40 if i == 0 else 88), 36 if i == 1 else 56, ink)}</g>' + words(big, 7, 113 if i != 2 else 16, sz, ink if i == 1 else C["noche"]) + words(small, 7, 124.5 if i != 2 else 27.5, sz, ink if i == 1 else C["noche"]) + line(7, 131.5, 86, 1.3)
        p = box("lamina", 1.4, 1.96, .01, wood, bevel=.001, face=material("lam" + c, c, .7, image=art("afi" + c, 100, 140, body)), seg=1); p.rotation_euler[0] = math.pi / 2; p.location = (x, 1.262, 1.75)
        for w, h, dx, dz in ((1.5, .05, 0, .995), (1.5, .05, 0, -.995), (.05, 1.94, .725, 0), (.05, 1.94, -.725, 0)): f = box("marco", w, .07, h, wood, bevel=.006); f.location = (x + dx, 1.255, 1.75 + dz)
    shoot("afiches")


def flow(count=2600, seed=5, steps=46, slow=.02):
    """Trozos de las corrientes reales (SMOC) en el plano polar, en unidades de 4.900 km."""
    import base64, json, random; import numpy as np
    d = json.loads((ROOT / "public/data/science/polar_smoc_currents.json").read_text()); n, a = d["n"], np.frombuffer(base64.b64decode(d["data"]), "<i2"); u, v = a[:n * n].reshape(n, n), a[n * n:].reshape(n, n); rnd = random.Random(seed); out, R = [], 4.85e6
    while len(out) < count:
        t, r = rnd.uniform(0, 2 * math.pi), math.sqrt(rnd.uniform(.05, 1)) * R; x, y, pts, sp = r * math.sin(t), r * math.cos(t), [], 0
        for _ in range(steps):
            i, j = round((x + d["half"]) / d["step"]), round((y + d["half"]) / d["step"])
            if not (0 <= i < n and 0 <= j < n) or u[j, i] == d["nodata"] or math.hypot(x, y) > R: break
            lon = math.atan2(x, y); a_, b_ = u[j, i] / 1000, v[j, i] / 1000; vx, vy = a_ * math.cos(lon) + b_ * math.sin(lon), -a_ * math.sin(lon) + b_ * math.cos(lon); k = math.hypot(vx, vy)
            if k < slow: break
            pts.append((x / 4.9e6, y / 4.9e6)); sp += k; x += vx / k * 5e4; y += vy / k * 5e4
        if len(pts) > 5: out.append((pts, sp / len(pts)))
    return out


def shards(lines, sx, sy, k, seed=1):
    """Cada línea se corta en astillas, como el nácar que se incrusta en la laca. Tono al azar: cada astilla refleja distinto."""
    import random; rnd = random.Random(seed); o = []
    for pts, sp in lines:
        i = 0
        while i < len(pts) - 1:
            m = rnd.choice((1, 1, 2, 3, 5)); a, b = pts[i], pts[min(len(pts) - 1, i + m)]; i += m + rnd.choice((0, 1, 1)); g = int(255 * rnd.random()); w = (.35 + min(1, sp / .5) * 1.5) * k * rnd.uniform(.6, 1.2)
            if abs(sx(a) - sx(b)) > 300: continue
            o.append(f'<path d="M{sx(a):.2f} {sy(a):.2f}L{sx(b):.2f} {sy(b):.2f}" stroke="rgb({g},{g},{int(255 * rnd.uniform(.25, 1))})" stroke-width="{w:.2f}"/>')
    return "".join(o)


def lacquer(name, image, uv="UVMap", base=(.004, .004, .012, 1), stone=None):
    """Laca negra con nácar: el tono cambia con el ángulo de la luz y con cada astilla."""
    m = bpy.data.materials.new(name); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; b = n["Principled BSDF"]; b.inputs["Roughness"].default_value = .3; b.inputs["Coat Weight"].default_value = 1; b.inputs["Coat Roughness"].default_value = .035
    q = n.new("ShaderNodeUVMap"); q.uv_map = uv; t = n.new("ShaderNodeTexImage"); t.image = image; t.image.colorspace_settings.name = "Non-Color"; t.extension = "CLIP"; l.new(q.outputs[0], t.inputs[0]); s = n.new("ShaderNodeSeparateColor"); l.new(t.outputs[0], s.inputs[0])
    lw = n.new("ShaderNodeLayerWeight"); lw.inputs[0].default_value = .5; nz = n.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 2.2; co = n.new("ShaderNodeTexCoord"); l.new(co.outputs["Object"], nz.inputs["Vector"]); add = n.new("ShaderNodeMath"); add.operation = "MULTIPLY_ADD"; add.inputs[1].default_value = 1.3; l.new(lw.outputs[1], add.inputs[0]); mu = n.new("ShaderNodeMath"); mu.operation = "MULTIPLY_ADD"; mu.inputs[1].default_value = .55; l.new(s.outputs[0], mu.inputs[0]); l.new(nz.outputs[0], mu.inputs[2]); l.new(mu.outputs[0], add.inputs[2]); fr = n.new("ShaderNodeMath"); fr.operation = "FRACT"; l.new(add.outputs[0], fr.inputs[0])
    r = n.new("ShaderNodeValToRGB"); e = r.color_ramp.elements; e[0].color = (.1, .85, .72, 1); e[1].color = (.1, .85, .72, 1); e[1].position = 1
    for p, c in ((.22, (.16, .4, 1, 1)), (.42, (.5, .24, 1, 1)), (.6, (1, .3, .62, 1)), (.76, (1, .72, .45, 1)), (.88, (.72, 1, .8, 1))): e.new(p).color = c
    l.new(fr.outputs[0], r.inputs[0]); x = n.new("ShaderNodeMix"); x.data_type = "RGBA"; x.inputs[6].default_value = base; l.new(r.outputs[0], x.inputs[7]); l.new(t.outputs[1], x.inputs[0]); l.new(x.outputs[2], b.inputs["Base Color"]); mt = n.new("ShaderNodeMath"); mt.operation = "MULTIPLY"; mt.inputs[1].default_value = .75; l.new(t.outputs[1], mt.inputs[0]); l.new(mt.outputs[0], b.inputs["Metallic"])
    em = n.new("ShaderNodeMath"); em.operation = "MULTIPLY"; l.new(t.outputs[1], em.inputs[0]); l.new(s.outputs[2], em.inputs[1]); e2 = n.new("ShaderNodeMath"); e2.operation = "MULTIPLY"; e2.inputs[1].default_value = .55; l.new(em.outputs[0], e2.inputs[0]); l.new(r.outputs[0], b.inputs["Emission Color"]); l.new(e2.outputs[0], b.inputs["Emission Strength"])
    return m, b, t


def night(eye, look, lens, strips):
    """Estudio oscuro: casi todo lo que se ve es el reflejo de unas luces largas."""
    s = stage("#0a0a16", eye, look, lens, power=.0001); s.world.node_tree.nodes["Background"].inputs[0].default_value = (.1, .12, .3, 1); s.world.node_tree.nodes["Background"].inputs[1].default_value = .12
    f = bpy.data.materials["fondo"].node_tree.nodes["Principled BSDF"]; f.inputs["Roughness"].default_value = .22; f.inputs["Base Color"].default_value = (.006, .006, .022, 1)
    for at, w, h, e, tint in strips:
        d = bpy.data.lights.new("tira", "AREA"); d.shape = "RECTANGLE"; d.size = w; d.size_y = h; d.energy = e; d.color = tint; o = bpy.data.objects.new("tira", d); s.collection.objects.link(o); o.location = at; o.rotation_euler = (Vector(look) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    return s


def nacar():
    """Una pieza propia: el océano del sur en nácar sobre laca negra y el continente en piedra."""
    night((0, -5.6, 2.1), (0, 0, 1.02), 74, (((-3.4, -2.4, 4.4), .7, 4, 260, (1, .96, .9)), ((3.6, -1.6, 2.6), .4, 4, 170, (.75, .85, 1)), ((.4, 2.4, 3.6), 5, .5, 180, (1, 1, 1))))
    bpy.ops.mesh.primitive_uv_sphere_add(segments=512, ring_count=256, radius=1); o = bpy.context.object; o.location = (0, 0, 1.0); me = o.data; axis = Vector((0, -5.6, 1.5)).normalized(); up = Vector((0, 0, 1)); right = up.cross(axis).normalized() * -1; up = axis.cross(right) * -1; right = -right if right.x < 0 else right; up = -up if up.z < 0 else up
    k = 1.02; land = [(x / 50 * .245 * 2.0, y / 50 * .245 * 2.0) for x, y in hole(6)]; from shapely.geometry import Polygon, Point; from shapely.prepared import prep; shape = Polygon(land).buffer(0); near = prep(shape.buffer(.02)); u = me.uv_layers.active
    for v in me.vertices:
        d = v.co.normalized(); a = math.acos(max(-1, min(1, d.dot(axis)))); e = Vector((d.dot(right), d.dot(up))); e = e.normalized() * a / (math.pi / 2) if e.length > 1e-6 else e
        if a < 1.2 and near.contains(Point(e)):
            depth = min(1, max(0, shape.exterior.distance(Point(e)) / .035)) if shape.contains(Point(e)) else 0; rough = noise.fractal(d * 9, 1, 2.1, 6) ; v.co = d * (1 + depth * (.03 + .035 * rough))
    for p in me.polygons:
        p.use_smooth = True
        for li in p.loop_indices:
            d = me.vertices[me.loops[li].vertex_index].co.normalized(); a = math.acos(max(-1, min(1, d.dot(axis)))) / (math.pi / 2); e = Vector((d.dot(right), d.dot(up))); e = e.normalized() * a if e.length > 1e-6 else e; u.data[li].uv = (e.x / 2 / k + .5, e.y / 2 / k + .5)
    sx, sy = (lambda q: 1000 + q[0] * 980), (lambda q: 1000 - q[1] * 980); d = "M" + "L".join(f"{1000 + x * 980:.1f} {1000 - y * 980:.1f}" for x, y in land) + "Z"
    m, b, t = lacquer("laca", art("nacar", 2000, 2000, f'<g fill="none">{shards(flow(5200, steps=30), sx, sy, 3.4)}</g>', px=4000)); st = art("piedra", 2000, 2000, f'<path d="{d}" fill="#fff"/>', px=2000); n, l = m.node_tree.nodes, m.node_tree.links; tt = n.new("ShaderNodeTexImage"); tt.image = st; tt.extension = "CLIP"; q = n.new("ShaderNodeUVMap"); q.uv_map = u.name; [setattr(z, "uv_map", u.name) for z in n if z.type == "UVMAP"]; l.new(q.outputs[0], tt.inputs[0])
    for s_, v0, v1 in (("Roughness", .3, .62), ("Coat Weight", 1, .12)): mp = n.new("ShaderNodeMapRange"); mp.inputs[3].default_value = v0; mp.inputs[4].default_value = v1; l.new(tt.outputs[1], mp.inputs[0]); l.new(mp.outputs[0], b.inputs[s_])
    mix = n.new("ShaderNodeMix"); mix.data_type = "RGBA"; src = b.inputs["Base Color"].links[0].from_socket; l.new(src, mix.inputs[6]); mix.inputs[7].default_value = (.055, .058, .075, 1); l.new(tt.outputs[1], mix.inputs[0]); l.new(mix.outputs[2], b.inputs["Base Color"]); me.materials.append(m)
    shoot("nacar")


def carro():
    """Un carro inventado (no copia ninguna marca) forrado con las corrientes en nácar."""
    import numpy as np; from scipy.interpolate import PchipInterpolator as Pc
    night((-5.7, -7.6, 1.9), (-.16, 0, .56), 71, (((-1, -3.6, 5), 6.5, .5, 300, (1, .97, .92)), ((-5.6, -2.4, 2.6), .35, 3.4, 170, (.7, .82, 1)), ((0, 3, 4.2), 7, .6, 380, (1, 1, 1)), ((5, -3.4, 2.4), .5, 3, 170, (1, .5, .25)), ((0, -8, 3.6), 7, .22, 60, (.8, .85, 1))))
    P = lambda *q: Pc(*zip(*q)); top = P((-2.36, .52), (-2.3, .66), (-2.05, .78), (-1.4, .9), (-.98, .965), (-.3, 1.29), (.2, 1.42), (.62, 1.43), (1.15, 1.31), (1.7, 1.08), (2.1, 1.0), (2.3, .97), (2.36, .84)); belt = P((-2.36, .5), (-2.3, .62), (-2.05, .73), (-1.4, .83), (-.98, .88), (0, .92), (1, .96), (1.7, .985), (2.1, .985), (2.3, .95), (2.36, .82)); wide = P((-2.36, .5), (-2.28, .7), (-2.05, .84), (-1.5, .915), (0, .92), (1.5, .925), (2.05, .88), (2.28, .77), (2.36, .6)); low = P((-2.36, .3), (-2.2, .2), (-1.6, .17), (1.6, .17), (2.2, .24), (2.36, .36))
    N, K = 260, 96; xs = np.concatenate([[-2.36], -2.36 + .16 * np.linspace(0, 1, 24)[1:] ** 1.6, np.linspace(-2.2, 2.2, N)[1:-1], 2.36 - .16 * np.linspace(1, 0, 24)[:-1] ** 1.6, [2.36]]); V, S = [], []
    for x in xs:
        z0, zb, zt, w = (float(q(x)) for q in (low, belt, top, wide)); t = max(0, min(1, (zt - zb - .07) / .33)); t = t * t * (3 - 2 * t); wr = w * .8 * (1 - t) + .58 * t
        c = [(0, z0), (w * .7, z0), (w * .9, z0 + .025), (w * .985, z0 + .14), (w, z0 + (zb - z0) * .55), (w * .985, zb - .07), (w * .955, zb - .012), (w * .925, zb + .012 + .01 * t), (w * .925 * .5 + wr * .5 + .05 * t, zb + (zt - zb) * (.5 if t else .55)), (wr + .035, zt - .065 * t - .012), (wr - .06, zt - .012 * t - .004), (wr * .5, zt), (0, zt + .004)]
        q = np.array(c); d = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]; sp = np.linspace(0, 12, K); V.append([(float(a), float(b)) for a, b in zip(Pc(range(13), q[:, 0])(sp), Pc(range(13), q[:, 1])(sp))])
    bm = bmesh.new(); uv = bm.loops.layers.uv.new("UVMap"); side = bm.loops.layers.uv.new("lado"); door = bm.loops.layers.uv.new("puerta"); info = {}
    ring = [[[bm.verts.new((float(x), s * -y, z)) for y, z in V[i]] for i, x in enumerate(xs)] for s in (1, -1)]
    for h, R in enumerate(ring):
        for i, x in enumerate(xs):
            for j in range(K): info[R[i][j]] = ((float(x) + 2.4) / 4.8, j / (K - 1), h)
        for i in range(len(xs) - 1):
            for j in range(K - 1): f = [R[i][j], R[i + 1][j], R[i + 1][j + 1], R[i][j + 1]]; bm.faces.new(f if h == 0 else f[::-1])
    bm.normal_update()
    for f in bm.faces:
        f.smooth = True
        for lp in f.loops: a, b_, h = info[lp.vert]; lp[uv].uv = (a, b_); lp[door].uv = ((lp.vert.co.x + 2.4) / 4.8, lp.vert.co.z / 1.6) if abs(f.normal.y) > .85 and lp.vert.co.z < .95 else (-1, -1); lp[side].uv = ((lp.vert.co.x + 2.4) / 4.8, lp.vert.co.z / 1.6 if abs(f.normal.z) < .8 else .16 + abs(lp.vert.co.y) * .62)
    bmesh.ops.remove_doubles(bm, verts=[v for v in bm.verts if abs(v.co.y) < 1e-4], dist=1e-4)
    for k in (0, -1):
        loop = [q for q in ring[0][k] if q.is_valid] + [q for q in reversed(ring[1][k]) if q.is_valid and abs(q.co.y) > 1e-4]; f = bm.faces.new(loop)
        for lp in f.loops: a, b_, h = info.get(lp.vert, (0, .5, 0)); lp[uv].uv = (a, b_); lp[side].uv = (0, 0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); me = bpy.data.meshes.new("cuerpo"); bm.to_mesh(me); bm.free()
    # Nácar en los costados: las corrientes estiradas a lo largo del carro, más el símbolo en la puerta.
    fl = flow(6000, seed=8, steps=26); sx, sy = (lambda q: (math.atan2(q[0], q[1]) / 2 / math.pi + .5) * 2400), (lambda q: 860 - math.hypot(*q) * 620)
    body = f'<g fill="none">{shards(fl, sx, sy, 2.5, 3)}</g>'; m, b, t = lacquer("carroceria", art("forro", 2400, 800, body, px=4800), uv="lado", base=(.0035, .0035, .02, 1)); n, l = m.node_tree.nodes, m.node_tree.links
    # Segundo mapa (largo, contorno): vidrios, luces y juntas.
    X = lambda x: (x + 2.4) / 4.8 * 2400; Y = lambda s: 1200 - s / 12 * 1200; poly = lambda q, c: f'<path d="M{"L".join(f"{X(a):.1f} {Y(s_):.1f}" for a, s_ in q)}Z" fill="{c}"/>'; seam = lambda q: f'<path d="M{"L".join(f"{X(a):.1f} {Y(s_):.1f}" for a, s_ in q)}" fill="none" stroke="#f00" stroke-width="5"/>'
    glass = poly([(-.86, 7.35), (-.62, 8), (-.28, 9), (.06, 9.35), (.44, 9.4), (.44, 7.3)], "#f00") + poly([(.52, 7.3), (.52, 9.4), (.95, 9.3), (1.32, 8.5), (1.62, 7.35)], "#f00") + poly([(-.98, 12.3), (-.98, 7.7), (-.7, 8.7), (-.36, 9.7), (-.22, 10), (-.12, 12.3)], "#f00") + poly([(.0, 12.3), (.02, 10.2), (1.0, 10.1), (1.05, 12.3)], "#f00") + poly([(1.14, 12.3), (1.12, 10.1), (1.42, 9.2), (1.74, 7.9), (1.8, 12.3)], "#f00")
    lamps = poly([(-2.33, 5.5), (-2.33, 6.6), (-2.12, 6.5), (-1.82, 6.05), (-2.05, 5.8)], "#0f0") + poly([(-2.336, 6.2), (-2.336, 12.3), (-2.318, 12.3), (-2.318, 6.2)], "#0f0") + poly([(2.2, 6.6), (2.3, 6.6), (2.36, 5.9), (2.24, 5.7), (1.9, 6.05)], "#00f"); lines = seam([(-.8, 7.2), (-.86, 5), (-.8, 3)]) + seam([(.48, 7.2), (.5, 5), (.46, 3)]) + seam([(1.5, 7), (1.2, 5), (1.0, 3)]) + seam([(-.8, 3), (1.0, 3)]) + seam([(-1.02, 7.6), (-1.75, 7.6), (-2.1, 7.2)])
    mp = n.new("ShaderNodeTexImage"); mp.image = art("piezas", 2400, 1200, '<rect width="2400" height="1200" fill="#000"/>' + lines + glass + lamps, px=4800); mp.image.colorspace_settings.name = "Non-Color"; q = n.new("ShaderNodeUVMap"); q.uv_map = "UVMap"; l.new(q.outputs[0], mp.inputs[0]); s_ = n.new("ShaderNodeSeparateColor"); l.new(mp.outputs[0], s_.inputs[0])
    gl = n.new("ShaderNodeBsdfPrincipled"); gl.inputs["Base Color"].default_value = (.002, .002, .004, 1); gl.inputs["Roughness"].default_value = .03; gl.inputs["Coat Weight"].default_value = 1; hd = n.new("ShaderNodeEmission"); hd.inputs[0].default_value = (.85, .93, 1, 1); hd.inputs[1].default_value = 7; tl = n.new("ShaderNodeEmission"); tl.inputs[0].default_value = (1, .03, .06, 1); tl.inputs[1].default_value = 5; out = n["Material Output"]; prev = b.outputs[0]
    for sock, sh in ((s_.outputs[0], gl), (s_.outputs[1], hd), (s_.outputs[2], tl)): z = n.new("ShaderNodeMixShader"); l.new(sock, z.inputs[0]); l.new(prev, z.inputs[1]); l.new(sh.outputs[0], z.inputs[2]); prev = z.outputs[0]
    sg = n.new("ShaderNodeTexImage"); sg.image = art("puerta", 2400, 800, logo(1010, 520, 62, "#fff") + line(948, 606, 428, 9), px=4800); sg.extension = "CLIP"; q = n.new("ShaderNodeUVMap"); q.uv_map = "puerta"; l.new(q.outputs[0], sg.inputs[0]); wh = n.new("ShaderNodeBsdfPrincipled"); wh.inputs["Roughness"].default_value = .3; wh.inputs["Emission Strength"].default_value = .5; l.new(sg.outputs[0], wh.inputs["Base Color"]); l.new(sg.outputs[0], wh.inputs["Emission Color"]); z = n.new("ShaderNodeMixShader"); l.new(sg.outputs[1], z.inputs[0]); l.new(prev, z.inputs[1]); l.new(wh.outputs[0], z.inputs[2]); prev = z.outputs[0]
    l.new(prev, out.inputs[0]); o = link(me, "cuerpo", m); dark = material("arco", "#020204", .9); rubber = material("llanta", "#0b0b0d", .75); alloy = material("rin", "#3a3d4a", .28, metal=1); shine = material("tapa", "naranja", .3, coat=.6, image=art("tapa", 100, 100, mark(50, 50, 30, "#fff")))
    for x in (-1.42, 1.46):
        bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=.385, depth=2.4, location=(x, 0, .345), rotation=(math.pi / 2, 0, 0)); c = bpy.context.object; c.data.materials.append(dark); k = o.modifiers.new("arco", "BOOLEAN"); k.object = c; k.operation = "DIFFERENCE"; k.solver = "EXACT"; k.material_mode = "TRANSFER"; c.hide_render = True; c.hide_viewport = True; c.display_type = "WIRE"
        for y in (-.83, .83):
            for nm, pr, mt in (("goma", [(.24, -.1), (.31, -.112), (.337, -.09), (.345, -.05), (.345, .05), (.337, .09), (.31, .112), (.24, .1)], rubber), ("aro", [(.262, -.1), (.262, -.09), (.252, -.09), (.245, -.03), (.06, -.055), (0, -.055)], alloy)):
                w = lathe(nm, pr, mt, n=120, at=(x, y, .345), wobble=(lambda a, z, r, j: r) if nm == "goma" else None); w.rotation_euler = (math.pi / 2 if y < 0 else -math.pi / 2, 0, 0); w.scale = (1, 1, -1) if False else (1, 1, 1)
            for a in range(10):
                A = a * math.pi / 5; r = box("radio", .034, .2, .02, alloy, bevel=.006); r.location = (x + .155 * math.sin(A), y + (-.075 if y < 0 else .075), .345 + .155 * math.cos(A)); r.rotation_euler = (math.pi / 2, A, 0)
            cap = lathe("tapa", [(0, .012), (.058, .012), (.064, 0)], shine, n=64, at=(x, y + (-.088 if y < 0 else .088), .345)); cap.rotation_euler = (math.pi / 2 if y < 0 else -math.pi / 2, 0, 0)
    shoot("carro")


def terrazzo(name, base, chips, scale=16, rough=.42, clear=0.):
    """Plástico reciclado prensado: hojuelas de varios colores que se ven en la superficie."""
    m = material(name, base, rough, coat=.12); n, l = m.node_tree.nodes, m.node_tree.links; b = n["Principled BSDF"]; co = n.new("ShaderNodeTexCoord"); wz = n.new("ShaderNodeTexNoise"); wz.inputs["Scale"].default_value = scale * .6; l.new(co.outputs["Object"], wz.inputs["Vector"]); va = n.new("ShaderNodeVectorMath"); va.operation = "MULTIPLY_ADD"; va.inputs[1].default_value = (.06, .06, .06); l.new(wz.outputs[1], va.inputs[0]); l.new(co.outputs["Object"], va.inputs[2]); src = None
    for i, k in enumerate((1, 1.9)):
        v = n.new("ShaderNodeTexVoronoi"); v.inputs["Scale"].default_value = scale * k; v.inputs["Randomness"].default_value = 1; l.new(va.outputs[0], v.inputs["Vector"]); s_ = n.new("ShaderNodeSeparateColor"); l.new(v.outputs["Color"], s_.inputs[0]); r = n.new("ShaderNodeValToRGB"); r.color_ramp.interpolation = "CONSTANT"; e = r.color_ramp.elements; e[0].color = rgb(chips[0]); e[1].position = 1
        for j, c in enumerate(chips[1:], 1): e.new(j / len(chips)).color = rgb(c)
        l.new(s_.outputs[0], r.inputs[0]); g = n.new("ShaderNodeMath"); g.operation = "LESS_THAN"; g.inputs[1].default_value = (.36, .3)[i]; l.new(s_.outputs[1], g.inputs[0]); d = n.new("ShaderNodeMath"); d.operation = "LESS_THAN"; d.inputs[1].default_value = .5; l.new(v.outputs["Distance"], d.inputs[0]); a = n.new("ShaderNodeMath"); a.operation = "MULTIPLY"; l.new(g.outputs[0], a.inputs[0]); l.new(d.outputs[0], a.inputs[1]); x = n.new("ShaderNodeMix"); x.data_type = "RGBA"; x.inputs[6].default_value = rgb(base); l.new(a.outputs[0], x.inputs[0]); l.new(r.outputs[0], x.inputs[7])
        if src: l.new(src, x.inputs[6])
        src = x.outputs[2]
    l.new(src, b.inputs["Base Color"])
    if clear: b.inputs["Transmission Weight"].default_value = clear; b.inputs["Subsurface Weight"].default_value = .4
    return m


def slab(name, pts, holes, z, h, mat, bevel=.02):
    """Pieza plana con agujeros, como cortada de una lámina."""
    c = bpy.data.curves.new(name, "CURVE"); c.dimensions = "2D"; c.fill_mode = "BOTH"; c.extrude = h / 2 - bevel; c.bevel_depth = bevel; c.bevel_resolution = 4; c.offset = -bevel
    for ring in [pts, *holes]:
        q = c.splines.new("POLY"); q.points.add(len(ring) - 1); q.use_cyclic_u = True
        for a, b in zip(q.points, ring): a.co = (*b, 0, 1)
    o = bpy.data.objects.new(name, c); bpy.context.scene.collection.objects.link(o); c.materials.append(mat); o.location[2] = z + h / 2; return o


circle = lambda r, n=200, x=0, y=0: [(x + r * math.cos(2 * math.pi * i / n), y + r * math.sin(2 * math.pi * i / n)) for i in range(n)]
MIX = ("noche", "naranja", "turquesa", "rosa", "amarillo", "#ffffff")


def bandeja():
    """Bandeja: el océano baja en escalones hacia el continente."""
    from shapely.geometry import Polygon
    stage("hielo", (.6, -4.6, 4.9), (0, 0, .1), 66, sweep=False, key=(-3.6, 1.6, 4.2), size=1.6); land = Polygon([(x * .021, y * .021) for x, y in hole(6)]).buffer(0)
    for i, (r, g) in enumerate(((1.3, .02), (1.33, .1), (1.36, .19), (1.39, .29), (1.42, .4))): slab("piso", circle(r), [list(land.buffer(g).simplify(.004).exterior.coords)[:-1]], .1 + i * .062, .06, terrazzo(f"p{i}", "#eef4f6", MIX, 15), .012)
    slab("base", circle(1.36), [], 0, .1, nacarado("fondo_", "marea", .55), .02); shoot("bandeja")


def reloj():
    """Reloj sin husos: en el polo caben todas las horas."""
    stage("kril", (0, -7.4, 1.7), (0, 1.2, 1.62), 74, sweep=False, key=(-3.4, -2.2, 5), power=1.05); wall = bpy.data.meshes.new("pared"); wall.from_pydata([(-14, 1.3, -1), (14, 1.3, -1), (14, 1.3, 9), (-14, 1.3, 9)], [], [(0, 1, 2, 3)]); link(wall, "pared", material("cal", "kril", .95, weave=.2, scale=14, bump=2)); y = 1.3
    def hang(o, d, x=0., z=1.62): o.rotation_euler = (math.pi / 2, 0, 0); o.location = (x, y - d, z); return o
    hang(slab("mar", circle(1.08), [], 0, .03, nacarado("mar", "marea", .7)), .05); hang(slab("esfera", circle(1.12), [[(x * .0224, y_ * .0224) for x, y_ in hole(6)]], 0, .09, terrazzo("esfera", "noche", ("azul", "turquesa", "naranja", "#ffffff", "rosa"), 15)), .1)
    for i in range(24): a = i * math.pi / 12; big = i % 6 == 0; b = box("hora", .05 if big else .024, .16 if big else .085, .022, material(f"h{i}", "amarillo" if big else "blanco", .5), bevel=.006); b.rotation_euler = (math.pi / 2, 0, 0); b.rotation_euler = (math.pi / 2, a, 0); q = 1.0 if big else 1.03; b.location = (q * math.sin(a), y - .158, 1.62 + q * math.cos(a))
    for L, w, a, c, d in ((.52, .07, -.9, "naranja", .19), (.82, .045, .95, "blanco", .22)): b = box("aguja", w, L, .02, material("ag" + c, c, .4), bevel=.008); b.rotation_euler = (math.pi / 2, a, 0); b.location = (L * .42 * math.sin(a), y - d, 1.62 + L * .42 * math.cos(a))
    hang(lathe("eje", [(0, .05), (.055, .05), (.06, .04), (.06, 0)], material("eje", "naranja", .4)), .2); shoot("reloj")


def rock(z0, z1, r0, r1, n, seed, mat, name):
    import random
    q = random.Random(seed); pts = [(r0 * q.uniform(.86, 1.06) * math.cos(2 * math.pi * i / n), r0 * q.uniform(.7, .92) * math.sin(2 * math.pi * i / n), z0) for i in range(n)]
    for k in range(1, 4): t = k / 4; r = r0 + (r1 - r0) * t ** 1.25; pts += [(r * q.uniform(.7, 1.12) * math.cos(2 * math.pi * (i + q.random()) / n), r * q.uniform(.6, 1) * math.sin(2 * math.pi * (i + q.random()) / n), z0 + (z1 - z0) * (t + q.uniform(-.06, .06))) for i in range(n)]
    pts += [(q.uniform(-.12, .12) + .1, q.uniform(-.08, .08), z1), (-.16, .05, z1 - .1 * (z1 - z0))]; bm = bmesh.new(); [bm.verts.new(p) for p in pts]; h = bmesh.ops.convex_hull(bm, input=bm.verts); bmesh.ops.delete(bm, geom=[g for g in h["geom_interior"] if isinstance(g, bmesh.types.BMVert)], context="VERTS"); me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o = link(me, name, mat); b = o.modifiers.new("b", "BEVEL"); b.width = .014; b.segments = 3; return o


def tempano():
    """Lámpara: un témpano translúcido; lo que alumbra es lo que no se ve en el mar."""
    import random
    night((0, -6.4, 2.0), (0, 0, .98), 72, (((-3.4, -2.6, 4.4), .8, 3, 90, (.8, .88, 1)), ((3.4, .8, 3), .5, 3, 70, (1, .7, .5)))); rnd = random.Random(11)
    ice = terrazzo("hielo", "#eaf6fb", ("turquesa", "hielo", "azul", "#ffffff"), 9, .3); b = ice.node_tree.nodes["Principled BSDF"]; src = b.inputs["Base Color"].links[0].from_socket; ice.node_tree.links.new(src, b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value = .95
    rock(1.02, 1.95, .62, .14, 9, 4, terrazzo("punta", "#ffffff", ("hielo", "#ffffff", "aurora"), 12, .4), "punta"); low = rock(0, .98, .92, .3, 10, 21, ice, "fondo_hielo"); low.scale = (1, 1, -1); low.location[2] = 1.0; box("agua", 2.5, 1.7, .03, material("agua", "#0a2a6a", .12, coat=1), (0, 0, .985), bevel=.014)
    for x in (-1.15, 1.15):
        for y in (-.75, .75): lathe("pata", [(0, 0), (.022, 0), (.022, .99)], material("pata", "#c9ced6", .25, metal=1), n=32, at=(x, y, 0))
    shoot("tempano")


def pinguinos():
    """Pila de pingüinos: tres piezas torneadas que se apilan. Diseño propio."""
    stage("amarillo", (.2, -7, 2.0), (0, 0, 1.02), 70, power=1.0); chips = ("#ffffff", "turquesa", "naranja", "rosa", "azul")
    def bird(x, y, s, turn, dark, z=0., lean=0.):
        g = bpy.data.objects.new("g", None); bpy.context.scene.collection.objects.link(g); g.location = (x, y, z); g.scale = (s, s, s); g.rotation_euler = (0, lean, turn); mat = terrazzo("cuerpo" + dark + str(x), dark, chips, 13); belly = terrazzo("panza" + str(x), "#fbfaf4", ("hielo", "amarillo", "kril", "#ffffff"), 13); parts = [lathe("cuerpo", [(0, 0), (.3, 0), (.36, .03)] + [(.4 * math.sin(math.pi * (.5 + .5 * t)) ** .0 * (1 - .52 * t ** 2.2) * (.9 + .16 * math.sin(math.pi * min(1, t * 1.5))), .03 + .9 * t) for t in (i / 24 for i in range(1, 25))] + [(0, .93)], mat)]
        parts.append(lathe("cabeza", [(0, .945), (.17, .945), (.21, .97)] + [(.235 * math.cos(a), 1.08 + .235 * math.sin(a)) for a in (-.35 + i / 24 * (math.pi / 2 + .35) for i in range(25))], mat))
        bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=48, radius=1, location=(0, -.13, .42)); b = bpy.context.object; b.scale = (.27, .3, .37); b.data.materials.append(belly); [setattr(p, "use_smooth", True) for p in b.data.polygons]; parts.append(b)
        bpy.ops.mesh.primitive_cone_add(vertices=64, radius1=.055, radius2=.008, depth=.17, location=(0, -.3, 1.08), rotation=(math.pi / 2, 0, 0)); b = bpy.context.object; b.data.materials.append(material("pico" + str(x), "naranja", .4)); [setattr(p, "use_smooth", True) for p in b.data.polygons]; parts.append(b)
        for q in (-1, 1):
            bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=.024, location=(q * .1, -.2, 1.13)); b = bpy.context.object; b.data.materials.append(material("ojo" + str(q) + str(x), "#ffffff" if dark != "#ffffff" else "noche", .2)); parts.append(b)
            bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=1, location=(q * .39, .0, .5), rotation=(0, q * -.28, 0)); b = bpy.context.object; b.scale = (.045, .13, .29); b.data.materials.append(mat); [setattr(p, "use_smooth", True) for p in b.data.polygons]; parts.append(b)
        for p in parts: p.parent = g
    bird(-.74, .1, 1.05, .25, "noche"); bird(.62, -.12, .86, -.3, "#1d6b6b"); bird(.55, .0, .56, -.05, "violeta", 1.135, 0); shoot("pinguinos")


def rov():
    """Core 11 de juguete, desde el mismo modelo del visor. Si bpy no trae meshopt: npx @gltf-transform/cli copy core11.glb x.glb y se pasa x.glb al final."""
    stage("turquesa", (-3.4, -5.6, 3.1), (0, 0, .62), 78, power=1.05); old = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=str(Path(sys.argv[-1] if sys.argv[-1].endswith(".glb") else ROOT / "public/models/core11.glb"))); new = [o for o in bpy.data.objects if o not in old]; meshes = [o for o in new if o.type == "MESH"]; bpy.context.view_layer.update()
    box_ = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]; lo, hi = Vector(map(min, zip(*box_))), Vector(map(max, zip(*box_))); k = 2.5 / max(hi - lo); root = bpy.data.objects.new("r", None); bpy.context.scene.collection.objects.link(root)
    for o in new:
        if o.parent is None: o.parent = root
    root.scale = (k, k, k); mid = (lo + hi) / 2 * k; root.location = (-mid.x, -mid.y, -lo.z * k); shoot("rov")


def rings(cx, cy, k, tones, n=15, gap=6.2):
    """El borde del continente repetido hacia afuera, como curvas de nivel."""
    from shapely.geometry import Polygon
    land = Polygon([(cx + x * k, cy - y * k) for x, y in hole(8)]).buffer(0); o = ""
    for i in range(n, -1, -1): q = land.buffer(i * gap * k).simplify(.05 * k); o += f'<path d="M{"L".join(f"{a:.2f} {b:.2f}" for a, b in q.exterior.coords)}Z" fill="{C.get(tones[i % len(tones)], tones[i % len(tones)])}"/>'
    return o


def board(name, L, W, face, edge, at, kick=.1, tip=.2, waist=0., lean=0., turn=0., camber=0.):
    """Tabla de pie, con la cara de abajo hacia la cámara."""
    n, m = 160, 24; v, f, uv = [], [], []
    for i in range(n + 1):
        y = (i / n - .5) * L; e = max(0, (abs(y) - (L / 2 - tip)) / tip); w = W / 2 * (1 - waist * math.cos(math.pi * y / L) ** 2) * math.sqrt(max(1e-5, 1 - e ** 2.3)); k = kick * max(0, (abs(y) - L * .34) / (L * .16)) ** 1.6 - camber * math.cos(math.pi * y / L)
        for j in range(m + 1): x = (j / m * 2 - 1) * w; v.append((x, k - .02 * (1 - (x / (W / 2)) ** 2) * (1 if kick else 0), y)); uv.append((x / W + .5, y / L + .5))
    for i in range(n):
        for j in range(m): a = i * (m + 1) + j; f.append((a, a + 1, a + m + 2, a + m + 1))
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); u = me.uv_layers.new(name="UVMap")
    for p in me.polygons:
        p.use_smooth = True
        for li in p.loop_indices: u.data[li].uv = uv[me.loops[li].vertex_index]
    o = link(me, name, face, edge); s = o.modifiers.new("s", "SOLIDIFY"); s.thickness = .022; s.offset = -1; s.material_offset_rim = 1; s.use_even_offset = True; o.location = at; o.rotation_euler = (lean, 0, turn); return o


def tablas():
    """Tres patinetas. La del centro lleva las corrientes en nácar."""
    stage("aurora", (-.5, -6.2, 1.5), (0, 1, 1.02), 92, sweep=False, key=(-3.6, -3.2, 4.6), power=1.15); wall = bpy.data.meshes.new("pared"); wall.from_pydata([(-14, 1.3, 0), (14, 1.3, 0), (14, 1.3, 9), (-14, 1.3, 9)], [], [(0, 1, 2, 3)]); link(wall, "pared", material("cal", "aurora", .95, weave=.25, scale=14, bump=2)); ply = material("arce", "#d9a566", .55); steel = material("truck", "#c4c9d2", .25, metal=1)
    one = f'<rect width="100" height="390" fill="{C["naranja"]}"/>{mark(50, 300, 86, C["noche"])}<g transform="translate(34 200) rotate(-90)">{words("NADIE ES DUEÑO", 0, 0, 22, "#fff")}</g>'.replace('translate(34 200)', 'translate(58 208)')
    lac, _, _ = lacquer("nacar", art("tn", 100, 390, f'<g fill="none">{shards(flow(5200, seed=4, steps=30), lambda q: (math.hypot(*q) - .42) * 172, lambda q: (math.atan2(q[0], q[1]) / 2 / math.pi + .5) * 390, .55, 2)}</g>')); three = f'<rect width="100" height="390" fill="{C["noche"]}"/>' + rings(50, 178, .8, ("noche", "rosa", "amarillo", "turquesa", "kril"), 26, 5.6)
    for i, (x, fc) in enumerate(((-.78, material("t1", "naranja", .3, coat=.5, image=art("t1", 100, 390, one))), (0, lac), (.78, material("t3", "noche", .3, coat=.5, image=art("t3", 100, 390, three))))):
        lean = -.1; b = board(f"tabla{i}", 1.95, .5, fc, ply, (x, 1.1, 1.0), lean=lean, turn=.0)
        for q in (-.55, .55):
            t = box("base", .1, .16, .05, steel, bevel=.01); t.parent = b; t.rotation_euler = (math.pi / 2, 0, 0); t.location = (0, -.045, q); a = tube("eje", [(-.24, 0, 0), (0, 0, 0), (.24, 0, 0)], .017, steel); a.parent = b; a.location = (0, -.12, q); h = tube("cuello", [(0, -.05, 0), (0, -.09, 0), (0, -.12, 0)], .035, steel); h.parent = b; h.location = (0, 0, q)
            for g in (-1, 1): w = lathe("rueda", [(0, -.045), (.05, -.045), (.078, -.03), (.082, 0), (.078, .03), (.05, .045), (0, .045)], material(f"r{i}{q}{g}", ("hueso", "naranja", "amarillo")[i], .45), n=64); w.parent = b; w.location = (g * .215, -.12, q); w.rotation_euler = (0, math.pi / 2, 0)
    shoot("tablas")


def snowboard():
    s = stage("#ffffff", (-1.0, -5.8, 1.35), (0, 0, 1.12), 88, key=(-3.8, -2.0, 3.2), power=1.1); bpy.data.objects["fondo"].hide_render = True; s.world.node_tree.nodes["Background"].inputs[0].default_value = (.28, .55, .95, 1); s.world.node_tree.nodes["Background"].inputs[1].default_value = .62
    n = 220; v = [((i / n - .5) * 14, (j / n - .5) * 14 + 2, 0) for i in range(n + 1) for j in range(n + 1)]; hgt = lambda x, y: .22 * noise.fractal(Vector((x * .45, y * .45, 3)), 1, 2, 5) + .05 * noise.noise(Vector((x * 3, y * 3, 1))) + .26 * math.exp(-((x) ** 2 * 5 + (y + .05) ** 2 * 7)) + max(0, y - 1.5) * .12 - .06; v = [(x, y, hgt(x, y)) for x, y, _ in v]; me = bpy.data.meshes.new("nieve"); me.from_pydata(v, [], [(i * (n + 1) + j, (i + 1) * (n + 1) + j, (i + 1) * (n + 1) + j + 1, i * (n + 1) + j + 1) for i in range(n) for j in range(n)]); [setattr(p, "use_smooth", True) for p in me.polygons]
    m = material("nieve", "#f4f9ff", .55, weave=.35, scale=30, bump=2); b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Subsurface Weight"].default_value = .3; b.inputs["Subsurface Radius"].default_value = (.1, .16, .3); link(me, "nieve", m)
    art_ = f'<rect width="100" height="560" fill="{C["kril"]}"/>' + rings(50, 200, 1.05, ("noche", "kril", "hueso", "turquesa", "naranja"), 30, 6.4) + f'<g transform="translate(64 452) rotate(-90)">{words("AL SUR", 0, 0, 40, C["hueso"])}</g>'
    board("tabla", 2.35, .44, material("base", "kril", .18, coat=.8, image=art("snow", 100, 560, art_)), material("canto", "#20222c", .3, metal=.6), (0, 0, 1.14), kick=.07, tip=.24, waist=.16, lean=-.12, turn=.22, camber=.0); shoot("snowboard")


def manga():
    """Camiseta de manga larga: curvas de nivel en la espalda y letra por los brazos."""
    stage("verde", (0, -1.4, 8.0), (0, -.12, 0), 62, sweep=False, key=(-4.4, 2.4, 2.9), power=1.15, size=1.5); from shapely.geometry import Polygon
    half = [(0, -1.5), (1.0, -1.5), (.98, -.4), (1.0, .36), (1.82, -1.12), (2.2, -.92), (1.42, 1.02), (.96, 1.36), (.42, 1.48), (0, 1.48)]; o = half + [(-x, y) for x, y in reversed(half[1:-1])]; ell = lambda ry, y: Polygon([(.42 * math.cos(a), y + ry * math.sin(a)) for a in (i / 60 * 2 * math.pi for i in range(60))])
    W = 4.6; k = 100 / W; X, Y = (lambda x: 50 + x * k), (lambda y: 50 - y * k); arm = lambda sx, t: f'<g transform="translate({X(sx * 1.36):.1f} {Y(.72):.1f}) rotate({64 if sx > 0 else -64})">{words(t, 1 if sx > 0 else -35, 1.7, 4.5, C["amarillo"])}</g>'
    body = rings(50, Y(.18), .165, ("hueso", "naranja", "noche", "rosa", "turquesa"), 9, 6.6) + words("al sur de todo", 34.4, Y(-.98), 5.3, C["hueso"]) + arm(1, "SIN VECINOS") + arm(-1, "29 PAÍSES VOTAN")
    cloth("manga", o, (ell(.2, 1.52), ell(.2, 1.52)), .042, material("algodon", "#0c0c18", .95, weave=.5, scale=240, image=art("manga", 100, 100, body, px=3600)), (-W / 2, -W / 2, W, W), puff=3.0, folds=.02, seed=2, lift=.05, open_edges=((-.5, .9, .5, 1.6), (-1.02, -1.6, 1.02, -1.47))); shoot("manga")


def reloj90():
    """Reloj de pulsera gordito, como los de los noventa: bisel con forma de témpano y correa de hojuelas."""
    stage("verde", (-1.5, -4.9, 4.6), (0, .02, .3), 72, key=(-3.6, .4, 4.4), size=1.4, sweep=False, power=1.05)
    from shapely.geometry import Polygon
    land = Polygon([(x * .0215, y * .0215) for x, y in hole(8)]).buffer(0); blob = lambda g: list(land.buffer(g).simplify(.003).exterior.coords)[:-1]; up = lambda o, z: (setattr(o, "location", (o.location[0], o.location[1], o.location[2] + z)), o)[1]
    strap = terrazzo("correa", "rosa", ("naranja", "amarillo", "#ffffff", "turquesa", "violeta"), 9, .38); n, w = 90, 24
    for sg in (1, -1):
        v, f = [], []
        for i in range(n + 1):
            t = i / n; y = sg * (.5 + 2.25 * t); wide = .46 - .12 * t; end = max(0, (t - .93) / .07); wide *= math.sqrt(max(.02, 1 - end ** 2.4)); z = .3 * math.exp(-((t - .02) * 4.2) ** 2) + .03
            for j in range(w + 1): q = j / w * 2 - 1; v.append((q * wide, y, z + .02 * (1 - q * q)))
        f = [(a, a + 1, a + w + 2, a + w + 1) for i in range(n) for j in range(w) for a in [i * (w + 1) + j]]; me = bpy.data.meshes.new("correa"); me.from_pydata(v, [], f); [setattr(p, "use_smooth", True) for p in me.polygons]; o = link(me, "correa", strap); q = o.modifiers.new("s", "SOLIDIFY"); q.thickness = .1; q.offset = 1; b = o.modifiers.new("b", "BEVEL"); b.width = .03; b.segments = 4
        if sg == -1:
            for k in range(7): c = lathe("hueco", [(0, .002), (.05, .002), (.056, -.004)], material("hueco", "verde", .9), n=40, at=(0, -1.35 - k * .16, .155)); c.scale = (.8, 1.2, 1)
        else: tube("hebilla", [(-.43, 2.5, .12), (-.43, 2.95, .12), (.43, 2.95, .12), (.43, 2.5, .12)], .055, material("hebilla", "amarillo", .3, coat=.5))
    slab("caja", blob(.3), [], .16, .26, material("caja", "naranja", .28, coat=.6), .07); slab("bisel", blob(.23), [circle(.62)], .4, .13, terrazzo("bisel", "turquesa", ("amarillo", "#ffffff", "noche", "rosa"), 9, .3), .045)
    tones = ("noche", "rosa", "amarillo", "turquesa", "kril"); face = material("caratula", "noche", .3, coat=.8, image=art("caratula", 100, 100, f'<circle cx="50" cy="50" r="50" fill="{C["noche"]}"/>' + rings(50, 50, .34, ("hueso", "naranja", "rosa", "amarillo", "violeta", "azul"), 6, 7.4) + "".join(words(str(h), 50 + 41 * math.sin(h * math.pi / 6) - (2.8 if h < 10 else 5.4), 50 - 41 * math.cos(h * math.pi / 6) + 3.4, 10, "#fff") for h in (12, 3, 6, 9))))
    d = lathe("caratula", [(0, .45), (.62, .45)], face); u = d.data.uv_layers.new(name="UVMap")
    for p in d.data.polygons:
        for li in p.loop_indices: q = d.data.vertices[d.data.loops[li].vertex_index].co; u.data[li].uv = (q.x / 1.24 + .5, q.y / 1.24 + .5)
    for L, wd, a, c, z in ((.3, .06, -1.0, "#ffffff", .475), (.44, .042, .95, "amarillo", .492)): b = box("aguja", wd, L, .014, material("a" + c, c, .35), bevel=.006); b.rotation_euler[2] = -a; b.location = (L * .4 * math.sin(a), L * .4 * math.cos(a), z)
    lathe("eje", [(0, .53), (.035, .53), (.04, .52), (.04, .46)], material("eje", "rojo", .35))
    for a, c in ((.35, "amarillo"), (-.35, "rosa")): k = lathe("boton", [(0, .13), (.07, .13), (.09, .11), (.09, 0)], material("bot" + c, c, .3, coat=.5), n=48); k.rotation_euler = (0, math.pi / 2, 0); k.location = (.93, a * .8, .29)
    shoot("reloj90")



def tarjeta():
    """Fondo de la tarjeta NFC: las corrientes en nácar, vistas de frente."""
    s = night((0, 0, 9), (0, 0, 0), 50, (((-9, 5, 3.2), 5, .7, 380, (1, .97, .92)), ((9.5, -4, 3), .6, 4, 300, (.75, .85, 1)), ((0, -8.5, 3), 6, .4, 220, (1, .7, .6)))); bpy.data.objects["fondo"].hide_render = True; s.camera.data.type = "ORTHO"; s.camera.data.ortho_scale = 8.56; s.camera.rotation_euler = (0, 0, 0); s.render.resolution_x, s.render.resolution_y = 1712, 1080
    bpy.ops.mesh.primitive_plane_add(size=1); o = bpy.context.object; o.scale = (8.7, 5.5, 1); bpy.ops.object.transform_apply(scale=True); m, _, _ = lacquer("t", art("tarjeta", 870, 550, f'<g fill="none">{shards(flow(5200, seed=2, steps=30), lambda q: 640 + q[0] * 420, lambda q: 285 - q[1] * 420, 1.15, 4)}</g><path transform="translate(640 285) scale(2.05)" d="{MARK.split("Z")[1]}Z" fill="#000" opacity="0"/>', px=3480)); o.data.materials.append(m); shoot("tarjeta"); (OUT / "tarjeta.webp").replace(ROOT / "public/pasaporte/tarjeta.webp")


def correa():
    """Correa de hojuelas para un reloj inteligente. El reloj es genérico: no copia ninguna marca."""
    stage("verde", (-1.7, -4.7, 4.7), (0, 0, .3), 66, key=(-3.6, .4, 4.4), size=1.4, sweep=False, power=1.0); strap = terrazzo("correa", "rosa", ("naranja", "amarillo", "#ffffff", "turquesa", "violeta"), 9, .38); n, w = 90, 24
    for sg in (1, -1):
        v = []
        for i in range(n + 1):
            t = i / n; y = sg * (.6 + 2.2 * t); wide = (.5 - .1 * min(1, t * 2)) * math.sqrt(max(.02, 1 - max(0, (t - .93) / .07) ** 2.4)); z = .26 * math.exp(-((t - .02) * 4) ** 2) + .03
            for j in range(w + 1): q = j / w * 2 - 1; v.append((q * wide, y, z + .02 * (1 - q * q)))
        f = [(a, a + 1, a + w + 2, a + w + 1) for i in range(n) for j in range(w) for a in [i * (w + 1) + j]]; me = bpy.data.meshes.new("c"); me.from_pydata(v, [], f); [setattr(p, "use_smooth", True) for p in me.polygons]; o = link(me, "correa", strap); q = o.modifiers.new("s", "SOLIDIFY"); q.thickness = .1; q.offset = 1; b = o.modifiers.new("b", "BEVEL"); b.width = .03; b.segments = 4
        if sg == -1:
            for k in range(7): c = lathe("hueco", [(0, .002), (.05, .002), (.056, -.004)], material("hueco", "verde", .9), n=40, at=(0, -1.45 - k * .16, .155)); c.scale = (.8, 1.2, 1)
        else: lathe("boton", [(0, .1), (.09, .1), (.11, .08), (.11, 0)], material("boton", "amarillo", .3, coat=.6), at=(0, 2.4, .1))
    def soft(hx, hy, r, n=20): return [(sx * (hx - r) + r * math.cos(a + o), sy * (hy - r) + r * math.sin(a + o)) for sx, sy, o in ((1, 1, 0), (-1, 1, math.pi / 2), (-1, -1, math.pi), (1, -1, 1.5 * math.pi)) for a in (i / n * math.pi / 2 for i in range(n + 1))]
    slab("caja", soft(.66, .78, .3), [], .15, .3, material("caja", "naranja", .25, coat=.7), .08); glass = material("vidrio", "#020208", .08, coat=1); slab("vidrio", soft(.57, .69, .24), [], .4, .075, glass, .03)
    body = f'<rect width="100" height="122" rx="21" fill="#020208"/>' + rings(50, 44, .36, ("#020208", "turquesa", "aurora", "rosa", "kril", "amarillo"), 5, 7.4) + words("-4°", 32, 112, 24, "#fff")
    p = slab("pantalla", soft(.53, .65, .21), [], .474, .004, material("pantalla", "#020208", .15, coat=1), .001); me = p.to_mesh(); bpy.data.objects.remove(p); bpy.ops.mesh.primitive_plane_add(size=1); o = bpy.context.object; o.scale = (1.0, 1.22, 1); bpy.ops.object.transform_apply(scale=True); o.location = (0, 0, .478); m = material("pantalla", "#020208", .12, coat=1, image=art("pantalla", 100, 122, body)); b = m.node_tree.nodes["Principled BSDF"]; src = b.inputs["Base Color"].links[0].from_socket; m.node_tree.links.new(src, b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value = .8; o.data.materials.append(m)
    k = lathe("corona", [(0, .1), (.1, .1), (.125, .08), (.125, 0)], material("corona", "amarillo", .3, coat=.5), n=64, wobble=lambda a, z, r_, j: r_ + (.006 * math.cos(a * 20) if r_ > .11 else 0)); k.rotation_euler = (0, math.pi / 2, 0); k.location = (.64, .3, .31); shoot("correa")


def radio():
    """Radio despertador de fantasía, muy de los noventa: un témpano que se enciende con el sol de tu base."""
    stage("violeta", (-1.5, -7.0, 2.5), (0, 0, 1.12), 66, power=.95); floe = [(math.cos(a) * 1.55 * (1 + .05 * math.sin(3 * a + 1)), .74 + math.sin(a) * .74 * (1 + .06 * math.sin(2 * a + 2))) for a in (i / 160 * 2 * math.pi for i in range(160))]
    def up(o, d, x=0., z=0.): o.rotation_euler = (math.pi / 2, 0, 0); o.location = (x, d, z); return o
    up(slab("cuerpo", floe, [], 0, 1.0, terrazzo("cuerpo", "turquesa", ("amarillo", "#ffffff", "noche", "rosa", "kril"), 8, .32), .16), .5); up(slab("cara", [(x * .9, (z - .74) * .84 + .74) for x, z in floe], [], 0, .1, material("cara", "noche", .35, coat=.4), .04), -.5)
    sp = up(lathe("parlante", [(0, .06), (.44, .06), (.5, .03), (.5, 0)], material("parlante", "naranja", .4, coat=.3)), -.55, -.82, .74); hole_ = material("hueco", "#1a0a04", .9)
    for i in range(1, 6):
        for j in range(i * 6): a = 2 * math.pi * j / (i * 6); r_ = i * .083; up(lathe("h", [(0, .003), (.02, .003), (.022, 0)], hole_, n=16), -.612, -.82 + r_ * math.cos(a), .74 + r_ * math.sin(a))
    scr = box("pantalla", 1.12, .5, .06, material("marco", "rosa", .3, coat=.5), bevel=.05); scr.rotation_euler = (math.pi / 2, 0, 0); scr.location = (.42, -.6, .92); seg = {"0": "abcdef", "3": "abcdg", "6": "acdefg", "2": "abdeg"}; pos = dict(a=(0, 1, 0), g=(0, 0, 0), d=(0, -1, 0), b=(1, .5, 1), c=(1, -.5, 1), e=(-1, -.5, 1), f=(-1, .5, 1)); dig = ""
    for i, ch in enumerate("0326"):
        cx = 22 + i * 19 + (6 if i > 1 else 0)
        for q in seg[ch]: x, y, v = pos[q]; dig += f'<rect x="{cx + x * 5.4 - (1.2 if v else 4.4):.1f}" y="{22 - y * 11 - (4.6 if v else 1.2):.1f}" width="{2.4 if v else 8.8}" height="{9.2 if v else 2.4}" rx="1.2" fill="{C["amarillo"]}"/>'
    dig += "".join(f'<circle cx="53.6" cy="{y}" r="1.7" fill="{C["amarillo"]}"/>' for y in (17, 27)); m = material("led", "#0a0410", .1, coat=1, image=art("led", 108, 44, f'<rect width="108" height="44" fill="#0a0410"/>{dig}')); b = m.node_tree.nodes["Principled BSDF"]; m.node_tree.links.new(b.inputs["Base Color"].links[0].from_socket, b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value = 1.6; bpy.ops.mesh.primitive_plane_add(size=1); o = bpy.context.object; o.scale = (.98, .4, 1); bpy.ops.object.transform_apply(scale=True); o.rotation_euler = (math.pi / 2, 0, 0); o.location = (.42, -.632, .92); o.data.materials.append(m)
    for x, c, rot in ((.14, "amarillo", .6), (.62, "kril", -.5)): k = up(lathe("perilla", [(0, .13), (.12, .13), (.15, .1), (.16, 0)], material("per" + c, c, .35, coat=.4), n=160, wobble=lambda a, z, r_, j: r_ * (1 + .06 * math.cos(a * 7))), -.55, x, .4); t = box("marca", .025, .1, .02, material("raya", "noche", .5), bevel=.004); t.rotation_euler = (math.pi / 2, rot, 0); t.location = (x + .05 * math.sin(rot), -.69, .4 + .05 * math.cos(rot))
    ice = terrazzo("hielo", "#dff6ff", ("turquesa", "aurora", "#ffffff", "rosa"), 7, .2); b = ice.node_tree.nodes["Principled BSDF"]; ice.node_tree.links.new(b.inputs["Base Color"].links[0].from_socket, b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value = .5; g = rock(0, .95, .62, .12, 9, 12, ice, "luz"); g.location = (-.35, .05, 1.42); b2 = lathe("tapa", [(0, .16), (.2, .15), (.27, .1), (.29, 0)], material("snooze", "rojo", .25, coat=.7), at=(.78, 0, 1.36))
    for x in (-.8, .8): lathe("pata", [(0, 0), (.16, 0), (.18, .03), (.16, .09), (0, .09)], material("pata", "noche", .8), at=(x, 0, 0), n=64)
    shoot("radio")


def paraguas():
    """Paraguas con agujero: el de la capa de ozono."""
    stage("azul", (-3.4, -6.0, 2.6), (0, .1, 1.35), 74, power=1.05); g, N = 8, 384; v, f, uv = [], [], []; M = 60
    for i in range(N + 1):
        a = 2 * math.pi * i / N; rib = abs(math.sin(a * g / 2)); 
        for j in range(M + 1): t = j / M; edge = 1 - .09 * rib * t ** 3; rr = 1.5 * math.sin(t * 1.25) / math.sin(1.25) * edge; z = .95 * (math.cos(t * 1.25) - math.cos(1.25)) / (1 - math.cos(1.25)) + .05 * rib * math.sin(math.pi * t) * -1 + .05 * rib * t ** 3; v.append((rr * math.cos(a), rr * math.sin(a), z)); uv.append((.5 + t * .5 * math.cos(a), .5 + t * .5 * math.sin(a)))
    for i in range(N):
        for j in range(M): a = i * (M + 1) + j; f.append((a, a + 1, a + M + 2, a + M + 1))
    me = bpy.data.meshes.new("tela"); me.from_pydata(v, [], f); u = me.uv_layers.new(name="UVMap")
    for p in me.polygons:
        p.use_smooth = True
        for li in p.loop_indices: u.data[li].uv = uv[me.loops[li].vertex_index]
    d = MARK.split("Z")[1] + "Z"; m = material("tela", "naranja", .6, sheen=.2, image=art("tela", 100, 100, rings(50, 50, .62, ("#7a1fa0", "violeta", "rojo", "naranja", "amarillo", "verde", "turquesa", "azul"), 8, 6.8))); n, l = m.node_tree.nodes, m.node_tree.links; t = n.new("ShaderNodeTexImage"); t.image = art("hueco", 100, 100, f'<path transform="translate(50 50) scale(.62)" d="{d}" fill="#fff"/>'); q = n.new("ShaderNodeUVMap"); q.uv_map = "UVMap"; l.new(q.outputs[0], t.inputs[0]); iv = n.new("ShaderNodeMath"); iv.operation = "SUBTRACT"; iv.inputs[0].default_value = 1; l.new(t.outputs[1], iv.inputs[1]); l.new(iv.outputs[0], n["Principled BSDF"].inputs["Alpha"])
    o = link(me, "tela", m); root = bpy.data.objects.new("r", None); bpy.context.scene.collection.objects.link(root); parts = [o]; steel = material("acero", "#c9ced6", .25, metal=1)
    parts.append(tube("vara", [(0, 0, -1.25), (0, 0, -.2), (0, 0, 1.12)], .022, steel)); parts.append(tube("mango", [(0, 0, -1.2), (0, 0, -1.55), (.09, 0, -1.78), (.26, 0, -1.78), (.33, 0, -1.62)], .05, terrazzo("mango", "noche", ("naranja", "#ffffff", "turquesa", "rosa"), 16))); parts.append(lathe("punta", [(0, 1.16), (.02, 1.14), (.035, 1.0), (.035, .93)], steel, n=32))
    for k in range(g): a = 2 * math.pi * k / g; parts.append(tube("varilla", [(1.5 * math.sin(t * 1.25) / math.sin(1.25) * math.cos(a), 1.5 * math.sin(t * 1.25) / math.sin(1.25) * math.sin(a), .95 * (math.cos(t * 1.25) - math.cos(1.25)) / (1 - math.cos(1.25)) - .02) for t in (.05, .35, .7, 1.0)], .009, steel))
    for p in parts: p.parent = root
    root.rotation_euler = (1.02, .34, .3); root.location = (.1, .35, 1.32); shoot("paraguas")


def vela():
    """Vela témpano: se derrite. Ese es el chiste, y también el problema."""
    s = night((.3, -6.2, 2.3), (0, 0, .82), 74, (((-3.4, -2.6, 4.4), .8, 3, 120, (.75, .85, 1)), ((3.4, .8, 3), .5, 3, 60, (1, .6, .4)))); wax = material("cera", "#eaf7fb", .38, coat=.15); b = wax.node_tree.nodes["Principled BSDF"]; b.inputs["Subsurface Weight"].default_value = .9; b.inputs["Subsurface Radius"].default_value = (.5, .32, .22); b.inputs["Subsurface Scale"].default_value = .35
    o = rock(.09, 1.34, .72, .3, 9, 33, wax, "vela"); b_ = o.modifiers["b"]; b_.width = .035; b_.segments = 5; lathe("plato", [(0, .03), (.95, .03), (1.05, .07), (1.12, .15), (1.15, .15), (1.1, .04), (1.0, 0), (0, 0)], terrazzo("plato", "naranja", ("noche", "#ffffff", "rosa", "amarillo", "turquesa"), 10)); lathe("charco", [(0, .085), (.7, .083), (.86, .06), (.9, .03)], wax, wobble=lambda a, z, r_, j: r_ * (1 + .07 * math.sin(a * 3 + 1) + .04 * math.sin(a * 7)))
    tube("mecha", [(.06, 0, 1.3), (.065, 0, 1.4), (.085, 0, 1.47)], .012, material("mecha", "#1a1210", .9)); fl = lathe("llama", [(.0, 0), (.03, .02), (.055, .08), (.058, .13), (.042, .21), (.018, .29), (0, .34)], material("llama", "#ffb84a", .5), n=48, at=(.085, 0, 1.45)); q = fl.data.materials[0].node_tree.nodes["Principled BSDF"]; q.inputs["Emission Color"].default_value = (1, .55, .16, 1); q.inputs["Emission Strength"].default_value = 9
    d = bpy.data.lights.new("fuego", "POINT"); d.energy = 26; d.color = (1, .6, .28); d.shadow_soft_size = .06; p = bpy.data.objects.new("fuego", d); s.collection.objects.link(p); p.location = (.085, -.04, 1.72); shoot("vela")



def laberinto(size=420, steps=5200, seed=3):
    """Dibujo de coral cerebro por reacción y difusión (Gray-Scott). Devuelve una máscara entre 0 y 1."""
    import numpy as np; r = np.random.default_rng(seed); h, w = int(size * .632), size; u, v = np.ones((h, w)), np.zeros((h, w))
    for _ in range(90): y, x = r.integers(0, h - 9), r.integers(0, w - 9); v[y:y + 9, x:x + 9] = .5; u[y:y + 9, x:x + 9] = .4
    lap = lambda z: np.roll(z, 1, 0) + np.roll(z, -1, 0) + np.roll(z, 1, 1) + np.roll(z, -1, 1) - 4 * z
    for _ in range(steps): q = u * v * v; u += .2 * lap(u) - q + .035 * (1 - u); v += .1 * lap(v) + q - (.035 + .0605) * v
    return np.clip((v - .14) * 9, 0, 1)


def tarjetas():
    """Tarjetas de muestra: coral, manglar y Antártida. Sin banco, red de pago ni números."""
    import numpy as np, random; from PIL import Image
    night((-2.6, -6.6, 3.3), (.03, .05, .78), 52, (((-4, -1.6, 4.6), 1, 4.4, 300, (1, .96, .92)), ((4.4, -2.2, 3), .5, 4.4, 230, (.75, .85, 1)), ((0, 3.2, 4), 6.5, .5, 260, (1, .72, .6)), ((-1, -7, 5), 5, .4, 150, (1, 1, 1))))
    def face(name, body, mask=None):
        i = art(name, 856, 540, body, px=2568)
        if mask is not None:
            a = np.asarray(Image.open(T / f"{name}.png")).copy(); m = np.asarray(Image.fromarray((mask * 255).astype("uint8")).resize((a.shape[1], a.shape[0]), Image.LANCZOS)); r = np.asarray(Image.fromarray(np.random.default_rng(1).integers(0, 255, (54, 86), dtype="uint8")).resize((a.shape[1], a.shape[0]), Image.NEAREST)); a[..., 0] = r; a[..., 1] = r; a[..., 2] = 120 + r // 2; a[..., 3] = m; Image.fromarray(a).save(T / f"{name}_n.png"); i = bpy.data.images.load(str(T / f"{name}_n.png"))
        return i
    rnd = random.Random(5); roots = ""
    def grow(x, y, a, w, d):
        nonlocal roots
        L = rnd.uniform(34, 74) * (.6 + w / 9); x2, y2 = x + L * math.sin(a), y + L * math.cos(a); g = int(255 * rnd.random()); roots += f'<path d="M{x:.1f} {y:.1f}Q{x + L * .5 * math.sin(a * .4):.1f} {y + L * .5:.1f} {x2:.1f} {y2:.1f}" stroke="rgb({g},{g},{150 + g // 3})" stroke-width="{w:.1f}" stroke-linecap="round" fill="none"/>'
        if d and y2 < 560:
            for s_ in ((-1, 1) if rnd.random() < .62 else (rnd.choice((-1, 1)),)): grow(x2, y2, max(-1.25, min(1.25, a * .8 + s_ * rnd.uniform(.12, .55))), w * .78, d - 1)
    for k in range(15): grow(30 + k * 57, -10, rnd.uniform(-.3, .3), 9, 8)
    ice = f'<g fill="none">{shards(flow(5200, seed=2, steps=30), lambda q: 640 + q[0] * 420, lambda q: 285 - q[1] * 420, 1.1, 4)}</g>'; specs = (("coral", face("coral", "", laberinto()), (.32, .035, .045, 1), "CORAL"), ("manglar", face("manglar", roots), (.0, .085, .06, 1), "MANGLAR"), ("antartida", face("antartida", ice), (.004, .004, .03, 1), "ANTÁRTIDA"))
    for i, (n_, img, base, label_) in enumerate(specs):
        m, b, t = lacquer("t" + n_, img, base=base); nt = m.node_tree; over = nt.nodes.new("ShaderNodeTexImage"); over.image = art("txt" + n_, 856, 540, f'<rect y="404" width="856" height="136" fill="{("#a01c30", "#00452f", "#07072a")[i]}"/><path d="M0 0H262V94Q262 124 232 124H0Z" fill="{("#a01c30", "#00452f", "#07072a")[i]}"/>{logo(80, 78, 30, "#fff")}{words(label_, 50, 486, 62, "#fff")}{words("MUESTRA", 670, 486, 26, "#fff", 600)}<g transform="translate(50 186)"><rect width="100" height="78" rx="13" fill="#d8b055"/><path d="M0 26H33Q41 26 41 34V44Q41 52 33 52H0M100 26H67Q59 26 59 34V44Q59 52 67 52H100M41 0V26M59 0V26M41 78V52M59 78V52" fill="none" stroke="#6b4f18" stroke-width="2.4"/></g>', px=2568); u = nt.nodes.new("ShaderNodeUVMap"); u.uv_map = "UVMap"; nt.links.new(u.outputs[0], over.inputs[0]); pr = nt.nodes.new("ShaderNodeBsdfPrincipled"); pr.inputs["Roughness"].default_value = .3; pr.inputs["Coat Weight"].default_value = .6; nt.links.new(over.outputs[0], pr.inputs["Base Color"]); mx = nt.nodes.new("ShaderNodeMixShader"); nt.links.new(over.outputs[1], mx.inputs[0]); nt.links.new(b.outputs[0], mx.inputs[1]); nt.links.new(pr.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], nt.nodes["Material Output"].inputs[0])
        r_, W, H_ = .12, 1.284, .81; pts = [(sx * (W - r_) + r_ * math.cos(a + o), sy * (H_ - r_) + r_ * math.sin(a + o)) for sx, sy, o in ((1, 1, 0), (-1, 1, math.pi / 2), (-1, -1, math.pi), (1, -1, 1.5 * math.pi)) for a in (k / 14 * math.pi / 2 for k in range(15))]; bm = bmesh.new(); uv = bm.loops.layers.uv.new("UVMap"); top = [bm.verts.new((x, y, .012)) for x, y in pts]; low = [bm.verts.new((x, y, -.012)) for x, y in pts]; fs = [bm.faces.new(top), bm.faces.new(low[::-1])] + [bm.faces.new((low[k], low[(k + 1) % len(pts)], top[(k + 1) % len(pts)], top[k])) for k in range(len(pts))]
        for f_ in fs:
            f_.material_index = 0 if f_ is fs[0] else 1
            for lp in f_.loops: lp[uv].uv = (lp.vert.co.x / 2 / W + .5, lp.vert.co.y / 2 / H_ + .5)
        me = bpy.data.meshes.new(n_); bm.to_mesh(me); bm.free(); o = link(me, n_, m, material("canto" + n_, ("kril", "esmeralda", "noche")[i], .4)); o.location = ((-.72, .0, .74)[i], (.95, .15, -.72)[i], (1.12, .98, .84)[i]); o.rotation_euler = (1.18, (.06, 0, -.05)[i], (-.12, -.04, .06)[i])
    shoot("tarjetas")



def chip(parent, x=-.86, y=.1, z=.0185):
    """Chip de contacto: una placa de metal con sus contactos, dibujada desde cero."""
    g = 'fill="none" stroke="#2c2618" stroke-width="3"'; plate = f'<rect width="120" height="94" rx="15" fill="#d9c492"/><rect x="42" y="26" width="36" height="42" rx="9" {g}/><path d="M0 26H36Q42 26 42 32M0 47H42M0 68H36Q42 68 42 62M120 26H84Q78 26 78 32M120 47H78M120 68H84Q78 68 78 62M60 0V26M60 68V94" {g}/>'
    i = art("placa", 120, 94, plate, px=960); m = material("placa", "#d9c492", .34, metal=.85, image=i); nt = m.node_tree; b = nt.nodes["Principled BSDF"]; b.inputs["Emission Color"].default_value = (.7, .55, .28, 1); b.inputs["Emission Strength"].default_value = .06
    y -= .02; bpy.ops.mesh.primitive_plane_add(size=1); q = bpy.context.object; q.scale = (.36, .282, 1); bpy.ops.object.transform_apply(scale=True); q.data.materials.append(m); q.parent = parent; q.location = (x, y, z)
    a = nt.nodes.new("ShaderNodeTexImage"); a.image = i; nt.links.new(a.outputs[1], b.inputs["Alpha"]); return q


def arrecife(W, H_, seed=8, tilt=1.36):
    """Arrecife de nácar que crece desde la esquina de abajo: imagen con transparencia."""
    import numpy as np; from PIL import Image
    maze = np.asarray(Image.fromarray((laberinto(420, 5200, seed) * 255).astype("uint8")).resize((W, H_), Image.LANCZOS)) / 255.; yy, xx = np.mgrid[0:H_, 0:W]; reef = np.clip((yy / H_ * 1.15 + xx / W * .95 - tilt + .07 * np.sin(xx / 90.) + .05 * np.sin(xx / 37. + 2)) * 7, 0, 1)
    r = np.asarray(Image.fromarray(np.random.default_rng(2).integers(0, 255, (68, 107), dtype="uint8")).resize((W, H_), Image.NEAREST)) / 255.; Image.fromarray((np.dstack([r, r, .4 + .6 * r, maze * reef]) * 255).astype("uint8")).save(T / f"arrecife{seed}.png"); return bpy.data.images.load(str(T / f"arrecife{seed}.png"))


def sello(kind, x=655, y=300, r=372):
    """La O de OLEA, enorme y cortada por el borde, rellena de nácar. El continente queda en el material de la tarjeta."""
    import numpy as np; from PIL import Image
    tx = np.asarray(Image.open(tapa_png(kind)).convert("RGB").resize((1712, 1712))).astype(float)[316:1396] / 255.; lum = tx.max(2); hue = tx[..., 0] * .5 + tx[..., 1] * .3 + (1 - tx[..., 2]) * .2; f = T / f"sello_{kind}.png"; cairosvg.svg2png(bytestring=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 856 540">{mark(x, y, r, "#fff")}</svg>'.encode(), write_to=str(f), output_width=1712); a = np.asarray(Image.open(f))[..., 3] / 255.
    k = np.clip((lum - .16) * 3.2, 0, 1) * a; Image.fromarray((np.dstack([hue, hue, .25 + .55 * lum, k]) * 255).astype("uint8")).save(f); return bpy.data.images.load(str(f))


def tapa_png(kind):
    p = T / f"tx_{kind}.png"
    if not p.exists(): cairosvg.svg2png(url=str(Path(__file__).parent / f"texturas/{kind}.svg"), write_to=str(p), output_width=2048)
    return p


# Señales dibujadas aquí: pago sin contacto, avión y ficha. No son de ninguna marca.
ONDA = lambda x, y, c="#fff": f'<g transform="translate({x} {y})" fill="none" stroke="{c}" stroke-width="6" stroke-linecap="round"><path d="M0 -10Q8 0 0 10M13 -20Q29 0 13 20M26 -30Q50 0 26 30"/></g>'
AVION = lambda x, y, c="#fff": f'<path transform="translate({x} {y})" fill="{c}" d="M0-17Q4-15 4-8V-3L19 7V12L4 7V14L9 18V21L0 18L-9 21V18L-4 14V7L-19 12V7L-4-3V-8Q-4-15 0-17Z"/>'
FICHA = lambda x, y, c="#fff": f'<g transform="translate({x} {y})" fill="none" stroke="{c}" stroke-width="3.6"><circle r="18"/><circle r="10"/><path d="M0-18V-10M0 18V10M-18 0H-10M18 0H10"/></g>'


def placa():
    """La tarjeta de acero, acostada en el origen."""
    shell = sello("trenza"); engrave = art("grabado", 856, 540, logo(96, 88, 34, "#fff") + ONDA(208, 242) + words("TU NOMBRE", 62, 440, 28, "#fff", 600) + words("Custodio", 62, 476, 21, "#fff", 500) + words("MUESTRA", 62, 506, 15, "#fff", 600) + '<rect x="14" y="14" width="828" height="512" rx="30" fill="none" stroke="#fff" stroke-width="1.6"/>', px=2568)
    m, b, t = lacquer("acero", shell, base=(.012, .012, .014, 1)); n, l = m.node_tree.nodes, m.node_tree.links; [l.remove(k) for k in list(b.inputs["Metallic"].links)]; b.inputs["Metallic"].default_value = .92; b.inputs["Roughness"].default_value = .4; b.inputs["Coat Weight"].default_value = .1; b.inputs["Anisotropic"].default_value = .6
    co = n.new("ShaderNodeTexCoord"); mp = n.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (2, 420, 2); l.new(co.outputs["Object"], mp.inputs[0]); br = n.new("ShaderNodeTexNoise"); br.inputs["Scale"].default_value = 3; br.inputs["Detail"].default_value = 5; l.new(mp.outputs[0], br.inputs["Vector"]); bu = n.new("ShaderNodeBump"); bu.inputs["Strength"].default_value = .1; bu.inputs["Distance"].default_value = .01; l.new(br.outputs[0], bu.inputs["Height"]); b2 = n.new("ShaderNodeBump"); b2.inputs["Strength"].default_value = .8; b2.inputs["Distance"].default_value = .012; l.new(t.outputs[1], b2.inputs["Height"]); l.new(bu.outputs[0], b2.inputs["Normal"]); l.new(b2.outputs[0], b.inputs["Normal"])
    e = n.new("ShaderNodeTexImage"); e.image = engrave; u = n.new("ShaderNodeUVMap"); u.uv_map = "UVMap"; l.new(u.outputs[0], e.inputs[0]); sil = n.new("ShaderNodeBsdfPrincipled"); sil.inputs["Base Color"].default_value = (.72, .73, .76, 1); sil.inputs["Metallic"].default_value = 1; sil.inputs["Roughness"].default_value = .32; mx = n.new("ShaderNodeMixShader"); l.new(e.outputs[1], mx.inputs[0]); l.new(b.outputs[0], mx.inputs[1]); l.new(sil.outputs[0], mx.inputs[2]); l.new(mx.outputs[0], n["Material Output"].inputs[0])
    hx, hy, r_ = 1.284, .81, .12; pts = [(sx * (hx - r_) + r_ * math.cos(a + o), sy * (hy - r_) + r_ * math.sin(a + o)) for sx, sy, o in ((1, 1, 0), (-1, 1, math.pi / 2), (-1, -1, math.pi), (1, -1, 1.5 * math.pi)) for a in (k / 16 * math.pi / 2 for k in range(17))]; bm = bmesh.new(); uv = bm.loops.layers.uv.new("UVMap"); top = [bm.verts.new((x, y, .017)) for x, y in pts]; low = [bm.verts.new((x, y, -.017)) for x, y in pts]; fs = [bm.faces.new(top), bm.faces.new(low[::-1])] + [bm.faces.new((low[k], low[(k + 1) % len(pts)], top[(k + 1) % len(pts)], top[k])) for k in range(len(pts))]
    for f_ in fs:
        f_.material_index = 0 if f_ is fs[0] else 1
        for lp in f_.loops: lp[uv].uv = (lp.vert.co.x / 2 / hx + .5, lp.vert.co.y / 2 / hy + .5)
    me = bpy.data.meshes.new("acero"); bm.to_mesh(me); bm.free(); o = link(me, "acero", m, material("canto", "#c4c8cf", .22, metal=1)); bv = o.modifiers.new("b", "BEVEL"); bv.width = .006; bv.segments = 2; chip(o); return o


def acero():
    """Tarjeta de acero negro: grabado láser y arrecife en relieve. Diseño propio, sin banco ni red de pago."""
    s = night((-.55, -6.9, 1.75), (0, 0, .93), 78, (((-3.6, -2.2, 4.2), .8, 4.4, 330, (1, .96, .92)), ((3.8, -2.4, 2.8), .45, 4.4, 240, (.78, .86, 1)), ((0, 3, 3.6), 6.5, .5, 260, (1, .8, .7)), ((0, -7, 5.2), 6, .5, 200, (1, 1, 1)))); s.world.node_tree.nodes["Background"].inputs[1].default_value = .3; bpy.data.materials["fondo"].node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (.05, .052, .06, 1)
    o = placa(); o.rotation_euler = (math.pi / 2 - .07, 0, .1); o.location = (0, 0, .84); shoot("acero")


def caja():
    """La caja abierta: tarjeta de acero, pasaporte, ficha de nácar y carta. Todo es de muestra."""
    night((-.7, -7.4, 5.6), (0, .5, .72), 58, (((-4.2, -1.6, 4.8), 1.2, 4.4, 460, (1, .95, .9)), ((4.4, -1.8, 3.4), .6, 4.4, 320, (.76, .85, 1)), ((0, -3, 6.5), 5, 1.2, 260, (1, .93, .86)), ((0, -7, 3.4), 6, .5, 160, (1, 1, 1))))
    skin = material("funda", "#101016", .55, weave=.12, scale=320, bump=.05); rect = lambda w, d: [(-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)]
    slab("paredes", rect(3.96, 2.76), [rect(3.74, 2.54)], 0, .62, skin, .012); box("cuna", 3.76, 2.56, .43, material("terciopelo", "#1b1b4a", .98, sheen=.6), (0, 0, .01), bevel=.004); c = placa(); c.location = (-.54, .46, .46)
    gold = "#ecd9a0"; cover = f'<rect width="88" height="125" fill="{C["noche"]}"/>' + words("PASAPORTE", 16.5, 24, 9, gold, 600) + mark(44, 66, 25, gold) + words("OLEA", 31, 110, 10, gold); box("hojas", .96, 1.38, .07, material("papel", "#f6f1e6", .9), (1.31, .42, .442), bevel=.01); box("cubierta", 1.0, 1.42, .014, material("cuero", "noche", .55), (1.31, .42, .512), bevel=.006, face=material("cara", "noche", .5, image=art("pasaporte", 88, 125, cover), weave=.2, scale=300, bump=.05))
    card = '<rect width="250" height="78" fill="#f6f1e6"/>' + words("Gracias por cuidar algo", 18, 35, 16.5, "#14144a", 600) + words("que tal vez nunca veas.", 18, 58, 16.5, "#14144a", 600); box("carta", 2.3, .7176, .012, material("canto2", "#f6f1e6", .9), (-.52, -.79, .442), bevel=.003, face=material("carta", "#f6f1e6", .9, image=art("carta", 250, 78, card)))
    m, _, _ = lacquer("ficha", art("ficha", 200, 200, f'<g fill="none">{shards(flow(1800, seed=4, steps=26), lambda q: 100 + q[0] * 98, lambda q: 100 - q[1] * 98, .9, 3)}</g>', px=1200)); bpy.ops.mesh.primitive_cylinder_add(vertices=160, radius=.33, depth=.06); f = bpy.context.object; f.location = (1.31, -.79, .475); bv = f.modifiers.new("b", "BEVEL"); bv.width = .012; bv.segments = 3; u = f.data.uv_layers[0]; u.name = "UVMap"; f.data.materials.append(m)
    for p in f.data.polygons:
        for li in p.loop_indices: q = f.data.vertices[f.data.loops[li].vertex_index].co; u.data[li].uv = (q.x / .66 + .5, q.y / .66 + .5)
    lid = box("tapa grande", 4.0, .42, 2.8, skin, bevel=.014); lid.location = (0, 2.05, 1.38); lid.rotation_euler = (-.17, 0, 0)
    def sheet(mat, y): bpy.ops.mesh.primitive_plane_add(size=1); q = bpy.context.object; q.scale = (3.94, 2.74, 1); bpy.ops.object.transform_apply(scale=True); q.data.materials.append(mat); q.parent = lid; q.location = (0, y, 0); q.rotation_euler = (math.pi / 2, 0, 0)
    mt, b, _ = lacquer("tapa", arrecife(1712, 1190, 5, 1.42), base=(.01, .01, .014, 1)); b.inputs["Coat Weight"].default_value = .15; sheet(mt, -.213)
    e = art("lema", 394, 274, logo(56, 54, 20, "#f4f1e8") + words("Pesa. Como la responsabilidad.", 36, 98, 13.5, "#f4f1e8", 500)); mm = material("lema", "#f4f1e8", .5); nt = mm.node_tree; ti = nt.nodes.new("ShaderNodeTexImage"); ti.image = e; nt.links.new(ti.outputs[1], nt.nodes["Principled BSDF"].inputs["Alpha"]); sheet(mm, -.216); shoot("caja")


def plastico(name, mask, base, front, back, raised=""):
    """Tarjeta de banco de tamaño real (85,6 × 54 mm): frente con nácar y texto metalizado, canto claro y reverso con banda."""
    m, b, t = lacquer(name, mask, base=base); b.inputs["Roughness"].default_value = .34; b.inputs["Coat Weight"].default_value = .55; b.inputs["Coat Roughness"].default_value = .12; n, l = m.node_tree.nodes, m.node_tree.links; u = n.new("ShaderNodeUVMap"); u.uv_map = "UVMap"; e = n.new("ShaderNodeTexImage"); e.image = art(name + "f", 856, 540, front + raised, px=2568); l.new(u.outputs[0], e.inputs[0]); foil = n.new("ShaderNodeBsdfPrincipled"); foil.inputs["Base Color"].default_value = (.93, .93, .95, 1); foil.inputs["Metallic"].default_value = .15; foil.inputs["Roughness"].default_value = .42; mx = n.new("ShaderNodeMixShader"); l.new(e.outputs[1], mx.inputs[0]); l.new(b.outputs[0], mx.inputs[1]); l.new(foil.outputs[0], mx.inputs[2]); l.new(mx.outputs[0], n["Material Output"].inputs[0])
    if raised: r_ = n.new("ShaderNodeTexImage"); r_.image = art(name + "r", 856, 540, raised, px=1712); r_.image.colorspace_settings.name = "Non-Color"; l.new(u.outputs[0], r_.inputs[0]); bu = n.new("ShaderNodeBump"); bu.inputs["Strength"].default_value = 1; bu.inputs["Distance"].default_value = .007; l.new(r_.outputs[1], bu.inputs["Height"]); l.new(bu.outputs[0], b.inputs["Normal"]); l.new(bu.outputs[0], foil.inputs["Normal"])
    rear = material(name + "_reverso", "#14141a", .3, coat=.5, image=art(name + "b", 856, 540, back, px=2568)); edge = material(name + "_canto", "#e9e6df", .4)
    hx, hy, q_ = 1.284, .81, .095; pts = [(sx * (hx - q_) + q_ * math.cos(a + o), sy * (hy - q_) + q_ * math.sin(a + o)) for sx, sy, o in ((1, 1, 0), (-1, 1, math.pi / 2), (-1, -1, math.pi), (1, -1, 1.5 * math.pi)) for a in (k / 16 * math.pi / 2 for k in range(17))]; bm = bmesh.new(); uv = bm.loops.layers.uv.new("UVMap"); top = [bm.verts.new((x, y, .0115)) for x, y in pts]; low = [bm.verts.new((x, y, -.0115)) for x, y in pts]; N = len(pts); fs = [bm.faces.new(top), bm.faces.new(low[::-1])] + [bm.faces.new((low[k], low[(k + 1) % N], top[(k + 1) % N], top[k])) for k in range(N)]
    for i, f_ in enumerate(fs):
        f_.material_index = min(i, 2)
        for lp in f_.loops: x, y = lp.vert.co.x / 2 / hx + .5, lp.vert.co.y / 2 / hy + .5; lp[uv].uv = (1 - x if i == 1 else x, y)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o = link(me, name, m, rear, edge); v = o.modifiers.new("b", "BEVEL"); v.width = .004; v.segments = 2; chip(o, x=-.86, y=.09, z=.0125); return o


def banco():
    """Las dos tarjetas de muestra. Sin banco ni red de pago: los números son ceros."""
    import numpy as np; from PIL import Image
    nums = ""; small = lambda k: logo(96, 88, 34, "#fff") + words(k, 62, 150, 24, "#fff", 600) + ONDA(208, 242) + words("TU NOMBRE", 62, 440, 28, "#fff", 600) + words("MUESTRA", 62, 476, 18, "#fff", 600)
    back = lambda k, c, how: f'<rect width="856" height="540" fill="{c}"/><rect y="52" width="856" height="104" fill="#0b0a0a"/><rect x="60" y="206" width="500" height="74" fill="#f3efe4"/>' + "".join(f'<path d="M60 {212 + i * 9}H560" stroke="#d9d2bf" stroke-width="2"/>' for i in range(8)) + words("FIRMA AUTORIZADA", 60, 196, 15, "#fff", 500) + '<rect x="574" y="206" width="104" height="74" rx="6" fill="#fff"/>' + words("000", 596, 256, 38, "#111", 600) + words(how[0], 60, 364, 24, "#fff", 700) + words(how[1], 60, 392, 21, "#fff", 500) + words("0000 0000 0000 0000   00/00", 60, 318, 24, "#fff", 600) + AVION(80, 440) + words("Millas: aerolínea por acordar", 110, 447, 18, "#fff", 500) + FICHA(400, 440) + words("Cripto: aliado por acordar", 430, 447, 18, "#fff", 500) + words("Tarjeta de muestra. No sirve para pagar.", 60, 492, 19, "#fff", 500) + mark(772, 430, 42, "#fff")
    d = plastico("debito", sello("marea"), (.52, .045, .012, 1), small("Débito"), back("DÉBITO", "#a5341a", ("Débito", "Gastas la plata que ya tienes."))); c = plastico("credito", sello("escama"), (.004, .008, .10, 1), small("Crédito"), back("CRÉDITO", "#0b0c44", ("Crédito", "Gastas hoy y pagas después."))); return d, c


WARM = (((-4.4, 1.2, 3.4), .8, 3.0, 300, (1, .9, .76)), ((3.8, -2.6, 3), 1.2, 3.0, 95, (.8, .88, 1)), ((-1.6, 4.4, 2.4), 3, .4, 90, (1, .93, .84)))


def tarjetas_dos():
    """Débito y crédito, de frente."""
    night((-.35, -5.6, 5.2), (.02, .06, .14), 68, WARM); d, c = banco(); c.location = (.42, .72, .1); c.rotation_euler = (.055, .02, -.17); d.location = (-.36, -.62, .2); d.rotation_euler = (.03, -.05, .13); box("apoyo", 1.2, .5, .05, material("apoyo", "#1a1712", .7), (.2, .5, 0)); shoot("tarjetas_dos")


def reverso():
    """El respaldo de las dos tarjetas."""
    night((-.35, -5.6, 5.2), (.1, .06, .14), 66, WARM); d, c = banco(); d.location = (-.42, .74, .03); d.rotation_euler = (0, math.pi, .15); c.location = (.34, -.66, .11); c.rotation_euler = (.03, math.pi - .02, -.12); shoot("reverso")


def pago():
    """Pagar un tinto: datáfono, pocillo y tarjeta. El datáfono es un diseño propio."""
    night((-.6, -6.2, 3.5), (.02, .1, .56), 58, WARM); SET["pago"] = (OAK, .3, False); d, c = banco(); body = material("datafono", "#1d1e24", .42, coat=.15); key = material("tecla", "#34363f", .5)
    root = bpy.data.objects.new("datafono", None); bpy.context.scene.collection.objects.link(root)
    def on(o): o.parent = root; return o
    on(box("cuerpo", 1.32, 2.5, .34, body, bevel=.12, seg=8)); scr = f'<rect width="120" height="84" fill="#eef4ff"/>' + mark(18, 17, 8, C["noche"]) + words("$ 3.500", 14, 50, 21, C["noche"], 700) + words("Acerca tu tarjeta", 14, 66, 9.6, C["noche"], 500) + line(14, 73, 92, 2); g = material("vidrio", "#05060a", .06, coat=1); on(box("marco", 1.12, .96, .03, g, (0, .62, .325), bevel=.03)); m = material("pantalla", "#eef4ff", .14, coat=1, image=art("cobro", 120, 84, scr)); b = m.node_tree.nodes["Principled BSDF"]; m.node_tree.links.new(b.inputs["Base Color"].links[0].from_socket, b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value = .75; q = on(box("imagen", .98, .686, .006, g, (0, .66, .353), bevel=.002, face=m))
    for i in range(12): on(box("tecla", .29, .2, .05, key if i not in (9, 11) else material(f"tecla{i}", {9: "#c23b2c", 11: "#2f9d62"}[i], .45), ((i % 3 - 1) * .37, -.1 - (i // 3) * .275, .325), bevel=.035)); lab = "123456789×0✓"[i]
    root.location = (.88, .62, .02); root.rotation_euler = (.1, 0, -.26); c.hide_render = True; [setattr(k, "hide_render", True) for k in c.children]; d.location = (-.62, -.78, .03); d.rotation_euler = (0, 0, .2); china = material("loza", "#f7f3ea", .16, coat=1)
    at = (-1.18, .92, 0); lathe("plato", [(0, .03), (.4, .03), (.46, .05), (.78, .13), (.8, .145), (.78, .16), (.46, .085), (0, .07)], china, at=at); lathe("pocillo", [(0, .08), (.26, .08), (.29, .12), (.36, .3), (.43, .56), (.445, .7), (.435, .712), (.42, .7), (.405, .56), (.34, .3), (.27, .16), (0, .15)], china, at=at); tube("oreja", [(at[0] - .4, at[1], .62), (at[0] - .62, at[1], .64), (at[0] - .7, at[1], .45), (at[0] - .58, at[1], .3), (at[0] - .35, at[1], .3)], .042, china, flat=1.3)
    lathe("tinto", [(.418, .632), (.3, .63), (0, .63)], material("tinto", "#1d0b04", .05, coat=1), at=at); shoot("pago")


def moneda():
    """El Kril: ficha de metal con arrecife en relieve. No es dinero y lo dice en el borde."""
    import numpy as np; from PIL import Image, ImageFilter
    night((-.5, -6.4, 3.3), (0, .1, .62), 64, (((-4, -1.2, 4.4), .8, 4, 420, (1, .93, .84)), ((4, -2, 2.6), .5, 4, 330, (.76, .86, 1)), ((0, 3.4, 3.6), 6, .6, 280, (1, .82, .68))))
    def arc(t, r, size, a0, w=600, flip=False):
        words("A", 0, 0, 10, "#fff", w); f = FONT[w]; m_, em = f.getBestCmap(), f["head"].unitsPerEm; adv = [f["hmtx"][m_[ord(ch)]][0] / em * size * 1.06 for ch in t]; o, x = "", -sum(adv) / 2; R = r - size * .7 if not flip else r
        for ch, q in zip(t, adv): a = (x + q / 2) / R * (-1 if flip else 1) + a0; o += f'<g transform="rotate({math.degrees(a):.2f} 500 500) translate(500 {500 - R if not flip else 500 + R})">{words(ch, -q / 2, 0, size, "#fff", w)}</g>' if not flip else f'<g transform="rotate({math.degrees(a):.2f} 500 500) translate(500 {500 + R})">{words(ch, -q / 2, 0, size, "#fff", w)}</g>'; x += q
        return o
    ring = arc("NO ES DINERO", 448, 58, 0, 700) + arc("ES UN RECIBO", 446, 58, 0, 700, True); Image.fromarray((laberinto(560, 5200, 11) * 255).astype("uint8")).resize((1400, 885), Image.LANCZOS).save(T / "laberinto.png"); maze = np.asarray(Image.open(T / "laberinto.png").resize((1400, 1400))) / 255.
    art("cara_m", 1000, 1000, ring + mark(500, 500, 188, "#fff"), px=1400); top = np.asarray(Image.open(T / "cara_m.png"))[..., 3] / 255.; yy, xx = np.mgrid[-1:1:1400j, -1:1:1400j]; rr = np.hypot(xx, yy); reef = maze * np.clip((rr - .42) * 30, 0, 1) * np.clip((.73 - rr) * 30, 0, 1); H = np.maximum(top, reef * .8); H = np.asarray(Image.fromarray((H * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(2.2))) / 255.; Image.fromarray((H * 255).astype("uint8")).save(T / "relieve.png"); inlay = np.asarray(Image.fromarray((reef * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(1))) / 255.; g = np.random.default_rng(3).uniform(0, 1, (88, 88)); g = np.asarray(Image.fromarray((g * 255).astype("uint8")).resize((1400, 1400), Image.NEAREST)) / 255.; Image.fromarray((np.dstack([g, g, .25 + .3 * g, inlay]) * 255).astype("uint8")).save(T / "nacar_m.png")
    m, b, t = lacquer("kril", bpy.data.images.load(str(T / "nacar_m.png")), base=(.62, .43, .19, 1)); n, l = m.node_tree.nodes, m.node_tree.links; [l.remove(k) for k in list(b.inputs["Metallic"].links)]; b.inputs["Metallic"].default_value = 1; b.inputs["Roughness"].default_value = .27; b.inputs["Coat Weight"].default_value = 0; h = n.new("ShaderNodeTexImage"); h.image = bpy.data.images.load(str(T / "relieve.png")); h.image.colorspace_settings.name = "Non-Color"; u = n.new("ShaderNodeUVMap"); u.uv_map = "UVMap"; l.new(u.outputs[0], h.inputs[0]); bu = n.new("ShaderNodeBump"); bu.inputs["Strength"].default_value = 1; bu.inputs["Distance"].default_value = .045; l.new(h.outputs[0], bu.inputs["Height"]); l.new(bu.outputs[0], b.inputs["Normal"])
    dark = n.new("ShaderNodeMix"); dark.data_type = "RGBA"; dark.blend_type = "MULTIPLY"; src = b.inputs["Base Color"].links[0].from_socket; l.new(src, dark.inputs[6]); inv = n.new("ShaderNodeMapRange"); inv.inputs[3].default_value = .55; inv.inputs[4].default_value = 0; l.new(h.outputs[0], inv.inputs[0]); l.new(inv.outputs[0], dark.inputs[0]); dark.inputs[7].default_value = (.2, .13, .07, 1); l.new(dark.outputs[2], b.inputs["Base Color"]); rim = material("borde", "#cfa25c", .24, metal=1)
    def coin(at, rot):
        o = lathe("kril", [(0, .0), (.95, .0), (.99, .02), (1, .04), (1, .13), (.99, .15), (.955, .165), (.93, .15), (.915, .13), (0, .13)], rim, n=720, wobble=lambda a, z, r_, j: r_ + (.007 * math.cos(a * 150) if r_ > .985 and .03 < z < .14 else 0)); bpy.ops.mesh.primitive_circle_add(vertices=160, radius=.918, fill_type="NGON"); f = bpy.context.object; f.location[2] = .1312; me = f.data; uv = me.uv_layers.get("UVMap") or me.uv_layers.new(name="UVMap")
        for p in me.polygons:
            for li in p.loop_indices: q = me.vertices[me.loops[li].vertex_index].co; uv.data[li].uv = (q.x / 1.836 + .5, q.y / 1.836 + .5)
        me.materials.append(m); f.parent = o; o.location = at; o.rotation_euler = rot
    coin((-.98, .5, .0), (0, 0, .5)); coin((-.9, .55, .168), (0, 0, -.7)); coin((-1.0, .47, .336), (0, 0, .2)); coin((.74, .16, .985), (math.pi / 2 - .2, 0, .24)); shoot("moneda")


def gema(color=(.0, .30, .12), rough=.0):
    """Esmeralda: vidrio verde con jardín, esas nubes pequeñas que tienen las piedras de verdad."""
    m = bpy.data.materials.new("gema"); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; b = n["Principled BSDF"]; b.inputs["Base Color"].default_value = (.02, .62, .30, 1); b.inputs["Roughness"].default_value = rough; b.inputs["IOR"].default_value = 1.577; b.inputs["Transmission Weight"].default_value = 1
    v = n.new("ShaderNodeVolumeAbsorption"); v.inputs["Color"].default_value = (.03, .70, .34, 1); v.inputs["Density"].default_value = 1.5; l.new(v.outputs[0], n["Material Output"].inputs["Volume"]); return m


def talla(L, W, H, mat, at=(0, 0, 0), rot=(0, 0, 0)):
    """Corte esmeralda: ocho lados y escalones, trazado desde cero."""
    c = .22; o8 = lambda k, x=0: [((L - x) * k * a, (W - x) * k * b) for a, b in ((1, -(1 - c * L / W * .5)), (1, 1 - c * L / W * .5), (1 - c, 1), (-(1 - c), 1), (-1, 1 - c * L / W * .5), (-1, -(1 - c * L / W * .5)), (-(1 - c), -1), (1 - c, -1))]
    rings = [(.52, .30), (.60, .295), (.80, .24), (.95, .13), (1, .05), (1, 0), (.9, -.16), (.66, -.40), (.36, -.62), (.10, -.76)]; v, f = [], []
    for k, z in rings: v += [(x, y, z * H) for x, y in o8(k)]
    f.append(tuple(range(8))); [f.append((r * 8 + i, (r + 1) * 8 + i, (r + 1) * 8 + (i + 1) % 8, r * 8 + (i + 1) % 8)) for r in range(len(rings) - 1) for i in range(8)]; f.append(tuple(reversed(range((len(rings) - 1) * 8, len(rings) * 8))))
    me = bpy.data.meshes.new("gema"); me.from_pydata(v, [], f); me.validate(); o = link(me, "gema", mat); bpy.context.view_layer.objects.active = o; o.location = at; o.rotation_euler = rot; return o


def vitrina(eye, look, lens=90):
    """Toma de producto: bloque de piedra porosa, fondo neutro, una luz grande y suave, y una bandera negra que da la sombra."""
    stage("#8d8880", eye, look, lens, sweep=True, key=(-3.0, -2.2, 4.4), size=3.4, power=.9)
    f = bpy.data.objects["fondo"]; f.location[2] -= .95; st = material("coral", "#d8cfbf", .9); b = box("bloque", 3.5, 2.7, .95, st, bevel=.035); b.location = (0, .1, -.475 - .0015); scan(st, "concrete_wall_008", .34, normal=1.1, colour=.85, rough=(.7, .98))
    bpy.ops.mesh.primitive_plane_add(size=5, location=(3.6, -1, 1.6), rotation=(0, math.pi / 2, .2)); n = bpy.context.object; n.data.materials.append(material("negro", "#030303", 1)); n.visible_camera = False


def oro(): return material("oro", "#e2ab4a", .16, metal=1.)


LUCES = (((-4, -1.4, 4.6), .9, 4, 460, (1, .95, .88)), ((4, -2, 2.8), .6, 4, 330, (.78, .87, 1)), ((0, 3.2, 3.8), 6, .7, 320, (1, .86, .72)), ((.2, -3.6, 5.2), 1.2, 1.2, 200, (1, 1, 1)))


def anillo():
    """Anillo Borde: el aro tiene la silueta del borde del continente y sostiene una esmeralda."""
    vitrina((-1.3, -6.6, 2.6), (0, 0, .95)); g, e = oro(), gema(); P = hole(4); r = [math.hypot(x, y) for x, y in P]; mean = sum(r) / len(r); n = 360; wave = [r[int(i / n * len(r)) % len(r)] / mean for i in range(n)]; wave = [sum(wave[(i + j) % n] for j in range(-5, 6)) / 11 for i in range(n)]
    v, f, k = [], [], 28
    for i in range(n):
        a = i / n * math.tau; out = .80 + .075 * (wave[i] - 1) / .25; top = max(0, math.sin(a)) ** 5; w = .15 + .10 * top
        for j in range(k): t = j / k * math.tau; R = (.80 + (out - .80) * max(0, math.cos(t))) + .072 * math.cos(t) * (1 + .4 * top); v.append((R * math.cos(a), w * math.sin(t), .86 + R * math.sin(a)))
    f = [(i * k + j, ((i + 1) % n) * k + j, ((i + 1) % n) * k + (j + 1) % k, i * k + (j + 1) % k) for i in range(n) for j in range(k)]; me = bpy.data.meshes.new("aro"); me.from_pydata(v, [], f); [setattr(p, "use_smooth", True) for p in me.polygons]; link(me, "aro", g)
    talla(.40, .30, .42, e, (0, 0, 1.98)); tube("bisel", [(.395, -.21, 1.975), (.395, .21, 1.975), (.31, .295, 1.975), (-.31, .295, 1.975), (-.395, .21, 1.975), (-.395, -.21, 1.975), (-.31, -.295, 1.975), (.31, -.295, 1.975)], .022, g, cyclic=True)
    for x, y in ((.35, .25), (-.35, .25), (.35, -.25), (-.35, -.25)): tube("garra", [(x * .55, y * .5, 1.66), (x * 1.02, y * 1.02, 1.9), (x * 1.0, y * 1.0, 2.06), (x * .86, y * .86, 2.09)], .026, g)
    shoot("anillo")


def collar():
    """Dije La O: el círculo de OLEA en oro, con el vacío del continente y una esmeralda que cuelga."""
    from shapely.geometry import Polygon
    vitrina((-.6, -5.6, 5.4), (0, .12, .05)); g, e = oro(), gema(); land = [(x * .0148, y * .0148) for x, y in hole(5)]; o = slab("dije", circle(.78), [land], .05, .10, g, .03); o.location[1] = .34; o.rotation_euler[2] = .1
    talla(.20, .27, .30, e, (.04, -.78, .22), (.12, 0, .06)); tube("engaste", [(.04 + .205 * math.cos(a) * (1 if abs(math.cos(a)) < .8 else .97), -.78 + .275 * math.sin(a), .21) for a in [i / 40 * math.tau for i in range(40)]], .02, g, cyclic=True); tube("argolla", [(.04 + .05 * math.cos(a), -.475 + .06 * math.sin(a), .12 + .03 * math.sin(a * 2)) for a in [i / 24 * math.tau for i in range(24)]], .014, g, cyclic=True)
    path = [(math.sin(t * 2.2) * (1.0 + t * 1.6) * sg, 1.16 + t * 1.5 - .5 * t * t, .04 + .012 * math.sin(t * 60)) for sg in (1, -1) for t in ([i / 150 for i in range(151)] if sg == 1 else [])]; both = [[(x * sg, y, z) for x, y, z in path] for sg in (1, -1)]
    for line in both:
        for i in range(0, len(line) - 1, 2):
            a, b = Vector(line[i]), Vector(line[min(len(line) - 1, i + 2)]); c = (a + b) / 2; d = (b - a).normalized(); s_ = Vector((-d.y, d.x, 0)); up = Vector((0, 0, 1)); q = s_ if (i // 2) % 2 else up; tube("eslabon", [tuple(c + d * .034 * math.cos(t) + q * .02 * math.sin(t) + Vector((0, 0, .02))) for t in [k / 14 * math.tau for k in range(14)]], .0065, g, cyclic=True)
    shoot("collar")


def buzo():
    """Reloj de buceo Nácar: caja de acero, carátula con las corrientes en nácar y bisel verde. Diseño propio."""
    vitrina((-1.2, -5.4, 4.7), (0, .02, .25)); steel = material("acero", "#c9ced6", .24, metal=1.); green = material("bisel", "#00543c", .18, coat=1.); lume = material("luz", "#e8ffe9", .5); g = oro()
    lathe("caja", [(0, .02), (.80, .02), (.90, .06), (.94, .14), (.94, .27), (.90, .335), (.80, .35), (.74, .35)], steel, n=256); lathe("bisel", [(.66, .39), (.70, .43), (.86, .415), (.905, .39), (.915, .35), (.80, .335)], green, n=480, wobble=lambda a, z, r_, j: r_ + (.010 * math.cos(a * 60) if r_ > .9 else 0)); lathe("aro", [(.655, .37), (.665, .435), (.69, .438), (.70, .425)], g, n=256)
    sx, sy = (lambda q: 1000 + q[0] * 980), (lambda q: 1000 - q[1] * 980); m, b, t = lacquer("caratula", art("buzo", 2000, 2000, f'<g fill="none">{shards(flow(5200, steps=30), sx, sy, 3.6)}</g>', px=3000)); d = lathe("caratula", [(0, .36), (.665, .36)], m, n=128); u = d.data.uv_layers.get("UVMap") or d.data.uv_layers.new(name="UVMap")
    for p in d.data.polygons:
        for li in p.loop_indices: q = d.data.vertices[d.data.loops[li].vertex_index].co; u.data[li].uv = (q.x / 1.33 + .5, q.y / 1.33 + .5)
    for h in range(12):
        a = h / 12 * math.tau; r = .55; long = .15 if h % 3 == 0 else .09; o = box("hora", .05 if h % 3 == 0 else .036, long, .02, g, bevel=.006); o.rotation_euler[2] = -a; o.location = (r * math.sin(a), r * math.cos(a), .368); o = box("lumen", .028 if h % 3 == 0 else .018, long * .78, .006, lume, bevel=.002); o.rotation_euler[2] = -a; o.location = (r * math.sin(a), r * math.cos(a), .388)
        c = lathe("punto", [(0, .004), (.016 if h else .034, .004), (.018 if h else .036, 0)], lume if h else g, n=24); c.location = (.785 * math.sin(a), .785 * math.cos(a), .424)
    for L, w, a, z, mt in ((.33, .06, -1.02, .398, g), (.50, .044, .92, .41, g), (.56, .010, 2.7, .422, lume)):
        o = box("aguja", w, L, .012, mt, bevel=.004); o.rotation_euler[2] = -a; o.location = (L * .42 * math.sin(a), L * .42 * math.cos(a), z)
        if w > .02: o = box("lum", w * .5, L * .66, .004, lume, bevel=.001); o.rotation_euler[2] = -a; o.location = (L * .48 * math.sin(a), L * .48 * math.cos(a), z + .008)
    lathe("eje", [(0, .434), (.03, .434), (.036, .425), (.036, .39)], g, n=48); c = lathe("corona", [(0, .17), (.085, .17), (.10, .15), (.10, .02), (.06, 0)], steel, n=240, wobble=lambda a, z, r_, j: r_ + (.006 * math.cos(a * 40) if r_ > .09 else 0)); c.rotation_euler = (0, math.pi / 2, 0); c.location = (.93, 0, .2)
    for sg in (1, -1):
        for i in range(9):
            y = sg * (.98 + i * .235); z = .20 - .010 * i * i * .55; wide = .56 - .012 * i
            for x, w in ((-wide * .36, wide * .27), (0, wide * .42), (wide * .36, wide * .27)): o = box("eslabon", w, .215, .12, steel, bevel=.03); o.location = (x * 1.0, y + (.0 if x else .0), z - .08); o.rotation_euler[0] = -sg * (.02 + i * .02)
        for x in (.36, -.36): o = box("asa", .17, .34, .20, steel, bevel=.06); o.location = (x * 1.12, sg * .86, .10); o.rotation_euler = (-sg * .22, 0, -sg * x * .3)
    shoot("buzo")


def bandera_negra():
    """Quita luz de un lado: la sombra le da peso a la pieza."""
    bpy.ops.mesh.primitive_plane_add(size=5, location=(3.4, -.6, 1.6), rotation=(0, math.pi / 2, .2)); n = bpy.context.object; n.data.materials.append(material("negro", "#030303", 1)); n.visible_camera = False


def vidrio(tint=(.97, .99, 1, 1)):
    m = bpy.data.materials.new("vidrio"); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = tint; b.inputs["Roughness"].default_value = .0; b.inputs["IOR"].default_value = 1.47; b.inputs["Transmission Weight"].default_value = 1; n, l = m.node_tree.nodes, m.node_tree.links; lp, tr, mx = n.new("ShaderNodeLightPath"), n.new("ShaderNodeBsdfTransparent"), n.new("ShaderNodeMixShader"); l.new(lp.outputs["Is Shadow Ray"], mx.inputs[0]); l.new(b.outputs[0], mx.inputs[1]); l.new(tr.outputs[0], mx.inputs[2]); l.new(mx.outputs[0], n["Material Output"].inputs[0]); return m


def goteo():
    """Cafetera Deshielo: embudo de cerámica con una franja de nácar sobre una jarra de vidrio."""
    vitrina((-.7, -7.6, 2.7), (0, 0, 1.02), 84); g = vidrio(); bpy.context.scene.cycles.max_bounces = 10; cer = material("ceramica", "blanco", .2, coat=.6)
    out = [(0, .02), (.50, .02), (.60, .06), (.64, .16), (.64, .40), (.60, .60), (.46, .84), (.34, .98), (.32, 1.06), (.36, 1.12)]; lathe("jarra", out + [(r - .024, z) for r, z in reversed(out[1:])] + [(0, .05)], g, n=160)
    lathe("cafe", [(0, .056), (.48, .056), (.574, .09), (.612, .17), (.612, .43), (0, .43)], material("cafe", "#1d0b05", .06, coat=.6), n=128)
    lathe("plato", [(.20, 1.13), (.56, 1.13), (.60, 1.15), (.60, 1.175), (.56, 1.19), (.24, 1.19)], cer); cone = lambda z: .24 + (z - 1.19) * .60
    lathe("embudo", [(cone(z), z) for z in (1.19, 1.3, 1.36)] + [(cone(1.365) - .008, 1.366)] + [(cone(1.72) - .008, 1.724)] + [(cone(z), z) for z in (1.73, 1.9, 2.04)] + [(cone(2.04) - .012, 2.065), (cone(2.04) - .05, 2.06)] + [(cone(z) - .055, z) for z in (1.9, 1.7, 1.5, 1.3, 1.2)], cer, wobble=lambda a, z, r, j: r - (.012 * (.5 + .5 * math.cos(a * 22)) if j > 11 else 0), n=440)
    lathe("concha", [(cone(1.368) + .002, 1.368), (cone(1.72) + .002, 1.72)], nacarado("concha", "marea", .75))
    lathe("filtro", [(.03, 1.26), (cone(2.2) - .07, 2.2)], material("papel", "#efe3cc", .95), wobble=lambda a, z, r, j: r + (.006 * math.sin(a * 13) if j else 0)); lathe("molido", [(0, 1.80), (cone(1.82) - .072, 1.82)], material("molido", "#2a1208", .95), wobble=None)
    a = tube("asa", [(.50, 0, 1.92), (.86, 0, 1.93), (.94, 0, 1.68), (.80, 0, 1.44), (.38, 0, 1.40)], .046, cer); a.rotation_euler[2] = -.35
    tube("collar", [(.348 * math.cos(t), .348 * math.sin(t), 1.02) for t in [i / 24 * math.tau for i in range(24)]], .02, oro(), cyclic=True); shoot("goteo")


def pisapapeles():
    """Pisapapeles 60 Sur: media esfera de vidrio; debajo, el mar de nácar y el continente en oro."""
    vitrina((-1.0, -5.8, 3.5), (0, 0, .28), 92); bpy.context.scene.cycles.max_bounces = 10; paper = material("papel", "#f4efe4", .9)
    for i in range(6): box("hoja", 2.1, 1.7, .012, paper, (.02 * (i % 3), .12 + .014 * (i % 2), i * .012), turn=.12 + .02 * ((i * 7) % 5 - 2), bevel=.002)
    z = .076; slab("mar", circle(.80), [], z, .05, nacarado("mar", "marea", .62), .012); land = [(x * .0135, y * .0135) for x, y in hole(6)]; slab("tierra", land, [], z + .045, .035, oro(), .008)
    v = [(0, z + .03)] + [(.80 * r, z + .03) for r in (.5, .97)] + [(.82, z + .12)] + [(.82 * math.cos(t), z + .12 + .62 * math.sin(t)) for t in [i / 40 * math.pi / 2 for i in range(1, 40)]] + [(0, z + .74)]; lathe("domo", v, vidrio(), n=256)
    lathe("base", [(.80, z), (.85, z), (.86, z + .02), (.86, z + .10), (.835, z + .115)], material("laton", "#d9b36a", .22, metal=1)); shoot("pisapapeles")


def gafas():
    """Gafas Blanco: montura gruesa de acetato con patillas de nácar."""
    from shapely.geometry import Polygon
    vitrina((-3.6, -4.9, 3.2), (0, .55, .36), 78); ink = material("acetato", "noche", .12, coat=1.); lens = material("lente", "#0b0b16", .03, coat=1.); lens.node_tree.nodes["Principled BSDF"].inputs["Metallic"].default_value = .55
    def eye(k, sg): return [(sg * .60 + sg * (.46 * k) * math.copysign(abs(math.cos(t)) ** .72, math.cos(t)), (.36 * k) * math.copysign(abs(math.sin(t)) ** .78, math.sin(t)) + (.05 * k * math.cos(t) if True else 0)) for t in [i / 96 * math.tau for i in range(96)]]
    outer = Polygon(eye(1.26, 1)).union(Polygon(eye(1.26, -1))).union(Polygon([(-.26, .06), (.26, .06), (.26, .26), (-.26, .26)])).buffer(-.03).buffer(.06).buffer(-.03); parts = [slab("montura", list(outer.exterior.coords)[:-1], [eye(1, 1), eye(1, -1)], 0, .13, ink, .03)] + [slab("lente", eye(1.03, sg), [], .035, .03, lens, .004) for sg in (1, -1)]
    for o in parts: o.rotation_euler[0] = math.pi / 2 - .10; o.location = (0, o.location[2] * -1 + .02, .47)
    shell = nacarado("concha", "tejido", 1.1)
    for sg in (1, -1):
        o = box("patilla", .075, 1.75, .17, shell, bevel=.028); o.location = (sg * 1.10, .90, .60); o.rotation_euler = (-.075, 0, 0); o = box("punta", .075, .62, .13, ink, bevel=.03); o.location = (sg * 1.10, 1.98, .40); o.rotation_euler = (-.52, 0, 0); o = box("bisagra", .1, .16, .20, oro(), bevel=.02); o.location = (sg * 1.085, .06, .64)
    shoot("gafas")


def aretes():
    """Aretes Deshielo: un disco de nácar y, debajo, la gota."""
    vitrina((-.9, -6.2, 3.3), (0, .05, .55), 92); g = oro(); st = material("pizarra", "#3c3f44", .8); o = box("apoyo", 2.5, .5, 1.25, st, (0, .42, 0), bevel=.02); scan(st, "concrete_wall_008", .5, normal=1, colour=.7, rough=(.6, .95))
    for sg in (1, -1):
        x = sg * .52; d = slab("disco", circle(.30), [], 0, .05, nacarado("mar", "marea", 1.3), .012); d.rotation_euler = (math.pi / 2, 0, 0); d.location = (x, .13, .92); r = slab("aro", circle(.335), [circle(.296)], 0, .07, g, .012); r.rotation_euler = (math.pi / 2, 0, 0); r.location = (x, .13, .92); t = slab("tierra", [(a * .0052, b * .0052) for a, b in hole(5)], [], 0, .03, g, .006); t.rotation_euler = (math.pi / 2, 0, 0); t.location = (x, .095, .92)
        tube("gancho", [(x, .12, 1.25), (x, .16, 1.36), (x, .32, 1.36), (x, .42, 1.28)], .012, g); tube("argolla", [(x + .035 * math.cos(a), .12, .555 + .035 * math.sin(a)) for a in [i / 20 * math.tau for i in range(20)]], .010, g, cyclic=True); talla(.10, .16, .20, gema(), (x, .06, .36), (math.pi / 2, 0, 0)); tube("engaste", [(x + .104 * math.cos(a) * (1 if abs(math.cos(a)) < .8 else .96), .075, .36 + .165 * math.sin(a)) for a in [i / 36 * math.tau for i in range(36)]], .012, g, cyclic=True)
    shoot("aretes")


def tenis():
    """Tenis de patinar: lona, puntera cosida y suela de hojuelas. El costado lleva una corriente, no una marca."""
    import random
    stage("naranja", (-.7, -7.6, 3.5), (.03, .06, .34), 68, key=(-3.6, -1.2, 4.6), size=1.8, power=1.05); L0, L1 = -1.42, 1.5
    def half(x):
        k = max(0, min(1, (x + .95) / 1.6)); w = .4 + .13 * (k * k * (3 - 2 * k)) - .05 * math.exp(-((x + .15) / .4) ** 2); a = max(0, 1 - max(0, (-1.02 - x) / .4) ** 2); b = max(0, 1 - max(0, (x - .92) / .58) ** 2.3); return w * math.sqrt(a * b)
    def tall(x): t = max(0, min(1, (x + .3) / 1.45)); return .8 + .13 * math.exp(-((x + 1.35) / .3) ** 2) - .45 * (t * t * (3 - 2 * t)) ** .8 - .16 * max(0, (x - 1.1) / .4) ** 2
    def lift(x): t = max(0, min(1, (x + .5) / .62)); return .78 + .22 * t ** .7
    def shoe(name, base, ink, sole, chips, at, turn, side):
        n, m = 190, 44; v, uv = [], []
        for sg in (1, -1):
            for i in range(n + 1):
                x = L0 + (L1 - L0) * (1 - math.cos(math.pi * i / n)) / 2; w, h, top = half(x), tall(x), lift(x)
                for j in range(m + 1):
                    q = j / m * top; th = q * math.pi / 2; y = w * math.cos(th) ** .62 if th < 1.5707 else 0; z = h * math.sin(th) ** .86; lean = -.05 * (z / .9) ** 2 if x < -1 else 0; v.append((x - lean * (1 if x < -1 else 0), sg * y, .2 + z)); uv.append(((x - L0) / (L1 - L0), q))
        k = (n + 1) * (m + 1); f = [tuple(o + q for q in ((i * (m + 1) + j, (i + 1) * (m + 1) + j, (i + 1) * (m + 1) + j + 1, i * (m + 1) + j + 1)[::1 if o else -1])) for o in (0, k) for i in range(n) for j in range(m)]
        me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); u = me.uv_layers.new(name="UVMap")
        for p in me.polygons:
            p.use_smooth = True
            for li in p.loop_indices: u.data[li].uv = uv[me.loops[li].vertex_index]
        st = f'fill="none" stroke="{C["hueso"]}" stroke-width="2.2" stroke-dasharray="7 4.5"'; X = lambda x: (x - L0) / (L1 - L0) * 1000; toe = f'M{X(.72)} 400Q{X(.98)} 250 {X(.66)} 0H1000V400Z'; heel = f'M0 400H{X(-.86)}Q{X(-1.06)} 230 {X(-.98)} 60H0Z'; wave = lambda d: f'M{X(-.98)} {300 - d}C{X(-.7)} {170 - d} {X(-.5)} {190 - d} {X(-.28)} {262 - d}C{X(-.06)} {334 - d} {X(.2)} {344 - d} {X(.52)} {150 - d}'
        body = f'<rect width="1000" height="400" fill="{C.get(base, base)}"/>' + "".join(f'<path d="{wave(d)}" fill="none" stroke="{C[c]}" stroke-width="{w}" stroke-linecap="round"/>' for d, w, c in ((-26, 7, ink[2]), (0, 21, ink[0]), (22, 7, ink[1]))) + f'<path d="{toe}" fill="{C[ink[3]]}"/><path d="{heel}" fill="{C[ink[3]]}"/><path d="M{X(.7)} 392Q{X(.955)} 250 {X(.64)} 8M{X(.67)} 392Q{X(.925)} 250 {X(.61)} 8" {st}/><path d="M{X(-.84)} 392Q{X(-1.03)} 230 {X(-.95)} 66M{X(-.84)} 96Q{X(-.5)} 112 {X(-.28)} 60L{X(-.02)} 40" {st}/>'
        cl = material("lona" + name, base, .95, weave=.8, scale=60, bump=.3, image=art("t" + name, 1000, 400, body)); o = link(me, name, cl, material("forro" + name, ink[1], .95, weave=.5, scale=60)); sd = o.modifiers.new("s", "SOLIDIFY"); sd.thickness = .045; sd.offset = -1; sd.material_offset = 1; sd.material_offset_rim = 1; parts = [o]
        xs = [L0 + (L1 - L0) * (1 - math.cos(math.pi * i / 90)) / 2 for i in range(91)]; ring = [(x + (.05 if x > .9 else -.045 if x < -1.1 else 0) * min(1, abs(x - .0)), half(x) + .035) for x in xs]; ring = ring + [(x, -y) for x, y in reversed(ring[1:-1])]; rub = terrazzo("suela" + name, sole, chips, 9, .55)
        a = slab("suela", ring, [], 0, .25, rub, .03); g = slab("huella", [(x * 1.004, y * 1.012) for x, y in ring], [], -.002, .055, material("goma" + name, ink[1], .7), .015); parts += [a, g]
        # Borde acolchado: sigue la boca del zapato.
        def mouth(x, sg): th = lift(x) * math.pi / 2; return (x, sg * (half(x) * math.cos(th) ** .62 if th < 1.57 else 0), .2 + tall(x) * math.sin(th) ** .86)
        lip = [mouth(x, 1) for x in (-1.39, -1.3, -1.1, -.8, -.5, -.25, -.06, .06)] ; parts.append(tube("ribete", lip + [mouth(x, -1) for x in (.06, -.06, -.25, -.5, -.8, -1.1, -1.3)], .036, material("rib" + name, ink[3], .9, weave=.4, scale=50), cyclic=True))
        # Lengüeta y cordones.
        w_, g_ = 14, 26; tv = [((.52 - .86 * j / g_), (i / w_ - .5) * (.36 + .14 * j / g_), .2 + tall(.52 - .86 * j / g_) * (1 if j < 12 else 1) + .035 + .2 * max(0, (j - 14) / 12) ** 1.2 - .5 * ((i / w_ - .5) ** 2) * (.3 + .1 * j / g_)) for j in range(g_ + 1) for i in range(w_ + 1)]; tm = bpy.data.meshes.new("l"); tm.from_pydata(tv, [], [(j * (w_ + 1) + i, j * (w_ + 1) + i + 1, (j + 1) * (w_ + 1) + i + 1, (j + 1) * (w_ + 1) + i) for j in range(g_) for i in range(w_)]); [setattr(p, "use_smooth", True) for p in tm.polygons]; tg = link(tm, "lengüeta", material("len" + name, ink[1], .95, weave=.6, scale=60)); q = tg.modifiers.new("s", "SOLIDIFY"); q.thickness = .05; q.offset = 0; q = tg.modifiers.new("b", "BEVEL"); q.width = .02; q.segments = 3; parts.append(tg)
        cord = material("cordon" + name, "hueso", .9, weave=.6, scale=90); eye = material("ojal" + name, "#d9dde2", .25, metal=1); rows = [.5 - .125 * i for i in range(6)]
        def on(x, y): z = tall(x); w = half(x) or .1; c_ = max(0, 1 - (abs(y) / w) ** (1 / .62 * 1.0)); return .2 + z * (c_ ** .43 if c_ else 0) + .055
        for i, x in enumerate(rows):
            r_ = .15 + .012 * i; za, zc = on(x, r_), on(x, 0) + .02 + .012 * i; parts.append(tube("cordon", [(x, -r_ - .03, za - .02), (x + .004, -r_ * .6, (za + zc) / 2 + .02), (x + .006, 0, zc + .012), (x + .004, r_ * .6, (za + zc) / 2 + .02), (x, r_ + .03, za - .02)], .026, cord))
            if i < 5: x2 = rows[i + 1]; z2 = on(x2, r_); [parts.append(tube("cruce", [(x, -sg * r_, za - .01), ((x + x2) / 2, 0, zc + .004), (x2, sg * r_, z2 - .01)], .022, cord)) for sg in (1, -1)]
        x = rows[-1]; zc = on(x, 0) + .1
        for sg in (1, -1): parts.append(tube("lazo", [(x, 0, zc), (x + .1, sg * .2, zc + .05), (x + .2, sg * .42, zc - .13), (x + .3, sg * .36, zc - .2), (x + .16, sg * .16, zc - .02), (x, 0, zc)], .023, cord)); parts.append(tube("punta", [(x, 0, zc), (x + .16, sg * .1, zc + .0), (x + .34, sg * .24, zc - .2), (x + .4, sg * .5, zc - .42)], .021, cord))
        e = bpy.data.objects.new("par", None); bpy.context.scene.collection.objects.link(e)
        for o_ in parts: o_.parent = e
        e.location = at; e.rotation_euler = turn; return e
    shoe("izq", "noche", ("rosa", "turquesa", "amarillo", "violeta"), "#f4efe4", ("turquesa", "rosa", "noche", "amarillo", "naranja"), (-.42, -.62, 0), (0, 0, .16), 1)
    shoe("der", "noche", ("rosa", "turquesa", "amarillo", "violeta"), "#f4efe4", ("turquesa", "rosa", "noche", "amarillo", "naranja"), (.5, .82, 0), (0, 0, -.42), -1); shoot("tenis")


def fantasma():
    """Un pingüino que ya no está: alas de plumas, aureola y manchas, como las camisetas de banda de 2006."""
    import random; r = random.Random(6); o = ""
    for col, dx, dy in ((C["rosa"], -.9, .5), (C["turquesa"], .9, -.4), ("#f7f4ea", 0, 0)):
        g = ""
        for sg in (1, -1):
            for row, (n, L, w) in enumerate(((9, 33, 3.3), (8, 24, 3), (6, 15, 2.6))):
                for i in range(n):
                    a = math.radians(-58 + i * (108 / n) + row * 4); x, y = 50 + sg * (8.5 + i * .25), 35 + i * 1.15 + row * .8; l = L * (1 - .52 * (i / n) ** 1.5); x2, y2 = x + sg * l * math.cos(a), y + l * math.sin(a) * .82; nx, ny = sg * (y2 - y) / l * w * .5, -sg * (x2 - x) / l * w * .5; tone = "" if (i + row) % 2 else ' opacity=".82"'; g += f'<path{tone} d="M{x:.1f} {y:.1f}Q{(x + x2) / 2 + nx:.1f} {(y + y2) / 2 + ny - 3:.1f} {x2:.1f} {y2:.1f}Q{(x + x2) / 2 - nx:.1f} {(y + y2) / 2 - ny - 1:.1f} {x:.1f} {y + 1.2:.1f}Z"/>'
        g += '<path d="M50 17C43.5 17 40.5 22 40.5 28C38 34 36.5 42 37.5 51C38.4 60 41 66 40 74L43.6 70.5L46.4 76L50 71.2L53.6 76L56.4 70.5L60 74C59 66 61.6 60 62.5 51C63.5 42 62 34 59.5 28C59.5 22 56.5 17 50 17Z"/><ellipse cx="50" cy="11.4" rx="9.5" ry="2.5" fill="none" stroke="currentColor" stroke-width="1.3"/>'
        for _ in range(46): x, y, q = r.gauss(50, 24), r.gauss(46, 20), r.random() ** 3 * .9 + .12; g += f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{q:.2f}"/>'
        r.seed(6); o += f'<g transform="translate({dx} {dy})" fill="{col}" color="{col}"{"" if dx == 0 else " opacity=%s.9%s" % (chr(34), chr(34))}>{g}</g>'
    x_ = lambda x: f'<path d="M{x - 1.5} 24.3l3 3m0-3l-3 3" stroke="#15151c" stroke-width="1" stroke-linecap="round"/>'
    return o + '<path d="M50 34C44.6 34 42.6 41 42.8 50C43 57 45 62 50 66C55 62 57 57 57.2 50C57.4 41 55.4 34 50 34Z" fill="#15151c"/><path d="M50 41c-2.4-3.4-6-.6-4.2 2.6c1 1.8 3 3 4.2 4.6c1.2-1.6 3.2-2.8 4.2-4.6c1.8-3.2-1.8-6-4.2-2.6Z" fill="#e4154c"/>' + x_(46.6) + x_(53.4) + '<path d="M48 28.6h4l-2 3.4Z" fill="#f26a1b"/>'


def sudadera():
    from shapely.geometry import Polygon
    stage("rosa", (0, -1.5, 8.6), (0, .22, 0), 64, sweep=False, key=(-4.4, 2.4, 2.9), power=1.35, size=1.5)
    half = [(0, -1.5), (.95, -1.5), (1.0, -1.3), (.99, -.4), (.98, .3), (1.5, -.95), (1.6, -1.12), (1.98, -.96), (1.92, -.78), (1.5, .72), (1.24, 1.16), (.86, 1.34), (.66, 1.42), (.72, 1.75), (.64, 2.1), (.4, 2.36), (.16, 2.45), (0, 2.46)]; o = half + [(-x, y) for x, y in reversed(half[1:-1])]
    face = Polygon([(.42 * math.cos(a) * (1 - .12 * math.sin(a)), 1.76 + (.5 if math.sin(a) > 0 else .47) * math.sin(a)) for a in (i / 70 * 2 * math.pi for i in range(70))]); none = Polygon([(9, 9), (9.1, 9), (9, 9.1)])
    ink, st = "#15151c", 'fill="none" stroke="#4a4a58" stroke-width=".32"'; Y = lambda y: (2.6 - y) / 4.2 * 100; X = lambda x: (x + 2.1) / 4.2 * 100; rib = lambda x0, y0, x1, y1, n, dx, dy: "".join(f'<path d="M{x0 + (x1 - x0) * i / n:.2f} {y0 + (y1 - y0) * i / n:.2f}l{dx} {dy}" stroke="#2f2f3b" stroke-width=".42"/>' for i in range(n + 1))
    body = rib(X(-.98), Y(-1.3), X(.98), Y(-1.3), 58, 0, 5) + "".join(rib(X(s * 1.53), Y(-.9), X(s * 1.95), Y(-.76), 14, s * 1.8, 4.6) for s in (1, -1)) + f'<path d="M{X(-1)} {Y(-1.3)}H{X(1)}M{X(-.52)} {Y(-1.27)}L{X(-.56)} {Y(-.92)}L{X(-.36)} {Y(-.62)}H{X(.36)}L{X(.56)} {Y(-.92)}L{X(.52)} {Y(-1.27)}M{X(.98)} {Y(.3)}Q{X(1.0)} {Y(.9)} {X(.86)} {Y(1.34)}M{X(-.98)} {Y(.3)}Q{X(-1.0)} {Y(.9)} {X(-.86)} {Y(1.34)}" {st}/>'
    body += f'<g transform="translate({X(-.94)} {Y(1.16)}) scale(.448)">{fantasma()}</g>' + words("MUERTO DE FRÍO", X(-.8), Y(-.43), 4.3, "#f7f4ea", 900) + words("gracias por preguntar", X(-.42), Y(-.55), 2.0, C["rosa"], 600)
    m = material("felpa", ink, .98, sheen=.35, weave=.5, scale=180, image=art("sud", 100, 100, body, px=4096)); cloth("sudadera", o, (face, none), .042, m, (-2.1, -1.6, 4.2, 4.2), frames=(9, 30), puff=2.4, folds=.04, seed=5, open_edges=((-1.1, -1.6, 1.1, -1.45), (1.4, -1.3, 2.1, -.9), (-2.1, -1.3, -1.4, -.9)))
    cord = material("cordon", "hueso", .9, weave=.5, scale=90)
    for sg in (1, -1):
        q = tube("cordon", [(sg * .2, 1.33, .21), (sg * .215, 1.2, .22), (sg * .23, 1.0, .19), (sg * (.2 + .05 * (sg > 0)), .74, .19), (sg * .24, .56 - .08 * (sg > 0), .185)], .017, cord)
        lathe("ojal", [(.018, .02), (.04, .02), (.045, 0)], material("ojal", "#cfd3da", .25, metal=1), n=40, at=(sg * .2, 1.335, .2)); y = .56 - .08 * (sg > 0); tube("punta", [(sg * .24, y, .185), (sg * .243, y - .1, .182)], .022, material("herrete", "#cfd3da", .3, metal=1))
    shoot("sudadera")


def noche():
    """Camiseta con una obra 4D hecha de puntos de luz. La imagen es la de la galería."""
    import base64, io; from PIL import Image
    src_ = next(p for p in (Path("/tmp/claude-0/noche.png"), Path("/tmp/claude-0/cov/mar-gerlache.png"), ROOT / "public/studio/galeria/mar-gerlache.webp") if p.exists()); i = Image.open(src_).convert("RGB"); k = min(i.size); i = i.crop((int(i.width * .04), int(i.height * .14), int(i.width * .96), i.height)); i = i.resize((1500, round(1500 * i.height / i.width))); b = io.BytesIO(); i.save(b, "PNG")
    body = f'<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".16" stop-color="#fff"/></linearGradient></defs><image x="4" y="0" width="92" height="86" xlink:href="data:image/png;base64,{base64.b64encode(b.getvalue()).decode()}" xmlns:xlink="http://www.w3.org/1999/xlink"/>' + words("Seis meses de noche.", 5, 92, 7, "#f1edff", 700) + words("Y tú con sueño.", 5, 98, 4.6, C["aurora"], 500); tee("noche", "aurora", "#07070c", body, 12)


def kril():
    """Kril de escritorio: resina translúcida, ojos negros y puntos que brillan, como el de verdad."""
    s = stage("turquesa", (-.3, -7.2, 2.1), (-.2, 0, 1.15), 62, key=(-3.2, 1.8, 4.4), power=1.0, size=1.6)
    def gel(name, c, a=.86, rough=.16): m = material(name, c, rough, coat=.6); b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Transmission Weight"].default_value = a; b.inputs["IOR"].default_value = 1.33; b.inputs["Subsurface Weight"].default_value = .2; b.inputs["Emission Color"].default_value = rgb(c); b.inputs["Emission Strength"].default_value = .1; return m
    body, soft, deep = gel("cuerpo", "#ff9c86"), gel("patas", "#ffb7a2", .6, .25), gel("rojo", "#e5442f", .5, .3); s.cycles.max_bounces = 12; s.cycles.transmission_bounces = 10; ink = material("ojo", "#08080c", .08, coat=1)
    # Espina: cabeza a la izquierda, cola que cae a la derecha.
    P = [(-1.28, 1.62), (-.95, 1.72), (-.5, 1.78), (0, 1.74), (.45, 1.6), (.85, 1.34), (1.12, .98), (1.22, .62)]; c = bpy.data.curves.new("e", "CURVE")
    def at(t): q = t * (len(P) - 1); i = min(len(P) - 2, int(q)); f = q - i; g = lambda k: Vector(P[max(0, min(len(P) - 1, k))]); a, b_, c_, d = g(i - 1), g(i), g(i + 1), g(i + 2); return .5 * ((2 * b_) + (c_ - a) * f + (2 * a - 5 * b_ + 4 * c_ - d) * f * f + (3 * b_ - a - 3 * c_ + d) * f ** 3)
    def frame(t): p, q = at(max(0, t - .01)), at(min(1, t + .01)); d = (q - p).normalized(); return at(t), d, Vector((-d.y, d.x))
    rad = lambda t: (.05 + .27 * min(1, t / .2) ** .6) if t < .2 else .32 - .02 * (t - .2) / .2 if t < .42 else .3 * (1 - (t - .42) / .66) ** .8 + .02
    def seg(t0, t1, k, mat, n=64, m=26):
        v = []
        for i in range(m + 1):
            f = i / m; t = t0 + (t1 - t0) * f; p, d, u = frame(t); R = rad(t) * k * (1 + .07 * math.sin(math.pi * f)) * (min(1, f / .06) ** .5 if f < .06 else min(1, (1 - f) / .06) ** .5 if f > .94 else 1)
            for j in range(n): a = 2 * math.pi * j / n; v.append((p.x + u.x * R * math.sin(a), .74 * R * math.cos(a), p.y + u.y * R * math.sin(a)))
        me = bpy.data.meshes.new("anillo"); me.from_pydata(v, [], [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(m) for j in range(n)] + [tuple(range(n))[::-1], tuple(range(m * n, m * n + n))]); [setattr(p, "use_smooth", True) for p in me.polygons]; return link(me, "anillo", mat)
    seg(.0, .42, 1, body, m=50); cuts = [.41, .51, .605, .695, .78, .86, .955]
    for a, b in zip(cuts, cuts[1:]): seg(a, b + .012, 1.0, body)
    seg(.1, .38, .42, deep)                                                       # estómago
    tube("tripa", [(at(t).x, 0, at(t).y + .02) for t in (.36, .5, .65, .8, .93)], .03, deep)
    p, d, u = frame(.965)
    for k in (-.5, -.2, .2, .5):                                                  # abanico de la cola
        a = Vector((d.x * math.cos(k) - d.y * math.sin(k), d.x * math.sin(k) + d.y * math.cos(k))); tip = p + a * .42; o = tube("cola", [(p.x, k * .1, p.y), ((p.x + tip.x) / 2, k * .22, (p.y + tip.y) / 2), (tip.x, k * .34, tip.y)], .045, soft); o.data.bevel_factor_mapping_end = "SPLINE"; [setattr(q, "radius", r) for q, r in zip(o.data.splines[0].bezier_points, (.7, 1.5, .35))]
    glow = bpy.data.materials.new("luz"); glow.use_nodes = True; g = glow.node_tree.nodes["Principled BSDF"]; g.inputs["Emission Color"].default_value = (.1, .75, 1, 1); g.inputs["Emission Strength"].default_value = 1.6
    def ball(p, r, m): bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=r, location=p); o = bpy.context.object; o.data.materials.append(m); [setattr(q, "use_smooth", True) for q in o.data.polygons]; return o
    for sg in (1, -1):
        h = at(.05); ball((h.x + .02, sg * .2, h.y + .06), .112, ink)
        for k, (dx, dz, L) in enumerate(((-.5, .5, 1), (-.62, .22, 1))): tube("antena", [(h.x - .06, sg * .07, h.y - .02), (h.x - .3, sg * .14, h.y + .05 + .08 * k), (h.x + dx, sg * .26, h.y + dz * .8), (h.x + dx + .25 - .5 * k, sg * .4, h.y + dz + .22)], .013, soft)
        for i in range(8):                                                        # canasta de patas
            t = .1 + i * .036; b = at(t); r_ = rad(t); q = tube("pata", [(b.x, sg * .12, b.y - r_ * .8), (b.x - .13, sg * .23, b.y - r_ - .22), (b.x - .02 - .02 * i, sg * .15, b.y - r_ - .47 + .012 * i)], .018, soft); [setattr(z, "radius", w) for z, w in zip(q.data.splines[0].bezier_points, (1.4, 1, .4))]
        for i in range(5):                                                        # patas nadadoras
            t = .46 + i * .092; b, d, u = frame(t); r_ = rad(t); f = Vector((-u.x, -u.y)); q = tube("aleta", [(b.x + f.x * r_ * .8, sg * .09, b.y + f.y * r_ * .8), (b.x + f.x * (r_ + .14) - d.x * .06, sg * .15, b.y + f.y * (r_ + .14) - d.y * .06), (b.x + f.x * (r_ + .3) + d.x * .03, sg * .13, b.y + f.y * (r_ + .3) + d.y * .03)], .042, soft); [setattr(z, "radius", w) for z, w in zip(q.data.splines[0].bezier_points, (.8, 1.3, .4))]; ball((b.x + f.x * r_ * .97, sg * .045, b.y + f.y * r_ * .97), .03, glow)
    slab("base", circle(.62), [], 0, .17, terrazzo("base", "noche", ("naranja", "rosa", "turquesa", "amarillo", "#ffffff"), 11), .035); lathe("vara", [(.022, 0), (.022, 1.36)], material("laton", "#d9b36a", .25, metal=1), n=40, at=(0, 0, .15)); shoot("kril")


def tope():
    """Tope de puerta: la punta se ve; lo que sostiene va debajo."""
    import random; r = random.Random(11); stage("amarillo", (-3.5, -5.6, 2.5), (0, .1, .6), 62, key=(-4, -1.4, 3.8), power=1.05, size=1.7)
    door = material("puerta", "azul", .5, coat=.25); d = box("puerta", .24, 4.2, 7, door, (.55, 1.5, .34), bevel=.02)
    bm = bmesh.new()
    for _ in range(64):
        x = r.uniform(-1.2, 1.3); top = .1 + .78 * max(0, min(1, (.3 - x) / .85)) ** .8 if x > -.55 else .88 + .5 * (1 - abs(x + .85) / .4 if abs(x + .85) < .4 else 0); w = .62 * (1 - .35 * abs(x) / 1.3); bm.verts.new((x, r.uniform(-w, w) * (1 - .4 * (r.random() > .5)), 0 if r.random() < .4 else top * r.uniform(.72, 1)))
    for x, y, z in ((-.86, .05, 1.46), (1.42, -.4, .03), (1.42, .4, .03), (1.3, .3, .14), (1.3, -.3, .14)): bm.verts.new((x, y, z))
    bmesh.ops.convex_hull(bm, input=bm.verts); [bm.verts.remove(v) for v in [v for v in bm.verts if not v.link_faces]]; me = bpy.data.meshes.new("tope"); bm.to_mesh(me); bm.free(); o = link(me, "tope", terrazzo("tope", "#f3f8fb", ("azul", "turquesa", "hielo", "noche", "aurora"), 8, .38)); b = o.modifiers.new("b", "BEVEL"); b.width = .022; b.segments = 3; b.angle_limit = .2; o.location = (0, -.1, 0); shoot("tope")



if __name__ == "__main__":
    for k in [a for a in sys.argv[1:] if a[0] != "-" and not a.endswith(".glb")] or ["camiseta", "taza", "botella", "gorro", "bolsa", "libretas", "pines", "afiches", "frase", "nacar", "carro", "bandeja", "reloj", "tempano", "pinguinos", "rov", "tablas", "snowboard", "manga", "correa", "radio", "paraguas", "vela", "tarjeta", "tarjetas", "tarjetas_dos", "reverso", "pago", "moneda", "acero", "caja", "tenis", "sudadera", "noche", "kril", "tope", "anillo", "collar", "buzo", "goteo", "pisapapeles", "gafas", "aretes"]: globals()[k]()
