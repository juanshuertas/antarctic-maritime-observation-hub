# SPDX-License-Identifier: AGPL-3.0-or-later
"""Joyas, reloj y pines de OLEA. Gemas talladas por facetas, engastes y pavé pequeño, con datos reales en la forma."""
import gzip, json, math, random
import bpy, bmesh, numpy as np
from mathutils import Matrix, Vector, noise
from shapely import contains_xy
from shapely.geometry import LineString, Polygon
import merch as M
import digitos
from merch import C, art, concha, link, lathe, material, nacarado, rgb, scan, tube, words, hole, circle, box

DATA = M.ROOT / "public/data/science"; TAU = math.tau


def slab(name, pts, holes, z, h, mat, bevel=.02):
    """Como merch.slab, pero en malla y con la altura ya puesta: se puede mover sin perderla."""
    o = M.slab(name, pts, holes, z, h, mat, bevel); o.data.bevel_resolution = 3; bpy.context.view_layer.update(); me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); me.transform(Matrix.Translation((0, 0, z + h / 2))); c = o.data; bpy.data.objects.remove(o); bpy.data.curves.remove(c)
    if not me.materials: me.materials.append(mat)
    return link(me, name)


# ---------- materiales ----------
def metal(name="oro", color="#f6cd84", rough=.08, raya=0.):
    """Metal pulido: refleja nítido; `raya` le da cepillado fino."""
    m = bpy.data.materials.new(name); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; b = n["Principled BSDF"]; b.inputs["Base Color"].default_value = rgb(color); b.inputs["Metallic"].default_value = 1; co = n.new("ShaderNodeTexCoord"); z = n.new("ShaderNodeTexNoise"); z.inputs["Scale"].default_value = 60; z.inputs["Detail"].default_value = 4; mp = n.new("ShaderNodeMapping"); l.new(co.outputs["Object"], mp.inputs[0]); l.new(mp.outputs[0], z.inputs["Vector"]); k = n.new("ShaderNodeMapRange"); k.inputs[3].default_value = rough * .8; k.inputs[4].default_value = rough * 1.35; l.new(z.outputs[0], k.inputs[0]); l.new(k.outputs[0], b.inputs["Roughness"])
    if raya: mp.inputs["Scale"].default_value = (1, 40, 1); u = n.new("ShaderNodeBump"); u.inputs["Strength"].default_value = raya; u.inputs["Distance"].default_value = .002; l.new(z.outputs[0], u.inputs["Height"]); l.new(u.outputs[0], b.inputs["Normal"])
    return m


def piedra_fina(name, tint=(1, 1, 1), ior=2.2, fuego=.03, cuerpo=0., brillo=.06):
    """Gema facetada: refracción separada en tres colores, que es lo que da el fuego, y sombra clara."""
    m = bpy.data.materials.new(name); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; n.remove(n["Principled BSDF"]); parts = []
    for i in range(3):
        q = n.new("ShaderNodeBsdfRefraction"); q.inputs["Color"].default_value = (*[tint[j] if j == i else 0 for j in range(3)], 1); q.inputs["IOR"].default_value = ior + (i - 1) * fuego; q.inputs["Roughness"].default_value = 0; parts.append(q)
    a1, a2 = n.new("ShaderNodeAddShader"), n.new("ShaderNodeAddShader"); l.new(parts[0].outputs[0], a1.inputs[0]); l.new(parts[1].outputs[0], a1.inputs[1]); l.new(a1.outputs[0], a2.inputs[0]); l.new(parts[2].outputs[0], a2.inputs[1]); g = n.new("ShaderNodeBsdfGlossy"); g.inputs["Roughness"].default_value = 0; fr = n.new("ShaderNodeFresnel"); fr.inputs["IOR"].default_value = ior; mx = n.new("ShaderNodeMixShader"); mm = n.new("ShaderNodeMath"); mm.operation = "MAXIMUM"; mm.inputs[1].default_value = brillo; l.new(fr.outputs[0], mm.inputs[0]); l.new(mm.outputs[0], mx.inputs[0]); l.new(a2.outputs[0], mx.inputs[1]); l.new(g.outputs[0], mx.inputs[2]); lp, tr, s = n.new("ShaderNodeLightPath"), n.new("ShaderNodeBsdfTransparent"), n.new("ShaderNodeMixShader"); tr.inputs[0].default_value = (*[.35 + .65 * t for t in tint], 1); l.new(lp.outputs["Is Shadow Ray"], s.inputs[0]); l.new(mx.outputs[0], s.inputs[1]); l.new(tr.outputs[0], s.inputs[2]); l.new(s.outputs[0], n["Material Output"].inputs[0])
    if cuerpo: v = n.new("ShaderNodeVolumeAbsorption"); v.inputs["Color"].default_value = (*tint, 1); v.inputs["Density"].default_value = cuerpo; l.new(v.outputs[0], n["Material Output"].inputs["Volume"])
    return m


diamante = lambda: piedra_fina("diamante", (1, 1, 1), 2.35, .035, brillo=.34)
esmeralda = lambda d=3.2: piedra_fina("esmeralda", (.03, .60, .30), 1.58, .008, d)
zafiro = lambda: piedra_fina("zafiro", (.04, .12, .62), 1.77, .02, brillo=.14)


# ---------- tallas ----------
def casco(pts, name="gema"):
    bm = bmesh.new(); [bm.verts.new(p) for p in pts]; bmesh.ops.convex_hull(bm, input=bm.verts); [bm.verts.remove(v) for v in [v for v in bm.verts if not v.link_faces]]; bmesh.ops.dissolve_limit(bm, angle_limit=.004, verts=bm.verts, edges=bm.edges); me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); return me


def brillante():
    """Talla redonda de 57 facetas, radio 1."""
    p = []
    for i in range(8): a = i * TAU / 8; p += [(.55 * math.cos(a), .55 * math.sin(a), .34)]; a += TAU / 16; p += [(.79 * math.cos(a), .79 * math.sin(a), .215)]
    for i in range(16): a = i * TAU / 16; p += [(math.cos(a), math.sin(a), z) for z in (.03, -.03)]
    for i in range(8): a = (i + .5) * TAU / 8; p += [(.42 * math.cos(a), .42 * math.sin(a), -.56)]
    return casco(p + [(0, 0, -.87)])


def talla_libre(outline, alto=.55, name="gema"):
    """Talla mixta para cualquier contorno convexo: mesa, dos escalones, filetín y culata."""
    o = np.array(outline, float); c = o.mean(0); o = o - c; mid = (o + np.roll(o, -1, 0)) / 2; p = []
    for q, k, z in ((o, .56, .30), (mid, .82, .20), (o, 1, .025), (o, 1, -.025), (mid, .74, -.32), (o, .44, -.62), (mid, .10, -.86)): p += [(x * k, y * k, z * alto) for x, y in q]
    return casco(p, name)


gota = lambda w, h, n=20: [(w * 1.12 * math.sin(t) * abs(math.sin(t / 2)) ** .72, h * math.cos(t) * .5) for t in (i / n * TAU for i in range(n))]


def poner(me, mat, at, scale=1., normal=(0, 0, 1), giro=0., name="gema"):
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    if not me.materials: me.materials.append(mat)
    o.location = at; o.scale = (scale,) * 3 if not isinstance(scale, tuple) else scale; o.rotation_mode = "QUATERNION"; q = Vector((0, 0, 1)).rotation_difference(Vector(normal).normalized()); o.rotation_quaternion = q @ Matrix.Rotation(giro, 4, "Z").to_quaternion(); return o


class Pave:
    """Brillantes pequeños con cuatro granos de metal cada uno."""
    def __init__(self, gem, met):
        self.g, self.m, self.gm = brillante(), met, gem; bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=1); o = bpy.context.object; self.b = o.data; [setattr(p, "use_smooth", True) for p in self.b.polygons]; bpy.data.objects.remove(o); self.r = random.Random(4)
    def piedra(self, at, r, normal=(0, 0, 1), granos=4, hondo=.12, giro=None):
        n = Vector(normal).normalized(); at = Vector(at); poner(self.g, self.gm, at + n * r * hondo, r, n, self.r.random() * TAU); q = n.to_track_quat("Z", "Y"); g = self.r.random() * .3 if giro is None else giro
        for i in range(granos): a = TAU * (i + .5) / granos + g; poner(self.b, self.m, at + q @ Vector((math.cos(a) * r * 1.02, math.sin(a) * r * 1.02, r * .20)), r * .17, name="grano")
    def fila(self, pts, normals, r, paso=2.14):
        """Piedras a distancia pareja sobre una línea."""
        P = np.array(pts, float); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; n = int(d[-1] / (paso * r)); N = np.array(normals, float)
        for i in range(n + 1):
            s = (i + .5) / (n + 1) * d[-1]; self.piedra([np.interp(s, d, P[:, j]) for j in range(3)], r, [np.interp(s, d, N[:, j]) for j in range(3)])
    def llenar(self, poly, r, z, borde=1.12):
        """Relleno en panal dentro de un contorno plano."""
        inn = poly.buffer(-r * borde); x0, y0, x1, y1 = poly.bounds; j = 0; y = y0; out = []
        while y < y1:
            x = x0 + (j % 2) * r * 1.07
            while x < x1:
                if contains_xy(inn, x, y): self.piedra((x, y, z), r, granos=3); out.append((x, y))
                x += r * 2.14
            y += r * 1.86; j += 1
        return out


def rejilla(name, v, n, k, mat, cierra=True):
    f = [(i * k + j, ((i + 1) % n) * k + j, ((i + 1) % n) * k + (j + 1) % k, i * k + (j + 1) % k) for i in range(n if cierra else n - 1) for j in range(k)]; me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); [setattr(p, "use_smooth", True) for p in me.polygons]; return link(me, name, mat)


def joyero(eye, look, lens=100, tono="#8f8a83"):
    """Vitrina con más contraste: lo que se ve en una joya es el estudio reflejado."""
    M.vitrina(eye, look, lens); M.REBOTES = 14
    for x, y, z, w, h, e, t in ((-2.6, -1.2, 3.6, .5, 3.2, 90, (1, .97, .93)), (2.4, -2.6, 3.0, .35, 2.6, 60, (.9, .95, 1)), (0, 2.6, 4.2, 3.0, .4, 70, (1, 1, 1))):
        a = bpy.data.objects.new("tira", bpy.data.lights.new("tira", "AREA")); bpy.context.scene.collection.objects.link(a); a.data.shape = "RECTANGLE"; a.data.size, a.data.size_y = w, h; a.data.energy = e; a.data.color = t; a.location = (x, y, z); a.rotation_euler = (Vector(look) - Vector((x, y, z))).to_track_quat("-Z", "Y").to_euler()


def borde_polar(n=720, suave=9):
    """Radio de la costa antártica por ángulo, normalizado a la media."""
    P = hole(6); a = np.array([math.atan2(y, x) for x, y in P]); r = np.hypot(*np.array(P).T); o = np.argsort(a); w = np.interp(np.linspace(-math.pi, math.pi, n, endpoint=False), a[o], r[o], period=TAU); w = w / w.mean(); k = np.ones(suave) / suave; return np.convolve(np.r_[w[-suave:], w, w[:suave]], k, "same")[suave:-suave]


# ---------- piezas ----------
def anillo():
    """Anillo Borde: la costa separa el oro pulido del mar martillado. Esmeralda en ocho garras."""
    joyero((-5.3, -3.0, 4.0), (0, 0, 1.04), 94); g, d = metal(), diamante(); sea = metal("mar", "#e6b56b", .2); nt = sea.node_tree; b = nt.nodes["Principled BSDF"]; v_ = nt.nodes.new("ShaderNodeTexVoronoi"); v_.inputs["Scale"].default_value = 17; co = nt.nodes.new("ShaderNodeTexCoord"); u = nt.nodes.new("ShaderNodeBump"); u.inputs["Strength"].default_value = .6; u.inputs["Distance"].default_value = .02; nt.links.new(co.outputs["Object"], v_.inputs["Vector"]); nt.links.new(v_.outputs[0], u.inputs["Height"]); nt.links.new(u.outputs[0], b.inputs["Normal"])
    n, k = 1080, 60; coast = borde_polar(n, 11); R0 = .80; v, tag = [], []; W = lambda a: .150 + .055 * max(0, math.sin(a)) ** 4
    for i in range(n):
        a = i / n * TAU; w = W(a); edge = (coast[i] - 1) * 1.25 * w
        for j in range(k):
            t = j / k * TAU; c, s = math.cos(t), math.sin(t); y = w * abs(s) ** .55 * (1 if s > 0 else -1); outer = c > 0; h = .055 * abs(c) ** .5 * (1 if outer else -.8); rise = 0
            if outer: rise = .034 * 1 / (1 + math.exp(-(edge - y) / .006)) * min(1, abs(c) * 3)
            r = R0 + h + rise; v.append((r * math.cos(a), y, .86 + r * math.sin(a))); tag.append(outer and y > edge)
    o = rejilla("aro", v, n, k, g); o.data.materials.append(sea)
    for p in o.data.polygons: p.material_index = 1 if all(tag[q] for q in p.vertices) else 0
    # Pavé que baja por los hombros, del lado del mar.
    pv = Pave(d, g)
    for sg in (1, -1):
        L, N = [], []
        for q in range(60): a = math.pi / 2 + sg * (.36 + q / 59 * .86); e = (coast[int(a / TAU * n) % n] - 1) * 1.25 * W(a); y = (e + W(a)) / 2 + .012; rr = R0 + .058; L.append((rr * math.cos(a), y, .86 + rr * math.sin(a))); N.append((math.cos(a), .12, math.sin(a)))
        pv.fila(L, N, .034)
    # Cesta y esmeralda de ocho lados.
    e = M.talla(.36, .27, .42, esmeralda(1.2), (0, 0, 2.02)); [setattr(p, "use_smooth", False) for p in e.data.polygons]; oct_ = lambda kx, ky, z: [(kx * x, ky * y, z) for x, y in ((1, -.66), (1, .66), (.78, 1), (-.78, 1), (-1, .66), (-1, -.66), (-.78, -1), (.78, -1))]
    recta = lambda pts, r, m=g: [tube("riel", [p, tuple((np.array(p) + q) / 2), q], r, m) for p, q in zip(pts, pts[1:] + pts[:1])]
    recta(oct_(.325, .235, 1.925), .017); recta(oct_(.235, .165, 1.76), .015)
    for x, y in ((1, .60), (.74, 1), (-.74, 1), (-1, .60), (-1, -.60), (-.74, -1), (.74, -1), (1, -.60)): tube("garra", [(x * .15, y * .10, 1.66), (x * .245, y * .172, 1.77), (x * .338, y * .248, 1.93), (x * .362, y * .272, 2.035), (x * .335, y * .250, 2.085)], .0165, g); poner(pv.b, g, (x * .332, y * .247, 2.086), .021)
    M.shoot("anillo")


def cadena(path, met, L=.050, w=.027, r=.0085):
    """Eslabones ovalados que de verdad se cruzan."""
    P = np.array(path, float); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; step = 2 * L - 3.2 * r; n = int(d[-1] / step); at = lambda s: Vector([np.interp(s, d, P[:, j]) for j in range(3)]); base = tube("eslabon", [(L * math.cos(t), w * math.sin(t), 0) for t in (i / 12 * TAU for i in range(12))], r, met, cyclic=True); base.data.resolution_u = 6; base.data.bevel_resolution = 4; r_ = random.Random(2)
    for i in range(n):
        s = (i + .5) * step; t = (at(min(d[-1], s + .01)) - at(max(0, s - .01))).normalized(); o = base if i == 0 else base.copy()
        if i: bpy.context.scene.collection.objects.link(o)
        o.location = at(s) + Vector((0, 0, w * .75)); side = Vector((0, 0, 1)).cross(t).normalized(); up = t.cross(side); a = math.radians(38 if i % 2 else -38) + r_.uniform(-.12, .12); y = side * math.cos(a) + up * math.sin(a); o.matrix_world = Matrix.Translation(o.location) @ Matrix((t, y, t.cross(y))).transposed().to_4x4()


def collar():
    """Dije La O: disco cepillado con el vacío del continente, halo de pavé y una gota de esmeralda."""
    joyero((-.9, -5.2, 5.6), (.02, .02, .05), 98); g, d = metal(), diamante(); br = metal("cepillado", "#eec07a", .2, .5); land = Polygon([(x * .0142, y * .0142) for x, y in hole(6)]); c = Vector((0, .34, 0))
    o = slab("dije", circle(.70), [list(land.exterior.coords)[:-1]], .05, .075, br, .016); o.location = c; ring = slab("cerco", circle(.80), [circle(.695)], .04, .10, g, .02); ring.location = c; pv = Pave(d, g); pv.fila([(c.x + .748 * math.cos(a), c.y + .748 * math.sin(a), .138) for a in np.linspace(0, TAU, 200)], [(0, 0, 1)] * 200, .037, 2.1)
    rim = list(land.exterior.coords)[:-1:3]; tube("filo", [(c.x + x, c.y + y, .128) for x, y in rim], .012, g, cyclic=True)
    q = gota(.215, .60); e = poner(talla_libre(q, .34), esmeralda(1.6), (.0, -.90, .17)); tube("bisel", [(x * 1.03, -.90 + (y - np.mean([b for _, b in q])) * 1.03, .165) for x, y in q], .021, g, cyclic=True); tube("asa", [(.0 + .042 * math.cos(a), -.535 + .062 * math.sin(a), .12 + .02 * math.cos(a)) for a in (i / 12 * TAU for i in range(12))], .013, g, cyclic=True)
    tube("bail", [(.0 + .055 * math.cos(a), 1.20 + .085 * math.sin(a), .10) for a in (i / 12 * TAU for i in range(12))], .017, g, cyclic=True)
    for sg in (1, -1): t = np.linspace(0, 1, 90); cadena([(sg * (.02 + 1.75 * u ** 1.15 + .10 * math.sin(u * 7 + sg)), 1.25 + .62 * math.sin(u * 1.9) - .75 * u * u, .012) for u in t], g)
    M.shoot("collar")


def aretes():
    """Aretes Deshielo: témpano de pavé arriba, nácar en el agua y una gota de esmeralda."""
    joyero((-1.0, -6.2, 2.7), (0, .05, .60), 96); g, d = metal(), diamante(); st = material("pizarra", "#34363b", .85); box("apoyo", 2.3, .5, 1.5, st, (0, .44, -.02), bevel=.03); scan(st, "slate_floor_02", .4, normal=.8, colour=.6, rough=(.6, .95)); nc = nacarado("mar", "marea", 2.2, rough=.08); pv = Pave(d, g); R = .27
    for sg in (1, -1):
        root = bpy.data.objects.new("arete", None); bpy.context.scene.collection.objects.link(root); before = set(bpy.data.objects); top = Polygon([(-.21, 0), (-.13, .17), (-.055, .145), (.02, .30), (.095, .17), (.21, 0)]); low = Polygon([(-.245, -.02), (-.20, -.20), (-.07, -.33), (.03, -.40), (.12, -.27), (.225, -.13), (.245, -.02)])
        for poly, m in ((top, None), (low, nc)):
            pts = list(poly.exterior.coords)[:-1]; slab("placa", pts, [], 0, .05, g, .012)
            if m: slab("nacar", list(poly.buffer(-.022).exterior.coords)[:-1], [], .035, .022, m, .006)
            else: pv.llenar(poly, .021, .053, 1.0)
        L = [(x, -.010, .058) for x in np.linspace(-.235, .235, 20)]; pv.fila(L, [(0, 0, 1)] * 20, .019); q = gota(.095, .27); cy = np.mean([b for _, b in q]); poner(talla_libre(q, .16), esmeralda(3), (.03, -.67, .035)); tube("bisel", [(.03 + x * 1.03, -.67 + (y - cy) * 1.03, .03) for x, y in q], .010, g, cyclic=True); tube("argolla", [(.03 + .026 * math.cos(a), -.465 + .068 * math.sin(a), .02) for a in (i / 12 * TAU for i in range(12))], .0075, g, cyclic=True); tube("gancho", [(.02, .29, .01), (.02, .40, -.02), (.02, .45, -.13), (.02, .40, -.26), (.02, .27, -.30)], .0095, g)
        for o in set(bpy.data.objects) - before: o.parent = root
        root.rotation_euler = (math.pi / 2, 0, sg * -.05); root.location = (sg * .50, .13, 1.10); root.scale = (sg * 1.18, 1.18, 1.18)
    M.shoot("aretes")


def meses():
    """Extensión media del hielo marino por día del año, 1991 a 2020."""
    out = []
    for d in range(0, 364, 4): v = [q for q in (digitos.value(y, d) for y in range(1991, 2021)) if q]; out.append(sum(v) / len(v))
    return np.array(out)


def brazalete():
    """Brazalete Borde de hielo: el ancho sigue el hielo marino a lo largo del año. Plata y zafiros."""
    joyero((-1.5, -6.6, 3.7), (0, .05, .40), 96); s = metal("plata", "#dfe3e8", .08); ice = metal("hielo", "#d5dbe2", .22); nt = ice.node_tree; b = nt.nodes["Principled BSDF"]; co = nt.nodes.new("ShaderNodeTexCoord"); z = nt.nodes.new("ShaderNodeTexVoronoi"); z.inputs["Scale"].default_value = 9; u = nt.nodes.new("ShaderNodeBump"); u.inputs["Strength"].default_value = .8; u.inputs["Distance"].default_value = .03; nt.links.new(co.outputs["Object"], z.inputs["Vector"]); nt.links.new(z.outputs[0], u.inputs["Height"]); nt.links.new(u.outputs[0], b.inputs["Normal"])
    ext = meses(); n, k = 900, 48; gap = .30; v, tag = [], []; top = []; A = lambda i: -math.pi / 2 + (-math.pi + gap) + i / (n - 1) * (TAU - 2 * gap); r_ = lambda a: (1.12, .92)
    for i in range(n):
        a = A(i); e = np.interp(((i / (n - 1) + .20) % 1) * (len(ext) - 1), range(len(ext)), ext); end = min(1, min(i, n - 1 - i) / 34); end = math.sqrt(1 - (1 - end) ** 2); w = (.10 + .62 * (e - 2.5) / 16) * end + .004; rough = .018 * noise.noise(Vector((math.cos(a) * 7, math.sin(a) * 7, 2))) * end; hi = max(.012, (.06 + w + rough) * end); top.append((a, hi, e))
        for j in range(k):
            t = j / k * TAU; c, q = math.cos(t), math.sin(t); zz = .06 * 0 + .03 + hi / 2 + (hi / 2) * abs(q) ** .5 * (1 if q > 0 else -1); th = .030 * abs(c) ** .5 * (1 if c > 0 else -1); v.append(((1.12 + th) * math.cos(a), (.92 + th) * math.sin(a), zz)); tag.append(c > 0 and zz > .03 + hi * .60)
    o = rejilla("aro", v, n, k, s, cierra=False); o.data.materials.append(ice)
    for p in o.data.polygons: p.material_index = 1 if all(tag[q] for q in p.vertices) else 0
    pv = Pave(zafiro(), s); pd = Pave(diamante(), s)
    for row, (frac, who, r) in enumerate(((.57, pv, .026), (.44, pd, .021), (.33, pv, .017))):
        L = [((1.152) * math.cos(a), (.952) * math.sin(a), .03 + h * frac) for a, h, e in top if e > 9 + row * 3]; N = [(math.cos(a) / 1.12, math.sin(a) / .92, 0) for a, h, e in top if e > 9 + row * 3]; cut = [i for i, q in enumerate(L[1:]) if (Vector(q) - Vector(L[i])).length > .2]; cut = [0] + [c + 1 for c in cut] + [len(L)]
        for x, y in zip(cut, cut[1:]):
            if y - x > 20: who.fila(L[x:y], N[x:y], r)
    M.shoot("brazalete")


def broche():
    """Broche Kril: segmentos de oro que se montan, ojo de ónix y zafiros donde el animal brilla."""
    joyero((-.5, -4.6, 6.2), (.02, .0, .08), 98); g, d = metal(), diamante(); on = material("onix", "#050507", .03, coat=1.); br = metal("cepillado", "#e9b873", .2, .45); curve = np.array(M_curva([(-1.02, .10), (-.62, .42), (-.10, .48), (.42, .26), (.76, -.14), (.86, -.52)])); d_ = np.r_[0, np.cumsum(np.linalg.norm(np.diff(curve, axis=0), axis=1))]; at = lambda t: np.array([np.interp(t * d_[-1], d_, curve[:, j]) for j in (0, 1)]); tan = lambda t: (lambda q: q / np.linalg.norm(q))(at(min(1, t + .01)) - at(max(0, t - .01))); rad = lambda t: .215 * (1 - .62 * t ** 1.25) * (1 - .55 * max(0, .16 - t) / .16)
    def concha_(t0, t1, k, mat, flare=1.10):
        n, m = 26, 40; v = []
        for i in range(n):
            u = i / (n - 1); t = t0 + (t1 - t0) * u; p, q = at(t), tan(t); nn = np.array((-q[1], q[0])); r = rad(t) * k * (1 + (flare - 1) * u ** 3) * math.sqrt(1 - (1 - min(1, u / .22)) ** 2 if u < .22 else 1)
            for j in range(m): a = j / m * TAU; w = nn * r * math.cos(a); v.append((p[0] + w[0], p[1] + w[1], .10 + max(-.06, r * .80 * math.sin(a))))
        rejilla("segmento", v, n, m, mat, cierra=False)
    concha_(0, .44, 1.0, br, 1.05)
    for i in range(6): concha_(.40 + i * .088, .40 + i * .088 + .125, 1.06, g if i % 2 == 0 else br)
    p, q = at(1), tan(1); poner(pv0(g), g, (p[0], p[1], .085), (.066, .066, .045), name="remate"); base = math.atan2(q[1], q[0])
    for i in range(5):
        a = base + (i - 2) * .33; L = .47 - .04 * abs(i - 2); o = slab("cola", [(x * L, y * .088) for x, y in [(0, -.35), (.35, -.9), (.8, -.8), (1, 0), (.8, .8), (.35, .9), (0, .35)]], [], .05 + .008 * (2 - abs(i - 2)), .035, g if i % 2 == 0 else br, .010); o.location = (p[0] - q[0] * .10, p[1] - q[1] * .10, .03); o.rotation_euler[2] = a
    pv, pz = Pave(d, g), Pave(zafiro(), g); back = np.linspace(.10, .40, 40); off = lambda t, s, k: (lambda p, q, r: (p[0] - q[1] * r * s, p[1] + q[0] * r * s))(at(t), tan(t), rad(t) * k); L = [(*off(t, .34, 1), 0.10 + rad(t) * .80 * .94 + .004) for t in back]; pv.fila(L, [(-tan(t)[1] * .34, tan(t)[0] * .34, .94) for t in back], .034)
    for i in range(6): t = .455 + i * .088; x, y = off(t, -.62, 1.06); z = .10 + rad(t) * 1.06 * .80 * .78 + .004; n = (tan(t)[1] * .6, -tan(t)[0] * .6, .75); pz.piedra((x, y, z), .043 - .003 * i, n)
    x, y = off(.055, -.62, 1.0); poner(pv.b, on, (x, y, .20), .075); b = pv.b.copy(); b.materials.clear(); b.materials.append(on); bpy.data.objects[-1].name; o = poner(b, on, (x, y, .215), .078); o.name = "ojo"; tube("orbita", [(x + .082 * math.cos(a), y + .082 * math.sin(a), .215) for a in (i / 14 * TAU for i in range(14))], .014, g, cyclic=True)
    h = at(0)
    for s, L in ((1, 1.0), (-1, .86)): tube("antena", [(h[0] + .03, h[1] + s * .03, .12), (h[0] - .16, h[1] + .05 + s * .07, .15), (h[0] - .10, h[1] + .42 + s * .10, .11), (h[0] + .40, h[1] + .62 + s * .07 * L, .08), (h[0] + .95 * L, h[1] + .60 + s * .05, .05)], .0105, g)
    for i in range(7): t = .15 + i * .042; x, y = off(t, -.80, 1); w = tan(t); a = (w[1], -w[0]); o = tube("pata", [(x, y, .07), (x + a[0] * .17 - w[0] * .05, y + a[1] * .17 - w[1] * .05, .06), (x + a[0] * .29 - w[0] * .16, y + a[1] * .29 - w[1] * .16, .035)], .0105, g); [setattr(z, "radius", k) for z, k in zip(o.data.splines[0].bezier_points, (1.2, 1, .45))]
    for i in range(5): t = .50 + i * .088; x, y = off(t, -.86, 1.06); w = tan(t); a = (w[1], -w[0]); o = tube("aleta", [(x, y, .06), (x + a[0] * .09 + w[0] * .02, y + a[1] * .09 + w[1] * .02, .055), (x + a[0] * .17 + w[0] * .07, y + a[1] * .17 + w[1] * .07, .035)], .021, g); [setattr(z, "radius", k) for z, k in zip(o.data.splines[0].bezier_points, (1, 1.3, .3))]
    M.shoot("broche")


def pv0(met):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=40, ring_count=24, radius=1); o = bpy.context.object; me = o.data; [setattr(p, "use_smooth", True) for p in me.polygons]; bpy.data.objects.remove(o); return me


def M_curva(p, n=20):
    import prendas; return prendas.curva(p, n)


def pines():
    """Seis pines con oro, esmalte y pavé. Cada forma se dibuja con un contorno y celdas."""
    M.stage("azul", (-.5, -3.6, 5.6), (.06, -.03, 0), 66, sweep=False, key=(-3, 1.8, 3.6), size=1.8); M.REBOTES = 12; g, d = metal(), diamante(); pv = Pave(d, g); esm = lambda n, c: material("esm" + n, c, .06, coat=1.); P = lambda pts: Polygon(M_curva(pts + pts[:1], 8)).buffer(0)
    def pin(at, giro, contorno, celdas, piedras=(), r=.026, extra=None):
        root = bpy.data.objects.new("pin", None); bpy.context.scene.collection.objects.link(root); before = set(bpy.data.objects); slab("base", list(contorno.exterior.coords)[:-1], [], 0, .062, g, .018)
        for i, (poly, m) in enumerate(celdas):
            for q in (poly.geoms if hasattr(poly, "geoms") else [poly]):
                q = q.simplify(.002)
                if q.area > .001: slab("celda", list(q.exterior.coords)[:-1], [list(h.coords)[:-1] for h in q.interiors], .046, .022, m, .005)
        for q in piedras:
            for w in (q.geoms if hasattr(q, "geoms") else [q]): pv.llenar(w, r, .064, .95)
        if extra: extra()
        for o in set(bpy.data.objects) - before: o.parent = root
        root.location = (*at, 0); root.rotation_euler[2] = giro
    t = .014; land = Polygon([(x * .0090, y * .0090) for x, y in hole(5)]); disc = Polygon(circle(.45)); pin((-1.06, .55), .1, disc, ((Polygon(circle(.425)).difference(land.buffer(.016)), nacarado("mar", "marea", 1.6, rough=.06)),), (land,), .0225)
    body = P([(0, .46), (.17, .38), (.20, .20), (.27, 0), (.25, -.26), (.10, -.42), (-.10, -.42), (-.25, -.26), (-.27, 0), (-.20, .20), (-.17, .38)]); belly = P([(0, .20), (.12, .10), (.17, -.10), (.13, -.30), (0, -.36), (-.13, -.30), (-.17, -.10), (-.12, .10)]); beak = Polygon([(-.05, .27), (.05, .27), (0, .185)]); eyes = lambda: [poner(pv.b, g, (x, .315, .070), .026) for x in (-.07, .07)]; pin((0, .57), -.08, body, ((body.buffer(-t).difference(belly.buffer(t)).difference(beak.buffer(t * .8)), esm("negro", "#07070d")), (beak, esm("pico", "naranja"))), (belly,), .025, eyes)
    ice = Polygon([(-.40, 0), (-.27, .24), (-.10, .20), (.04, .46), (.17, .26), (.28, .22), (.40, 0), (.45, -.06), (.36, -.28), (.10, -.48), (-.14, -.40), (-.38, -.22), (-.45, -.06)]); up = ice.buffer(-t).intersection(Polygon([(-1, .012), (1, .012), (1, 1), (-1, 1)])); dn = ice.buffer(-t).intersection(Polygon([(-1, -.012), (1, -.012), (1, -1), (-1, -1)])); k = lambda a, b: dn.intersection(Polygon([(-1, a), (1, a), (1, b), (-1, b)])).buffer(-.004); pin((1.06, .52), .06, ice, ((k(-.19, 0), esm("agua1", "turquesa")), (k(-.34, -.19), esm("agua2", "azul")), (k(-.6, -.34), esm("agua3", "noche"))), (up,), .0235)
    tail = P([(0, -.46), (.075, -.14), (.17, .06), (.44, .20), (.52, .40), (.30, .36), (.10, .24), (0, .18), (-.10, .24), (-.30, .36), (-.52, .40), (-.44, .20), (-.17, .06), (-.075, -.14)]); pin((-1.06, -.58), -.06, tail, ((tail.buffer(-t).difference(Polygon([(-1, .19), (1, .19), (1, 1), (-1, 1)]).buffer(.012)), esm("cola", "#0c2a8c")),), (tail.buffer(-t * .3).intersection(Polygon([(-1, .20), (1, .20), (1, 1), (-1, 1)])),), .0215)
    sol = Polygon(circle(.45)); half = sol.buffer(-t).intersection(Polygon([(-1, -.05), (1, -.05), (1, 1), (-1, 1)])); s2 = Polygon(circle(.235, y=-.05)).intersection(half); sea = sol.buffer(-t).difference(half.buffer(t)); bands = [half.difference(Polygon(circle(.345, y=-.05))).buffer(-.006), half.intersection(Polygon(circle(.345, y=-.05))).difference(Polygon(circle(.235, y=-.05))).buffer(-.006)]; pin((0, -.58), 0, sol, ((bands[0], esm("cielo", "violeta")), (bands[1], esm("cielo2", "rojo")), (sea, nacarado("sea", "digitos_gordos", 3.2, rough=.06))), (s2,), .0235)
    sixty = Polygon([(-.46, -.29), (.46, -.29), (.46, .29), (-.46, .29)]).buffer(.05); m = material("placa", "noche", .06, coat=1., image=art("p60", 100, 64, f'<clipPath id="p"><rect width="100" height="64"/></clipPath><g clip-path="url(#p)">{concha("digitos_gordos", 0, -18, 100)}</g>' + words("60°S", 13.5, 43, 33, "#ffffff", 900), px=1600)); o = slab("cel", list(sixty.buffer(-t).exterior.coords)[:-1], [], .046, .022, m, .005); u = o.data.uv_layers.get("UVMap") or o.data.uv_layers.new(name="UVMap")
    for li, lo in enumerate(o.data.loops): q = o.data.vertices[lo.vertex_index].co; u.data[li].uv = (q.x / 1.02 + .5, q.y / .68 + .5)
    o.location = (1.06, -.58, 0); pin((1.06, -.58), 0, sixty, ()); M.shoot("pines")


# ---------- reloj ----------
def fondo_polar(n=560, lat=-52.):
    """Altura del fondo y del hielo en proyección polar, desde IBCSO v2."""
    j = json.loads((DATA / "polar_twin_ibcso_surface.json").read_text())["grid"]; a = np.frombuffer(gzip.decompress((DATA / "polar_twin_ibcso_surface.bin").read_bytes()), "<i2").reshape(j["rows"], j["cols"]); a = np.cumsum(a.astype(np.int32), axis=1).astype(np.int16).astype(float); a[a == -32768] = np.nan; y, x = np.mgrid[1:-1:n * 1j, -1:1:n * 1j]; r = np.hypot(x, y); la = -90 + r * (90 + lat); lo = np.degrees(np.arctan2(x, y)); la = np.clip(la, -89.95, -50.1); i = np.clip(((la - j["origin_lat"]) / -abs(j["step_lat"])).astype(int), 0, j["rows"] - 1); k = ((lo + 180) / j["step_lon"]).astype(int) % j["cols"]; z = a[i, k]; return np.where(np.isnan(z), 0, z), r


def buzo():
    """Reloj Fosa: carátula en terrazas de nácar que bajan con el fondo real del océano Austral. Caja cojín, diseño propio."""
    from scipy.ndimage import gaussian_filter, zoom
    joyero((-1.0, -5.0, 5.2), (.02, -.02, .22), 92); M.REBOTES = 12; ac = metal("acero", "#c6cbd2", .24, .35); pul = metal("pulido", "#d8dce2", .06); lume = material("luz", "#eafbe6", .45); nar = material("naranja", "naranja", .35); hue = material("hueso", "hueso", .4)
    # Caja cojín: cuadrado muy redondo, con chaflán pulido.
    def sup(a, r, p): return r / (abs(math.cos(a)) ** p + abs(math.sin(a)) ** p) ** (1 / p)
    n = 360
    def caja(prof, mat, name):
        v = [];
        for i in range(n):
            a = i / n * TAU
            for r, z, p in prof: q = sup(a, r, p); v.append((q * math.cos(a), q * math.sin(a), z))
        k = len(prof); f = [(i * k + j, ((i + 1) % n) * k + j, ((i + 1) % n) * k + j + 1, i * k + j + 1) for i in range(n) for j in range(k - 1)]; me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); [setattr(q, "use_smooth", True) for q in me.polygons]; o = link(me, name, mat); m = o.modifiers.new("e", "EDGE_SPLIT"); m.split_angle = .5; return o
    caja([(0.01, .0, 2), (.80, .0, 2.6), (.90, .03, 3.0), (.945, .07, 3.1), (.96, .12, 3.2), (.96, .24, 3.2)], ac, "caja"); caja([(.96, .24, 3.2), (.915, .285, 3.0)], pul, "chaflan"); caja([(.915, .285, 3.0), (.80, .315, 2.2), (.70, .318, 2)], ac, "lomo")
    # Bisel de cerámica con escala; canto con muescas gordas.
    cer = material("ceramica", "#0a1440", .10, coat=1.); S = 1000; esc = ""; R = lambda r: r / .83 * 500
    for i in range(60):
        a = i * 6; big = i % 5 == 0; w, r0, r1 = (7, 398, 452) if big else (3.2, 424, 452)
        if i: esc += f'<path d="M500 {500 - r1}V{500 - r0}" stroke="{C["hueso"] if i > 15 else C["naranja"]}" stroke-width="{w}" stroke-linecap="round" transform="rotate({a} 500 500)"/>'
    for i in (10, 20, 30, 40, 50): esc = esc.replace(f'transform="rotate({i * 6} 500 500)"', f'opacity="0" transform="rotate({i * 6} 500 500)"'); t = str(i); esc += f'<g transform="rotate({i * 6} 500 500)">{words(t, 500 - len(t) * 21, 102, 74, C["hueso"], 800)}</g>'
    esc += f'<path d="M500 104L468 46H532Z" fill="{C["naranja"]}"/>'; cer = material("ceramica", "#0a1440", .10, coat=1., image=art("bisel", S, S, esc, px=3000)); b = lathe("inserto", [(.648, .402), (.655, .408), (.80, .384), (.806, .378)], cer, n=300); u = b.data.uv_layers.new(name="UVMap")
    for li, lo in enumerate(b.data.loops): q = b.data.vertices[lo.vertex_index].co; u.data[li].uv = (q.x / 1.66 + .5, q.y / 1.66 + .5)
    lathe("canto", [(.80, .382), (.812, .388), (.845, .380), (.862, .362), (.862, .330), (.845, .316), (.70, .316)], pul, n=1440, wobble=lambda a, z, r_, j: r_ - (.020 * max(0, math.cos(a * 24)) ** 3 if j in (2, 3, 4, 5) else 0)); lathe("rehaut", [(.648, .402), (.640, .402), (.622, .345), (.616, .335)], pul, n=256); poner(brillante(), lume, (0, .728, .394), .001)
    # Carátula: siete niveles reales, cada uno una lámina de nácar.
    z, r = fondo_polar(700); z = gaussian_filter(z, 3.2); import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt; lv = (-5000, -4000, -3000, -2000, -900, 0); tonos = ("#0a1a5e", "#123a92", "#1566ad", "#1c97b4", "#5cc6c4", "#bfe9e4", "#fbf8f0"); h = .014; base = .245; D = .628; x = np.linspace(-D, D, z.shape[1]); y = np.linspace(D, -D, z.shape[0]); disc = Polygon(circle(D - .002))
    def laja(name, c): m = nacarado(name, "marea", 1.4, rough=.13); nt = m.node_tree; q = nt.nodes["Principled BSDF"]; q.inputs["Base Color"].links and nt.links.remove(q.inputs["Base Color"].links[0]); w = nt.nodes.new("ShaderNodeTexNoise"); w.inputs["Scale"].default_value = 5; w.inputs["Distortion"].default_value = 2.4; w.inputs["Detail"].default_value = 3; k = nt.nodes.new("ShaderNodeMix"); k.data_type = "RGBA"; a = np.array(rgb(c)[:3]); k.inputs[6].default_value = (*(a * .62), 1); k.inputs[7].default_value = (*np.clip(a * 1.35 + .03, 0, 1), 1); nt.links.new(w.outputs[0], k.inputs[0]); nt.links.new(k.outputs[2], q.inputs["Base Color"]); q.inputs["Metallic"].default_value = .55; return m
    slab("nivel0", circle(D), [], base, h, laja("n0", tonos[0]), .002)
    for i, q in enumerate(lv):
        cs = plt.contourf(x, y, z, levels=[q, 9000]); polys = []
        for path in cs.get_paths():
            rings = [Polygon(p) for p in path.to_polygons() if len(p) > 14]; sh = None
            for p in sorted((p.buffer(0) for p in rings), key=lambda p: -p.area): sh = p if sh is None else sh.symmetric_difference(p)
            if sh is not None: polys.append(sh)
        plt.close("all"); m = laja(f"n{i + 1}", tonos[i + 1])
        for sh in polys:
            sh = sh.intersection(disc).simplify(.0012)
            for p in (sh.geoms if hasattr(sh, "geoms") else [sh]):
                if p.geom_type == "Polygon" and p.area > .0006: slab(f"nivel{i + 1}", list(p.exterior.coords)[:-1], [list(q_.coords)[:-1] for q_ in p.interiors if Polygon(q_).area > .0004], base + (i + 1) * h, h, m, .0022)
    zt = base + 7 * h + .002
    # Índices, fecha, letra y agujas gordas.
    for k in range(12):
        a = k / 12 * TAU
        if k == 6: continue
        r_, L, w = .535, .115 if k % 3 == 0 else .070, .056 if k % 3 == 0 else .046; o = slab("indice", [(-w / 2, -L / 2), (w / 2, -L / 2), (w / 2, L / 2), (-w / 2, L / 2)], [], zt, .018, pul, .006); o.location = (r_ * math.sin(a), r_ * math.cos(a), 0); o.rotation_euler[2] = -a; o = slab("lum", [(-w * .32, -L * .40), (w * .32, -L * .40), (w * .32, L * .40), (-w * .32, L * .40)], [], zt + .0165, .004, lume, .001); o.location = (r_ * math.sin(a), r_ * math.cos(a), 0); o.rotation_euler[2] = -a
    plano = lambda name, w, h_, at, svg, bg: (lambda o: o)(cara_(name, w, h_, at, svg, bg)); fr = slab("marco", [(-.078, -.056), (.078, -.056), (.078, .056), (-.078, .056)], [[(-.062, -.041), (.062, -.041), (.062, .041), (-.062, .041)]], zt, .016, pul, .005); fr.location = (0, -.515, 0); plano("fecha", .126, .084, (0, -.515, zt + .003), words("28", 20, 54, 58, C["noche"], 700), "hueso"); plano("letra", .30, .10, (0, .27, zt + .001), f'<g transform="translate(-2 1)">{M.logo(19, 17, 12, "#ffffff")}</g>', None)
    def aguja(a, L, w, zz, m, tail=.09):
        o = slab("aguja", [(-w * .5, -tail), (w * .5, -tail), (w * .5, L - w * .6), (0, L), (-w * .5, L - w * .6)], [], zz, .010, m, .003); o.rotation_euler[2] = -a; o = slab("agl", [(-w * .29, .09), (w * .29, .09), (w * .29, L - w * .85), (0, L - w * .45), (-w * .29, L - w * .85)], [], zz + .009, .003, lume, .0008); o.rotation_euler[2] = -a
    aguja(math.radians(305), .33, .078, zt + .012, pul); aguja(math.radians(54), .50, .058, zt + .027, pul); sec = math.radians(200); o = slab("segundero", [(-.006, -.16), (.006, -.16), (.0045, .56), (-.0045, .56)], [], zt + .042, .006, nar, .001); o.rotation_euler[2] = -sec; o = slab("gota", circle(.030, 48), [], zt + .042, .008, nar, .002); o.location = (.41 * math.sin(sec), .41 * math.cos(sec), 0); lathe("eje", [(0, zt + .056), (.024, zt + .054), (.030, zt + .046), (.030, zt)], pul, n=64)
    m = bpy.data.materials.new("cristal"); m.use_nodes = True; n_, l = m.node_tree.nodes, m.node_tree.links; tr, gl, fr, k_, mx = (n_.new(q) for q in ("ShaderNodeBsdfTransparent", "ShaderNodeBsdfGlossy", "ShaderNodeFresnel", "ShaderNodeMath", "ShaderNodeMixShader")); gl.inputs["Roughness"].default_value = 0; gl.inputs["Color"].default_value = (.75, .85, 1, 1); fr.inputs["IOR"].default_value = 1.5; k_.operation = "MULTIPLY"; k_.inputs[1].default_value = .55; l.new(fr.outputs[0], k_.inputs[0]); l.new(k_.outputs[0], mx.inputs[0]); l.new(tr.outputs[0], mx.inputs[1]); l.new(gl.outputs[0], mx.inputs[2]); l.new(mx.outputs[0], n_["Material Output"].inputs[0]); lathe("cristal", [(.640, .400), (.636, .408), (.55, .418), (.3, .428), (.1, .431), (0, .4315)], m, n=192)   # zafiro con antirreflejo
    for a in (math.radians(38),):
        c = lathe("corona", [(0, .175), (.06, .175), (.088, .165), (.094, .150), (.094, .035), (.07, .02), (.045, .0), (.045, -.06)], pul, n=480, wobble=lambda a_, z_, r_, j: r_ - (.010 * max(0, math.cos(a_ * 20)) ** 2 if r_ > .085 else 0)); q = sup(a, .955, 3.2); c.location = (q * math.cos(a), q * math.sin(a), .17); c.rotation_euler = (0, math.pi / 2, a)
    # Correa de plástico recuperado: hojuelas a la vista, canales y hebilla fuera de cuadro.
    ter = M.terrazzo("correa", "#101a3c", ("naranja", "turquesa", "hueso", "rosa"), 15, .5)
    for sg in (1, -1):
        for x in (.43, -.43): o = box("asa", .17, .46, .17, ac, bevel=.05); o.location = (x, sg * .90, .135); o.rotation_euler = (-sg * .20, 0, 0)
        N, K = 60, 21; v = []; W = lambda t: .335 - .035 * t
        for i in range(N + 1):
            t = i / N; yy = .93 + 1.65 * t; zz = .165 - .19 * t ** 1.6 + .035 * math.sin(t * 3)
            for j in range(K): s = j / (K - 1) * 2 - 1; g_ = -.018 * (1 / (1 + math.exp((abs(abs(s) - .42) - .07) * 60))) * min(1, max(0, t - .06) * 14); v.append((W(t) * s, sg * yy, zz + .025 * (1 - abs(s) ** 6) + g_))
        f = [(i * K + j, i * K + j + 1, (i + 1) * K + j + 1, (i + 1) * K + j)[::sg] for i in range(N) for j in range(K - 1)]; me = bpy.data.meshes.new("correa"); me.from_pydata(v, [], f); [setattr(p, "use_smooth", True) for p in me.polygons]; o = link(me, "correa", ter); m = o.modifiers.new("s", "SOLIDIFY"); m.thickness = .075; m.offset = -1; m = o.modifiers.new("b", "BEVEL"); m.width = .014; m.segments = 3; m.limit_method = "ANGLE"; m.angle_limit = 1.0
    M.shoot("buzo")


def cara_(name, w, h, at, svg, bg):
    """Rectángulo impreso, de 100 de ancho en el dibujo."""
    H = 100 * h / w; m = material(name, bg or "blanco", .4, image=art(name, 100, H, svg, px=900)); me = bpy.data.meshes.new(name); me.from_pydata([(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)], [], [(0, 1, 2, 3)]); u = me.uv_layers.new(name="UVMap"); [setattr(u.data[i], "uv", q) for i, q in enumerate(((0, 0), (1, 0), (1, 1), (0, 1)))]; o = link(me, name, m); o.location = at
    if bg is None: n, l = m.node_tree.nodes, m.node_tree.links; t = next(q for q in n if q.type == "TEX_IMAGE"); l.new(t.outputs[1], n["Principled BSDF"].inputs["Alpha"])
    return o


TODAS = ("anillo", "collar", "aretes", "brazalete", "broche", "pines", "buzo")
