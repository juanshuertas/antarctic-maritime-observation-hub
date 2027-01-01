# SPDX-License-Identifier: AGPL-3.0-or-later
"""Ropa de OLEA con patrón plano, cuerpo de maniquí y simulación de tela.

Cada prenda se dibuja como un patrón de verdad (frente y espalda, en metros), se cose por los bordes, se pone sobre un
maniquí abstracto con los brazos abiertos y se dejan caer los brazos y la tela. Las arrugas salen de la física.
"""
import math, random, sys
import bpy, bmesh, numpy as np
from mathutils import Matrix, Vector
from mathutils.geometry import delaunay_2d_cdt
from shapely import contains_xy, distance, points, prepare
from shapely.geometry import LineString, Point, Polygon
import merch as M
from merch import C, art, concha, marca_nacar, material, rgb, scan, words

ESC = 3.6                                                                          # metros a unidades de escena
PXD = 4096                                                                         # pixeles del dibujo; la sudadera baja a 2800 por memoria
OUT_Z = -.38; SUBE = .022


def curva(p, n=14):
    """Curva suave por varios puntos."""
    p = [np.array(q, float) for q in p]; q = [2 * p[0] - p[1], *p, 2 * p[-1] - p[-2]]; out = []
    for i in range(1, len(q) - 2):
        for t in (k / n for k in range(n)): out.append(tuple(.5 * (2 * q[i] + (q[i + 1] - q[i - 1]) * t + (2 * q[i - 1] - 5 * q[i] + 4 * q[i + 1] - q[i + 2]) * t * t + (3 * q[i] - q[i - 1] - 3 * q[i + 1] + q[i + 2]) * t ** 3)))
    return out + [tuple(p[-1])]


# ---------- cuerpo ----------
TORSO = [(-.17, .150, .104, .0), (-.06, .170, .114, .0), (.06, .182, .122, .004), (.16, .176, .116, .0), (.27, .156, .102, -.006), (.36, .160, .108, -.008), (.46, .180, .122, -.008), (.53, .188, .122, -.002), (.59, .188, .110, .008), (.635, .178, .096, .014), (.664, .150, .082, .017), (.690, .108, .070, .016), (.710, .074, .061, .010), (.735, .060, .057, .002), (.775, .056, .056, -.008), (.790, .055, .056, -.012)]


def loft(name, rings, mat, n=96, power=2.3, cap=True):
    """Superficie por anillos (centro, eje u, eje v, medio ancho, medio fondo)."""
    v, f = [], []
    for c, u, w, a, b in rings:
        for i in range(n):
            t = i / n * math.tau; x, y = math.cos(t), math.sin(t); v.append(tuple(Vector(c) + Vector(u) * a * abs(x) ** (2 / power) * (1 if x > 0 else -1) + Vector(w) * b * abs(y) ** (2 / power) * (1 if y > 0 else -1)))
    m = len(rings); f = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(m - 1) for i in range(n)]
    if cap: f += [tuple(reversed(range(n))), tuple(range((m - 1) * n, m * n))]
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); [setattr(p, "use_smooth", len(p.vertices) == 4) for p in me.polygons]; return M.link(me, name, mat)


def spline(rows, n=8):
    k = len(rows[0]); cols = [curva([(i, r[j]) for i, r in enumerate(rows)], n) for j in range(k)]; return [tuple(cols[j][i][1] for j in range(k)) for i in range(len(cols[0]))]


def maniqui(mat, abrir=22., largo=1.):
    """Torso y brazos sin cara ni manos. Devuelve torso y brazos; los brazos giran en el hombro."""
    t = loft("torso", [((0, y, z), (1, 0, 0), (0, 1, 0), a, b) for z, a, b, y in spline(TORSO)], mat); t.location.z = SUBE; arms = []
    for sg in (1, -1):
        rows = spline([(-.034, .034, .036, 0), (-.018, .049, .051, 0), (.02, .055, .057, 0), (.10, .053, .055, 0), (.2, .047, .050, 0), (.28, .043, .044, 0), (.36, .042, .044, .014), (.46, .034, .036, .040), (.54, .028, .030, .066)]); rings = [((0, -bend, -s), (1, 0, 0), (0, 1, 0), a, b) for s, a, b, bend in rows]
        o = loft("brazo", rings, mat, 64, 2.1); o.location = (sg * .170, .010, .605 + SUBE); o.rotation_euler = (0, sg * -math.radians(90 - abrir), 0); arms.append(o)
    return t, arms


# ---------- patrón ----------
def patron(hombro=(.255, .688), cuello=(.092, .735), sisa=(.288, .455), manga=.205, boca=.19, angulo=22., bajo=.0, ancho=None, caja=.0):
    """Mitad derecha del contorno, de abajo hacia el cuello. Devuelve costuras y bordes libres."""
    w = ancho or sisa[0]; d = Vector((math.cos(math.radians(angulo)), -math.sin(math.radians(angulo)))); p = Vector((d.y, -d.x)); tip = Vector(hombro) + d * manga; low = tip + p * boca
    lado = curva([(w, bajo), (w * .995, bajo + .15), (w * .99, .3), sisa]); axila = curva([sisa, (sisa[0] + .012, sisa[1] + .010), ((sisa[0] * .55 + low.x * .45), (sisa[1] * .55 + low.y * .45)), tuple(low)]); arriba = curva([tuple(tip), tuple(Vector(hombro) + d * .05), (hombro[0] - .012, hombro[1] + .006), ((hombro[0] + cuello[0]) / 2, (hombro[1] + cuello[1]) / 2 + .003), cuello])
    return dict(costura=[lado + axila[1:], arriba], puno=[tuple(low), tuple(tip)], bajo=bajo, cuello=cuello, ancho=w, sisa=sisa, hombro=hombro)


def cuello_redondo(c, frente=.085, atras=.018): return curva([c, (c[0] * .93, c[1] - frente * .50), (c[0] * .58, c[1] - frente * .90), (0, c[1] - frente)]), curva([c, (c[0] * .72, c[1] - atras * .75), (0, c[1] - atras)])


def igualar(line, step):
    s = LineString(line); n = max(2, round(s.length / step)); return [tuple(s.interpolate(i / n, normalized=True).coords[0]) for i in range(n + 1)]


class Prenda:
    """Malla cosida de frente y espalda, con sus coordenadas planas."""
    def __init__(self, p, bocas, step=.011, fondo=.155, seed=3, abre=.12, agujero=None):
        flip = lambda L: [(-x, y) for x, y in reversed(L)]; g = np.random.default_rng(seed); half = [igualar(q, step) for q in p["costura"]]; self.p = p; b, w = p["bajo"], p["ancho"]; cuff = igualar(p["puno"], step) if p.get("puno") else None; hem = igualar([(-w, b), (w, b)], step) if not p.get("cerrado") else None
        seams = half + [flip(q) for q in half]; self.seams = [LineString(q) for q in seams]; self.cuffs = [LineString(cuff), LineString(flip(cuff))] if cuff else []; self.hem = LineString(hem) if hem else None; self.neck = [LineString(q + flip(q)[1:]) for q in bocas] if bocas else []
        from scipy.spatial import cKDTree; V, F, S, FL, cose = [], [], [], [], {}; key = lambda q: (round(q[0], 6), round(q[1], 6)); self.poly = []; junta = np.array([q for L in seams for q in L]); arbol = cKDTree(junta); primero = {}; canon = [primero.setdefault(tuple(np.round(q, 5)), i) for i, q in enumerate(junta)]
        right = half[0][:-1] + ((cuff[:-1] + half[1][:-1]) if cuff else [])
        for side in (0, 1):
            nk = igualar(bocas[side], step) if bocas else [half[-1][-1]]; top = nk[:-1] + flip(nk)[:-1] if bocas else [half[-1][-1]]; left = [(-x, y) for x, y in reversed(half[0][:-1] + ((cuff[:-1] + half[1][:-1]) if cuff else []) + ([nk[0]] if bocas else []))]
            if not hem: left = left[:-1]                                           # el centro de abajo es un solo punto
            ring = (hem[:-1] if hem else []) + right + top + (left[:-1] if hem else left); seen, clean = set(), []
            for q in ring:
                if key(q) not in seen: seen.add(key(q)); clean.append(q)
            ring = clean; hole = igualar(list(agujero.exterior.coords), step)[:-1] if agujero is not None and side == 0 else None; poly = Polygon(ring, [hole] if hole else None); poly = poly if poly.is_valid else poly.buffer(0); self.poly.append(poly); x0, y0, x1, y1 = poly.bounds
            X, Y = np.meshgrid(np.arange(x0, x1, step), np.arange(y0, y1, step * .866)); X[1::2] += step / 2; Q = np.c_[X.ravel(), Y.ravel()] + g.uniform(-.14, .14, (X.size, 2)) * step; inner = poly.buffer(-step * .62); prepare(inner); Q = Q[contains_xy(inner, Q)]; loop = lambda k, n: [(k + i, k + (i + 1) % n) for i in range(n)]; n = len(ring); h = len(hole or []); pts = [Vector(q) for q in ring] + [Vector(q) for q in hole or []] + [Vector(q) for q in Q]
            v, _, f, *_ = delaunay_2d_cdt(pts, loop(0, n) + (loop(n, h) if h else []), [], 1, 1e-6); ids = []; P = np.array([[q.x, q.y] for q in v]); dist = np.min([distance(q, points(P)) for q in self.seams], axis=0); prepare(poly)
            for (x, y), d in zip(P, dist):
                far, near = arbol.query((x, y)); k = canon[near] if far < 2e-4 else None
                if side and k in cose: ids.append(cose[k]); continue
                deep = fondo * math.sqrt(max(0, 1 - (1 - min(1, d / abre)) ** 2)); V.append((x, (deep if side else -deep), y)); FL.append((x, 0, y)); ids.append(len(V) - 1)
                if not side and k is not None: cose[k] = len(V) - 1
            for t in f:
                if len({ids[i] for i in t}) < 3 or not contains_xy(poly, *P[list(t)].mean(0)): continue
                F.append(tuple(ids[i] for i in (t if side == 0 else reversed(t)))); S.append(side)
        me = bpy.data.meshes.new("prenda"); me.from_pydata(V, [], F); self.flat = np.array(FL)[:, [0, 2]]; self.side = S; self.o = M.link(me, "prenda"); u = me.uv_layers.new(name="UVMap")
        for q, k in zip(me.polygons, S):
            q.use_smooth = True; q.material_index = k
            for li in q.loop_indices: x, y = self.flat[me.loops[li].vertex_index]; u.data[li].uv = self.uv(-x if k else x, y)
        self.F = F

    @staticmethod
    def uv(x, y): return (x / 1.4 + .5, (y + .10) / 1.4)

    def vestir(self, cuerpo, frames=70, baja=56., rigidez=.9, masa=.22, quieto=.0, elastico=(), extra=None, calidad=6, plancha=6):
        """Simula: los brazos bajan y la tela cae."""
        import hashlib; torso, arms = cuerpo; o, me = self.o, self.o.data; ficha = hashlib.sha1(repr((self.flat.round(4).tobytes(), np.array([v.co[:] for v in me.vertices]).round(4).tobytes(), frames, baja, rigidez, masa, calidad, [(round(L.length, 4), w, a) for L, w, a in elastico], len(extra or ()), TORSO, SUBE, 6)).encode()).hexdigest()[:16]; guardado = M.assets.CACHE / f"tela_{ficha}.npy"
        if guardado.exists():
            # La misma prenda ya cayó una vez: se usa ese resultado.
            for sg, a in zip((1, -1), arms): a.rotation_euler.y += sg * math.radians(baja)
            self.xyz = np.load(guardado); self.planchar(cuerpo, plancha); return self
        o.shape_key_add(name="puesta"); k = o.shape_key_add(name="plana"); [setattr(k.data[i], "co", (x, 0, y)) for i, (x, y) in enumerate(self.flat)]; k.value = 0
        s = bpy.context.scene; s.frame_end = frames; s.gravity = (0, 0, -9.8)
        for q in (torso, *arms, *(extra or ())):
            bpy.context.view_layer.objects.active = q; q.modifiers.new("choque", "COLLISION"); q.collision.use_culling = False; q.collision.thickness_outer = .004; q.collision.thickness_inner = .02; q.collision.cloth_friction = 3; q.collision.damping = .6
        for sg, a in zip((1, -1), arms):
            r = a.rotation_euler.y; a.keyframe_insert("rotation_euler", frame=6); a.rotation_euler.y = r + sg * math.radians(baja); a.keyframe_insert("rotation_euler", frame=round(frames * .5))
        bpy.context.view_layer.objects.active = o; m = o.modifiers.new("tela", "CLOTH"); c = m.settings; c.quality = calidad; c.mass = masa; c.tension_stiffness = 22; c.compression_stiffness = 9; c.shear_stiffness = 9; c.bending_stiffness = rigidez; c.tension_damping = c.compression_damping = 6; c.shear_damping = 5; c.bending_damping = .6; c.air_damping = 1.6; c.rest_shape_key = k
        L = m.collision_settings; L.distance_min = .003; L.use_self_collision = True; L.self_distance_min = .0025; L.collision_quality = 2; L.self_friction = 4
        if elastico:
            g = o.vertex_groups.new(name="canale"); h = o.vertex_groups.new(name="aprieta"); P = points(self.flat)
            for line, w, amt in elastico:
                d = distance(line, P)
                for i in np.nonzero(d < w)[0]: g.add([int(i)], 1, "REPLACE"); h.add([int(i)], amt, "REPLACE")
            c.vertex_group_structural_stiffness = "canale"; c.tension_stiffness_max = 60; c.compression_stiffness_max = 25; c.vertex_group_bending = "canale"; c.bending_stiffness_max = rigidez * 5; c.vertex_group_shrink = "aprieta"; c.shrink_min = 0; c.shrink_max = 1
        pin = o.vertex_groups.new(name="fijo"); cx, cy = self.p["cuello"]
        for i, ((x, y), d) in enumerate(zip(self.flat, np.min([distance(q, points(self.flat)) for q in self.seams], axis=0))):
            if d < .004 and cx - .004 < abs(x) < cx + .024 and abs(y - cy) < .02: pin.add([i], 1, "REPLACE")
        c.vertex_group_mass = "fijo"; m.point_cache.frame_end = frames
        for i in range(1, frames + 1): s.frame_set(i)
        dg = bpy.context.evaluated_depsgraph_get(); done = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.shape_key_clear(); o.data = done; self.xyz = np.array([v.co[:] for v in done.vertices]); np.save(guardado, self.xyz); self.planchar(cuerpo, plancha); [q.animation_data_clear() for q in arms]; print("caja", self.xyz.min(0).round(3), self.xyz.max(0).round(3), len(self.xyz), flush=True); return self

    def planchar(self, cuerpo, vueltas=6):
        """Quita el rizo del tamaño de la malla y deja los pliegues grandes."""
        from mathutils.bvhtree import BVHTree
        bpy.context.view_layer.update(); trees = []
        for q in (cuerpo[0], *cuerpo[1]): trees.append(BVHTree.FromPolygons([q.matrix_world @ v.co for v in q.data.vertices], [tuple(p.vertices) for p in q.data.polygons]))
        def fuera(X, d=.0055):
            for t in trees:
                for i, q in enumerate(X):
                    at, n, _, far = t.find_nearest(Vector(q), .05)
                    if at is not None and (Vector(q) - at).dot(n) < d: X[i] = at + n * d
        me = self.o.data; E = np.array([e.vertices[:] for e in me.edges]); use = np.zeros(len(E), int); idx = {tuple(sorted(e)): i for i, e in enumerate(E.tolist())}
        for f in self.F:
            for a, b in zip(f, f[1:] + f[:1]): use[idx[tuple(sorted((a, b)))]] += 1
        rim = np.zeros(len(self.xyz), bool); rim[E[use == 1].ravel()] = True; ok = (use == 1) | ~(rim[E].all(1)); A, B = E[ok].T; onlyrim = use[ok] == 1; X = self.xyz.astype(float)
        for vuelta in range(vueltas):
            S, n = np.zeros_like(X), np.zeros(len(X))
            for p, q in ((A, B), (B, A)): w = np.where(rim[p] & ~onlyrim, 0., 1.); np.add.at(S, p, X[q] * w[:, None]); np.add.at(n, p, w)
            X = X + .5 * (S / np.maximum(n, 1)[:, None] - X) * (n > 0)[:, None]
            if vuelta % 3 == 2: fuera(X)
        self.xyz = X; [setattr(v, "co", q) for v, q in zip(me.vertices, X)]; me.update()

    def sobre(self, pts, side=0, alto=.0):
        """Lleva puntos del patrón a la tela ya caída."""
        from scipy.spatial import cKDTree
        me = self.o.data; tri = np.array([f for f, s in zip(self.F, self.side) if s == side]); A = self.flat[tri]; cen = cKDTree(A.mean(1)); nor = np.array([v.normal[:] for v in me.vertices]); out = []
        for q in pts:
            q = np.array(q, float); best = None
            for i in cen.query(q, 24)[1]:
                a, b, c = A[i]; m = np.array([b - a, c - a]).T
                if abs(np.linalg.det(m)) < 1e-14: continue
                u, v = np.linalg.solve(m, q - a); w = np.array([1 - u - v, u, v]); bad = -min(0, w.min())
                if best is None or bad < best[0]: best = (bad, i, w)
                if bad == 0: break
            _, i, w = best; w = np.clip(w, 0, 1); w /= w.sum(); n = (nor[tri[i]] * w[:, None]).sum(0); n /= np.linalg.norm(n) or 1; p = (self.xyz[tri[i]] * w[:, None]).sum(0); out.append(p + n * alto)
        return [Vector(p) for p in out]

    def parche(self, name, poly, mat, alto=.004, step=.006, side=0, uv=None, grueso=.0025):
        """Pieza cosida encima (bolsillo, etiqueta), con la misma caída de la tela."""
        x0, y0, x1, y1 = poly.bounds; ring = igualar(list(poly.exterior.coords), step)[:-1]; X, Y = np.meshgrid(np.arange(x0, x1, step), np.arange(y0, y1, step)); Q = np.c_[X.ravel(), Y.ravel()]; Q = Q[contains_xy(poly.buffer(-step * .6), Q)]; n = len(ring); v, _, f, *_ = delaunay_2d_cdt([Vector(q) for q in ring] + [Vector(q) for q in Q], [(i, (i + 1) % n) for i in range(n)], [], 1, 1e-6); d = distance(poly.exterior, points(np.array([[q.x, q.y] for q in v]))); base = self.sobre(v, side, 0); top = self.sobre(v, side, 1); P = [a + (b - a) * (alto * min(1, .35 + e / .012)) for a, b, e in zip(base, top, d)]
        me = bpy.data.meshes.new(name); me.from_pydata([tuple(p) for p in P], [], f); u = me.uv_layers.new(name="UVMap")
        for q in me.polygons:
            q.use_smooth = True
            for li in q.loop_indices: p = v[me.loops[li].vertex_index]; u.data[li].uv = uv(p.x, p.y) if uv else self.uv(p.x, p.y)
        o = M.link(me, name, mat); m = o.modifiers.new("s", "SOLIDIFY"); m.thickness = grueso; m.offset = 1; return o


def ancho(t, size, w=800):
    f = M.FONT.get(w) or (words(t, 0, 0, 1, "#000", w), M.FONT[w])[1]; m = f.getBestCmap(); return sum(f["hmtx"][m[ord(c)]][0] for c in t) * size / f["head"].unitsPerEm * .975


def centro(t, y, size, c, w=800, x=0.): return words(t, X(x) - ancho(t, size, w) / 2, Y(y), size, C.get(c, c), w)


# ---------- tela ----------
PX = 1000 / 1.4                                                                    # el dibujo cubre 1,4 m
def X(x): return (x / 1.4 + .5) * 1000
def Y(y): return 1000 - (y + .10) / 1.4 * 1000
def ruta(g): return "M" + "L".join(f"{X(x):.2f} {Y(y):.2f}" for x, y in g.coords)


def banda(line, w, n=1.55, tono="#fff", fondo="#5c5c5c"):
    """Canalé: rayas perpendiculares al borde."""
    L = line.length; k = round(L / (n * .00285)); o = f'<path d="{ruta(line)}" fill="none" stroke="{fondo}" stroke-width="{2 * w * PX:.2f}"/>'; d = ""
    for i in range(k + 1):
        s = i / k * L; a, b = line.interpolate(max(0, s - .002)), line.interpolate(min(L, s + .002)); p = line.interpolate(s); t = Vector((b.x - a.x, b.y - a.y)).normalized(); e = Vector((-t.y, t.x)) * w; d += f"M{X(p.x - e.x):.2f} {Y(p.y - e.y):.2f}L{X(p.x + e.x):.2f} {Y(p.y + e.y):.2f}"
    return o + f'<path d="{d}" stroke="{tono}" stroke-width="{.0021 * PX:.2f}" fill="none"/>'


def relieve(pr, side, canale=(), dobladillo=(), costuras=(), pespunte=(), extra=""):
    """Mapa de alturas de un lado: canalé, costuras hundidas y pespuntes dobles."""
    gris = '<rect width="1000" height="1000" fill="#808080"/>'; o = ""
    hundir = lambda L: f'<path d="{ruta(L)}" fill="none" stroke="#9a9a9a" stroke-width="{.013 * PX:.2f}"/><path d="{ruta(L)}" fill="none" stroke="#101010" stroke-width="{.0026 * PX:.2f}"/>'
    punt = lambda L: f'<path d="{ruta(L)}" fill="none" stroke="#5a5a5a" stroke-width="{.0034 * PX:.2f}"/><path d="{ruta(L)}" fill="none" stroke="#fff" stroke-width="{.0017 * PX:.2f}" stroke-dasharray="{.0034 * PX:.2f} {.0019 * PX:.2f}" stroke-linecap="round"/>'
    par = lambda L, d: [g for q in d for g in [L.parallel_offset(q, "left"), L.parallel_offset(q, "right")] if not g.is_empty and g.geom_type == "LineString"]
    for L in costuras: o += hundir(L)
    for L, w in canale:
        o += banda(L, w); inner = [g for g in par(L, (w,)) if pr.poly[side].buffer(.001).contains(g.interpolate(.5, normalized=True))]; o += "".join(hundir(g) for g in inner) + "".join(punt(g) for g in par(L, (w + .006,)) if pr.poly[side].contains(g.interpolate(.5, normalized=True)))
    for L in dobladillo:
        for g in par(L, (.021, .0265)):
            if pr.poly[side].contains(g.interpolate(.5, normalized=True)): o += punt(g)
    for L in pespunte: o += punt(L)
    return art(f"rel{side}{id(pr)}", 1000, 1000, gris + o + extra, px=PXD)


def tela(name, color, dibujo=None, rel=None, trama="cotton_jersey", rep=5., fuerza=1., brillo=.3, tinta=.6, hondo=.0036, alfa=None):
    """Tejido con trama escaneada, tinta encima y costuras en relieve. Todo sobre las coordenadas del patrón."""
    f = M.assets.surface(trama); m = bpy.data.materials.new(name); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; b = n["Principled BSDF"]; b.inputs["Roughness"].default_value = .93; b.inputs["Specular IOR Level"].default_value = .25; b.inputs["Sheen Weight"].default_value = brillo; b.inputs["Sheen Roughness"].default_value = .45; b.inputs["Sheen Tint"].default_value = tuple(min(1, .35 + q) for q in rgb(color)[:3]) + (1,)
    uv = n.new("ShaderNodeUVMap"); uv.uv_map = "UVMap"; mp = n.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (rep,) * 3; l.new(uv.outputs[0], mp.inputs[0])
    def tex(p, vec, data=True, clip=False):
        t = n.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(p, check_existing=True) if isinstance(p, str) else p; t.extension = "EXTEND" if clip else "REPEAT"; l.new(vec, t.inputs[0])
        if data: t.image.colorspace_settings.name = "Non-Color"
        return t
    col = tex(f["color"], mp.outputs[0]); bw = n.new("ShaderNodeRGBToBW"); l.new(col.outputs[0], bw.inputs[0]); from PIL import Image; g = np.asarray(Image.open(f["color"]).convert("L").resize((128, 128))) / 255.; k = n.new("ShaderNodeMapRange"); k.inputs[1].default_value = float(g.mean() - 2.2 * g.std()); k.inputs[2].default_value = float(g.mean() + 2.2 * g.std()); k.inputs[3].default_value = .5; k.inputs[4].default_value = 1.42; l.new(bw.outputs[0], k.inputs[0])
    base = n.new("ShaderNodeMix"); base.data_type = "RGBA"; base.inputs[6].default_value = rgb(color); base.inputs[0].default_value = 0; ink = None
    if dibujo: ink = tex(dibujo, uv.outputs[0], False, True); ink.extension = "CLIP"; l.new(ink.outputs[0], base.inputs[7]); l.new(ink.outputs[1], base.inputs[0])
    mul = n.new("ShaderNodeMix"); mul.data_type = "RGBA"; mul.blend_type = "MULTIPLY"; mul.inputs[0].default_value = 1; l.new(base.outputs[2], mul.inputs[6]); hz = n.new("ShaderNodeTexNoise"); hz.inputs["Scale"].default_value = 420; hz.inputs["Detail"].default_value = 3; hm = n.new("ShaderNodeMapping"); hm.inputs["Scale"].default_value = (1, .42, 1); l.new(uv.outputs[0], hm.inputs[0]); l.new(hm.outputs[0], hz.inputs["Vector"]); hr = n.new("ShaderNodeMapRange"); hr.inputs[1].default_value = .3; hr.inputs[2].default_value = .7; hr.inputs[3].default_value = .68; hr.inputs[4].default_value = 1.36; l.new(hz.outputs[0], hr.inputs[0]); kk = n.new("ShaderNodeMath"); kk.operation = "MULTIPLY"; l.new(k.outputs[0], kk.inputs[0]); l.new(hr.outputs[0], kk.inputs[1]); k = kk   # jaspeado del hilo
    cc = n.new("ShaderNodeCombineColor"); [l.new(k.outputs[0], cc.inputs[i]) for i in range(3)]; l.new(cc.outputs[0], mul.inputs[7]); l.new(mul.outputs[2], b.inputs["Base Color"])
    if ink: r = n.new("ShaderNodeMix"); r.inputs[2].default_value = .93; r.inputs[3].default_value = tinta; l.new(ink.outputs[1], r.inputs[0]); l.new(r.outputs[0], b.inputs["Roughness"])
    prev = None
    if rel: t = tex(rel, uv.outputs[0], True, True); u = n.new("ShaderNodeBump"); u.name = "Costura"; u.inputs["Strength"].default_value = 1; u.inputs["Distance"].default_value = hondo * ESC; l.new(t.outputs[0], u.inputs["Height"]); prev = u
    if "height" in f:
        u = n.new("ShaderNodeBump"); u.inputs["Strength"].default_value = fuerza; u.inputs["Distance"].default_value = .0018 * ESC; l.new(tex(f["height"], mp.outputs[0]).outputs[0], u.inputs["Height"])
        if prev: l.new(prev.outputs[0], u.inputs["Normal"])
        prev = u
    if prev: l.new(prev.outputs[0], b.inputs["Normal"])
    if alfa: t = tex(alfa, uv.outputs[0], True, True); l.new(t.outputs[0], b.inputs["Alpha"])
    b.inputs["Roughness"].default_value = max(.61, b.inputs["Roughness"].default_value); return m


def yeso(c="#d9d3c8"):
    m = material("maniqui", c, .62); return m


def etiqueta(pr, y, texto="OLEA"):
    """Etiqueta tejida por dentro del cuello."""
    w, h = .026, .034; a = art("etq", 100, 130, f'<rect width="100" height="130" fill="{C["hueso"]}"/>' + M.mark(50, 48, 30, C["noche"]) + words("60 SUR", 21, 108, 17, C["noche"], 700), px=600); m = material("etq", "hueso", .8, image=a)
    c = Vector((0, y)); P = pr.sobre([(x * w + c.x, z * h + c.y) for z in (-1, 0, 1) for x in (-1, 0, 1)], 1, -.0035); me = bpy.data.meshes.new("etq"); me.from_pydata([tuple(p) for p in P], [], [(j * 3 + i, j * 3 + i + 1, (j + 1) * 3 + i + 1, (j + 1) * 3 + i) for j in range(2) for i in range(2)]); u = me.uv_layers.new(name="UVMap")
    for q in me.polygons:
        for li in q.loop_indices: i = me.loops[li].vertex_index; u.data[li].uv = (i % 3 / 2, i // 3 / 2)
    o = M.link(me, "etq", m); s = o.modifiers.new("s", "SOLIDIFY"); s.thickness = .0008; s.offset = 0; return o


def foto(name, pr, cosas, floor, cuerpo, ver=False, eye=(-1.15, -8.4, .35), look=(0, 0, 0), lens=82, z=OUT_Z, grueso=.0016, key=(-4.4, -2.3, 3.0), power=2.0, size=1.5, giro=0.):
    """Escala la prenda a la escena, pone luz y revela."""
    top = bpy.data.objects.new("todo", None); bpy.context.scene.collection.objects.link(top)
    for o in [pr.o, *cosas, *([cuerpo[0], *cuerpo[1]] if cuerpo else [])]:
        for m in list(o.modifiers):
            if m.type == "COLLISION": o.modifiers.remove(m)
        o.parent = top
    if cuerpo and ver:
        # Lo que queda debajo de la tela se hunde un poco: el maniquí nunca atraviesa la prenda.
        from mathutils.bvhtree import BVHTree
        bpy.context.view_layer.update(); t = BVHTree.FromPolygons([Vector(q) for q in pr.xyz], [tuple(f) for f in pr.F])
        for q in (cuerpo[0], *cuerpo[1]):
            w = q.matrix_world.copy(); r = w.to_3x3()
            pts, nor = [v.co.copy() for v in q.data.vertices], [v.normal.copy() for v in q.data.vertices]
            for v, c, m in zip(q.data.vertices, pts, nor):
                at, no = w @ c, (r @ m).normalized()
                if t.ray_cast(at - no * .012, no, .06)[0] is not None: v.co = c - m * .010
            q.data.update()
    if cuerpo and not ver: [bpy.data.objects.remove(o) for o in (cuerpo[0], *cuerpo[1])]
    # La subdivisión se calcula una sola vez y se fija: dejarla viva duplica la memoria al trazar.
    m = pr.o.modifiers.new("l", "SUBSURF"); m.levels = 1; me = bpy.data.meshes.new_from_object(pr.o.evaluated_get(bpy.context.evaluated_depsgraph_get())); pr.o.modifiers.remove(m); pr.o.data = me; bpy.context.view_layer.update()
    m = pr.o.modifiers.new("s", "SOLIDIFY"); m.thickness = grueso; m.offset = 0
    top.scale = (ESC,) * 3; top.location = (0, 0, z * ESC); top.rotation_euler[2] = giro
    M.shoot(name)


def escena(floor, eye=(-1.15, -8.4, .35), look=(0, 0, 0), lens=82, key=(-4.4, -2.3, 3.0), power=2.0, size=1.5):
    M.stage(floor, eye, look, lens, key=key, power=power, size=size); f = bpy.data.objects["fondo"]; f.location[2] = -2.9


# ---------- piezas ----------
PASO = .016 if M.DRAFT else .0095; CUADROS = 48 if M.DRAFT else 84


def clase_camiseta(name, floor, color, dibujo, ver=True, espalda=None, trama="cotton_jersey", px=4096, **k):
    """Camiseta de algodón pesado, corte ancho de los noventa."""
    escena(floor); cuerpo = maniqui(yeso()); p = patron(); pr = Prenda(p, cuello_redondo(p["cuello"]), PASO, seed=k.pop("seed", 3)); pr.vestir(cuerpo, CUADROS, elastico=((pr.neck[0], .020, .08), (pr.neck[1], .020, .08)))
    for q, d in enumerate((dibujo, espalda)): pr.o.data.materials.append(tela(f"tela{q}", color, art(f"{name}{q}", 1000, 1000, d, px=px) if d else None, relieve(pr, q, canale=((pr.neck[q], .019),), dobladillo=(pr.hem, *pr.cuffs), costuras=pr.seams), trama=trama))
    foto(name, pr, [etiqueta(pr, .685)], floor, cuerpo, ver=ver, **k)


def camiseta(): clase_camiseta("camiseta", "hielo", "noche", marca_nacar(500, Y(.47), 104, "noche", "marea"))


def frase(): clase_camiseta("frase", "rojo", "hueso", "".join(words(t, X(-.140), Y(.535 - i * .052), 36, C["noche"], 800) for i, t in enumerate(("Aquí no hay", "osos. Ya", "preguntaron."))) + marca_nacar(X(-.124), Y(.372), 15, "hueso", "trenza"), giro=-.08)


def noche():
    import base64, io; from PIL import Image
    i = Image.open(M.ROOT / "public/studio/galeria/mar-gerlache.webp").convert("RGB"); i = i.crop((int(i.width * .04), int(i.height * .14), int(i.width * .96), i.height)); i = i.resize((1500, round(1500 * i.height / i.width))); a = np.asarray(i).astype(float); i = Image.fromarray(np.clip(a * 1.5, 0, 255).astype("uint8")); b = io.BytesIO(); i.save(b, "PNG"); w = .29 * PX; h = w * .98
    clase_camiseta("noche", "aurora", "#0b0b12", f'<image x="{X(-.145):.1f}" y="{Y(.56):.1f}" width="{w:.1f}" height="{h:.1f}" preserveAspectRatio="xMidYMid slice" xlink:href="data:image/png;base64,{base64.b64encode(b.getvalue()).decode()}" xmlns:xlink="http://www.w3.org/1999/xlink"/>' + words("Seis meses de noche.", X(-.143), Y(.238), 22, "#f1edff", 700) + words("Y tú con sueño.", X(-.143), Y(.212), 15, C["aurora"], 500), giro=-.05)


def cifras():
    """Estampado completo: cada número es un dato de hielo marino."""
    d = concha("digitos_gordos", 0, 0, 500) + concha("digitos_gordos", 500, 0, 500) + concha("digitos_gordos", 0, 500, 500) + concha("digitos_gordos", 500, 500, 500); clase_camiseta("cifras", "aurora", "#0a0a12", d, espalda=d, giro=.28)


def manga():
    """Manga larga vista por la espalda: la costa repetida como un disco y letra en los brazos."""
    escena("verde"); cuerpo = maniqui(yeso(), 45); p = patron(manga=.56, boca=.105, angulo=45, sisa=(.266, .455), hombro=(.240, .690)); pr = Prenda(p, cuello_redondo(p["cuello"]), PASO, seed=5); pr.vestir(cuerpo, CUADROS, baja=34., elastico=((pr.neck[0], .020, .08), (pr.neck[1], .020, .08), *((c, .045, .22) for c in pr.cuffs)))
    arm = lambda sg, t: f'<g transform="translate({X(sg * .268):.1f} {Y(.610):.1f}) rotate({45 if sg > 0 else -45})">{words(t, 14 if sg > 0 else -14 - ancho(t, 34, 900), 8, 34, C["amarillo"], 900)}</g>'
    back = f'<g transform="translate({500 - 112:.0f} {Y(.455) - 112:.0f}) scale(2.24)">{M.rings(50, 50, .60, ("hueso", "naranja", "noche", "rosa", "turquesa"), 9, 7.4)}</g>' + centro("al sur de todo", .215, 32, "hueso") + arm(1, "SIN VECINOS") + arm(-1, "29 PAÍSES VOTAN")
    for q, d in enumerate((None, back)): pr.o.data.materials.append(tela(f"tela{q}", "#101019", art(f"manga{q}", 1000, 1000, d, px=PXD) if d else None, relieve(pr, q, canale=((pr.neck[q], .019), *((c, .045) for c in pr.cuffs)), dobladillo=(pr.hem,), costuras=pr.seams)))
    foto("manga", pr, [], "verde", cuerpo, ver=True, giro=math.pi - .04, z=-.385)


def sudadera():
    """Capucha puesta y nadie adentro. Felpa pesada, bolsillo canguro y cordones."""
    global PXD; PXD = 2800
    escena("rosa", eye=(-.9, -9.2, .45), lens=72); cuerpo = maniqui(yeso(), 45); p = patron(angulo=45, hombro=(.27, .69), cuello=(.118, .735), sisa=(.288, .43), manga=.555, boca=.112); p["costura"][1] = p["costura"][1][:-1] + curva([(.118, .735), (.128, .765), (.160, .83), (.168, .92), (.138, 1.01), (.075, 1.058), (0, 1.07)])
    cara = Polygon([(.098 * math.cos(a) * (1 - .10 * math.sin(a)), .895 + (.118 if math.sin(a) > 0 else .150) * math.sin(a)) for a in (i / 60 * math.tau for i in range(60))]); bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=1, location=(0, .004, .925)); head = bpy.context.object; head.scale = (.088, .108, .148); bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    pr = Prenda(p, None, PASO, agujero=cara, fondo=.165, seed=5); face = LineString(list(cara.exterior.coords)); pr.vestir(cuerpo, CUADROS, rigidez=1.5, masa=.34, baja=33., elastico=((pr.hem, .055, .14), *((c, .055, .30) for c in pr.cuffs)), extra=(head,), plancha=3); bpy.data.objects.remove(head)
    ink = f'<g transform="translate({X(-.140):.1f} {Y(.585):.1f}) scale(2.0)">{M.fantasma()}</g>' + centro("MUERTO DE FRÍO", .305, 21.5, "#f7f4ea", 900) + centro("gracias por preguntar", .284, 11.5, "rosa", 600); fel = dict(trama="jogging_melange", rep=4.5, fuerza=1., brillo=.4)
    for q in (0, 1): pr.o.data.materials.append(tela(f"tela{q}", "#282835", art("sud", 1000, 1000, ink, px=PXD) if q == 0 else None, relieve(pr, q, canale=((pr.hem, .055), *((c, .055) for c in pr.cuffs)), costuras=pr.seams[:1] + pr.seams[2:3], pespunte=[face.parallel_offset(.022, "left")] if q == 0 else ()), **fel))
    bol = Polygon([(-.155, .062), (.155, .062), (.160, .120), (.105, .222), (-.105, .222), (-.160, .120)]); edge = LineString(list(bol.buffer(-.007).exterior.coords)); pocket = pr.parche("bolsillo", bol, tela("bolsillo", "#282835", None, relieve(pr, 0, pespunte=(edge,)), **fel), alto=.010, grueso=.0035); cosas = [pocket]
    cord = material("cordon", "hueso", .9, weave=.6, scale=900); met = material("ojal", "#cfd3da", .2, metal=1)
    for sg in (1, -1):
        path = [(sg * .040, .742), (sg * .041, .728), (sg * .046, .68), (sg * (.050 + .006 * (sg > 0)), .63), (sg * .046, .575 - .018 * (sg > 0))]; P = pr.sobre(path, 0, .0055); P[0] = pr.sobre(path[:1], 0, .0)[0]; cosas.append(M.tube("cordon", [tuple(q) for q in P], .0030, cord)); e = P[-1]; cosas.append(M.tube("punta", [tuple(e), (e.x + .001, e.y, e.z - .022)], .0036, met)); ring, = pr.sobre(path[:1], 0, .002); n = (pr.sobre(path[:1], 0, .01)[0] - ring).normalized(); r = M.lathe("ojal", [(.0035, .0002), (.0045, .0016), (.0068, .0012), (.0074, 0)], met, n=40); r.location = ring; r.rotation_euler = n.to_track_quat("Z", "Y").to_euler(); cosas.append(r)
    foto("sudadera", pr, cosas, "rosa", cuerpo, ver=False, z=-.49, grueso=.0034, giro=.12, eye=(-1.1, -9.2, .5))


def liga():
    """Camiseta de baloncesto Liga Polar: malla, vivos gordos y número de datos."""
    escena("amarillo"); cuerpo = maniqui(yeso()); w = .285; ar = curva([(w, .40), (.236, .445), (.196, .53), (.180, .62), (.172, .70)]); p = dict(costura=[curva([(w + .004, -.02), (w, .15), (w, .3), (w, .40)]), curva([(.172, .70), (.14, .714), (.105, .728)])], puno=ar, bajo=-.02, cuello=(.105, .728), ancho=w + .004)
    pr = Prenda(p, (curva([(.105, .728), (.088, .665), (.045, .605), (0, .588)]), curva([(.105, .728), (.07, .698), (0, .69)])), PASO, seed=4); pr.vestir(cuerpo, CUADROS, rigidez=.6, elastico=((pr.neck[0], .016, .06), (pr.neck[1], .016, .06), *((c, .015, .08) for c in pr.cuffs)))
    def dib(q):
        def viv(L, r): return "".join(f'<path d="{ruta(L)}" fill="none" stroke="{C.get(c, c)}" stroke-width="{2 * t * PX:.2f}"/>' for t, c in r)
        r = random.Random(3); side = ""
        for sg in (1, -1): side += f'<path d="M{X(sg * .175)} {Y(-.05)}C{X(sg * .20)} {Y(.12)} {X(sg * .235)} {Y(.25)} {X(sg * .226)} {Y(.47)}H{X(sg * .34)}V{Y(-.05)}Z" fill="{C["turquesa"]}"/><path d="M{X(sg * .175)} {Y(-.05)}C{X(sg * .20)} {Y(.12)} {X(sg * .235)} {Y(.25)} {X(sg * .226)} {Y(.47)}" fill="none" stroke="{C["naranja"]}" stroke-width="9"/><path d="M{X(sg * .186)} {Y(-.05)}C{X(sg * .211)} {Y(.12)} {X(sg * .246)} {Y(.25)} {X(sg * .237)} {Y(.47)}" fill="none" stroke="{C["hueso"]}" stroke-width="4"/>'
        num = lambda c, dx, dy, sw: f'<g transform="translate({dx} {dy})" stroke="{c}" stroke-width="{sw}" stroke-linejoin="round" paint-order="stroke">{words("60", 0, 0, 176, c, 900)}</g>'; nx, ny = 500 - ancho("60", 176, 900) / 2, Y(.150); mask = words("60", nx, ny, 176, "#000", 900).replace("fill=", "data-f="); clip = "".join(f'<clipPath id="n{j}">{m}</clipPath><g clip-path="url(#n{j})">{concha("digitos_gordos", nx - 20, ny - 190, 300)}</g>' for j, m in enumerate(re_paths(mask)))
        name = centro("LIGA POLAR", .365, 29, "hueso", 900)
        return side + num("naranja" if 0 else C["rosa"], nx + 9, ny + 9, 15) + num(C["hueso"], nx, ny, 15) + clip + name + viv(pr.neck[q], ((.0165, "hueso"), (.012, "naranja"), (.0065, "turquesa"))) + "".join(viv(c, ((.0155, "hueso"), (.011, "naranja"), (.006, "turquesa"))) for c in pr.cuffs)
    hoyos = f'<defs><pattern id="h" width="4.2" height="4.2" patternUnits="userSpaceOnUse"><circle cx="1.05" cy="1.05" r=".62" fill="#000"/><circle cx="3.15" cy="3.15" r=".62" fill="#000"/></pattern></defs><rect width="1000" height="1000" fill="url(#h)" opacity=".75"/>'
    for q in (0, 1): pr.o.data.materials.append(tela(f"tela{q}", "violeta", art(f"liga{q}", 1000, 1000, dib(q), px=PXD), relieve(pr, q, canale=((pr.neck[q], .016), *((c, .015) for c in pr.cuffs)), dobladillo=(pr.hem,), costuras=pr.seams, extra=hoyos), fuerza=.25, brillo=.12, tinta=.62, hondo=.0028))
    foto("liga", pr, [etiqueta(pr, .66)], "amarillo", cuerpo, ver=True, giro=.04, z=-.37)


def re_paths(svg):
    import re; return re.findall(r"<path[^>]*/>", svg)


def bolsa():
    """Bolsa de lona colgada de una percha: el peso hace los pliegues."""
    escena("violeta", eye=(-1.6, -8.6, .3), lens=104); w, h = .20, .40; p = dict(costura=[[(0, 0), (w * .5, 0), (w - .012, .001), (w, .012), (w, h * .5), (w, h)]], bajo=0, ancho=w, cerrado=True); top = [(w, h), (w * .5, h), (0, h)]; pr = Prenda(p, (top, top), .012 if M.DRAFT else .008, fondo=.045, abre=.08, seed=9)
    o = pr.o; g = o.vertex_groups.new(name="fijo"); hang = []
    for i, (x, y) in enumerate(pr.flat):
        if y > h - .030 and .055 < abs(x) < .092: g.add([i], 1, "REPLACE")
    me = o.data; o.shape_key_add(name="puesta"); k = o.shape_key_add(name="plana"); [setattr(k.data[i], "co", (x, 0, y)) for i, (x, y) in enumerate(pr.flat)]; k.value = 0; bpy.context.view_layer.objects.active = o; m = o.modifiers.new("tela", "CLOTH"); c = m.settings; c.quality = 8; c.mass = .5; c.tension_stiffness = c.compression_stiffness = 30; c.shear_stiffness = 14; c.bending_stiffness = 1.2; c.air_damping = 2; c.vertex_group_mass = "fijo"; c.rest_shape_key = k; c.use_pressure = True; c.uniform_pressure_force = .55; m.collision_settings.use_self_collision = True; m.collision_settings.self_distance_min = .003; s = bpy.context.scene; n = 50 if M.DRAFT else 80; s.frame_end = m.point_cache.frame_end = n
    for i in range(1, n + 1): s.frame_set(i)
    done = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); o.modifiers.clear(); o.shape_key_clear(); o.data = done; pr.xyz = np.array([v.co[:] for v in done.vertices]); lona = dict(trama="hessian_380", rep=9., fuerza=.9, brillo=.1)
    fold = LineString([(-w, h - .034), (w, h - .034)]); art_ = marca_nacar(500, Y(.185), 88, "hueso", "digitos_gordos") + centro("carga con todo", .034, 27, "noche")
    for q in (0, 1): pr.o.data.materials.append(tela(f"tela{q}", "#efe7d6", art("bol", 1000, 1000, art_, px=PXD) if q == 0 else None, relieve(pr, q, costuras=pr.seams, pespunte=(fold, LineString([(-w, h - .003), (w, h - .003)]))), **lona))
    strap = tela("cinta", "#efe7d6", None, None, **lona); cosas = []; hook = Vector((0, .02, h + .30)); half = .0135
    for q in (0, 1):
        pts = []
        for sg in (-1, 1):
            leg = pr.sobre([(sg * .0735, h - .05), (sg * .0735, h - .025), (sg * .0735, h - .004)], q, .0025); up = [leg[-1].lerp(hook + Vector((sg * .018, (q - .5) * .012, 0)), t) + Vector((0, (q - .5) * .012 * math.sin(math.pi * t), 0)) for t in (.15, .35, .55, .75, .9)]; line = leg + up; pts += line if sg < 0 else [hook + Vector((-.010, (q - .5) * .012, .010)), hook + Vector((.010, (q - .5) * .012, .010))] + line[::-1]
        P = curva([tuple(v) for v in pts], 8) if False else [tuple(v) for v in pts]; from scipy.interpolate import make_interp_spline
        A = np.array(P); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(A, axis=0), axis=1))]; A = make_interp_spline(d, A, k=2)(np.linspace(0, d[-1], 160)); V, F = [], []
        for i, a in enumerate(A):
            t = Vector(A[min(159, i + 1)] - A[max(0, i - 1)]).normalized(); side = Vector((0, 1, 0)).cross(t).normalized(); V += [tuple(Vector(a) + side * half * j) for j in (-1, -.5, 0, .5, 1)]
        F = [(i * 5 + j, i * 5 + j + 1, (i + 1) * 5 + j + 1, (i + 1) * 5 + j) for i in range(159) for j in range(4)]; me = bpy.data.meshes.new("asa"); me.from_pydata(V, [], F); u = me.uv_layers.new(name="UVMap")
        for f in me.polygons:
            f.use_smooth = True
            for li in f.loop_indices: v = me.loops[li].vertex_index; u.data[li].uv = (.3 + (v % 5) / 4 * .0193, (v // 5) / 159 * d[-1] / 1.4)
        a = M.link(me, "asa", strap); z = a.modifiers.new("s", "SOLIDIFY"); z.thickness = .0026; z.offset = 0; cosas.append(a)
    peg = M.lathe("percha", [(0, 0), (.011, 0), (.011, .10), (.019, .104), (.021, .110), (.019, .118), (0, .121)], material("madera", "#a9743f", .5), n=64); peg.rotation_euler = (math.pi / 2, 0, 0); peg.location = (0, .085, hook.z - .002); cosas.append(peg); M.scan(bpy.data.materials["madera"], M.OAK, 6, normal=.5, tint="propio", colour=1, rough=(.35, .6))
    # Pared cercana para que cuelgue de algo.
    bpy.ops.mesh.primitive_plane_add(size=12, location=(0, .085 * ESC, 0), rotation=(math.pi / 2, 0, 0)); bpy.context.object.data.materials.append(material("pared", "#b9aeb4", .9)); foto("bolsa", pr, cosas, "violeta", None, z=-.345, grueso=.0016, eye=(-1.6, -8.6, .3))


TODAS = ("camiseta", "frase", "noche", "cifras", "manga", "sudadera", "liga", "bolsa")
