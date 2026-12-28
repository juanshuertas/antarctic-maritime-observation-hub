# SPDX-License-Identifier: AGPL-3.0-or-later
"""Calzado y bloques de OLEA. El tenis se arma como uno real: horma, paneles cosidos encima, lengüeta gorda y suela de copa."""
import math, random
import bpy, bmesh, numpy as np
from mathutils import Matrix, Vector
from mathutils.geometry import delaunay_2d_cdt
from shapely import contains_xy, distance, points
from shapely.geometry import LineString, Polygon
import merch as M
from merch import C, art, concha, link, lathe, material, nacarado, rgb, scan, terrazzo, tube, words, circle
from prendas import curva, igualar
from joyas import slab

TAU = math.tau; sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(max(0., min(1., (x - a) / (b - a))))


def interp(tab):
    from scipy.interpolate import PchipInterpolator
    a = np.array(tab, float); f = PchipInterpolator(a[:, 0], a[:, 1]); lo, hi = a[0, 0], a[-1, 0]; return lambda x: float(f(max(lo, min(hi, x))))


def gamuza(name, c):
    m = material(name, c, .95, sheen=.45); n, l = m.node_tree.nodes, m.node_tree.links; b = n["Principled BSDF"]; co = n.new("ShaderNodeTexCoord"); z = n.new("ShaderNodeTexNoise"); z.inputs["Scale"].default_value = 95; z.inputs["Detail"].default_value = 5; w = n.new("ShaderNodeTexNoise"); w.inputs["Scale"].default_value = 3.4; w.inputs["Detail"].default_value = 5; u = n.new("ShaderNodeBump"); u.inputs["Strength"].default_value = .55; u.inputs["Distance"].default_value = .012; k = n.new("ShaderNodeMix"); k.data_type = "RGBA"; a = np.array(rgb(c)[:3]); k.inputs[6].default_value = (*(a * .62), 1); k.inputs[7].default_value = (*np.clip(a * 1.25 + .01, 0, 1), 1)
    for q in (z, w): l.new(co.outputs["Object"], q.inputs["Vector"])
    l.new(z.outputs[0], u.inputs["Height"]); l.new(u.outputs[0], b.inputs["Normal"]); l.new(w.outputs[0], k.inputs[0]); l.new(k.outputs[2], b.inputs["Base Color"]); return m


def datos(name):
    """Tela estampada con dígitos vivos, sobre las coordenadas del panel."""
    import cairosvg; from pathlib import Path
    p = M.T / "digitos_lado.png"
    if not p.exists(): cairosvg.svg2png(url=str(Path(__file__).parent / "texturas/digitos_gordos.svg"), write_to=str(p), output_width=2048)
    m = material(name, "blanco", .3, coat=.35); n, l = m.node_tree.nodes, m.node_tree.links; b = n["Principled BSDF"]; u = n.new("ShaderNodeUVMap"); u.uv_map = "UVMap"; mp = n.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (3.1, 3.1, 1); mp.inputs["Location"].default_value = (0, .33, 0); t = n.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(str(p), check_existing=True); g = n.new("ShaderNodeGamma"); g.inputs[1].default_value = .72; l.new(u.outputs[0], mp.inputs[0]); l.new(mp.outputs[0], t.inputs[0]); l.new(t.outputs[0], g.inputs[0]); l.new(g.outputs[0], b.inputs["Base Color"]); b.inputs["Thin Film Thickness"].default_value = 420; b.inputs["Thin Film IOR"].default_value = 1.5; return m


def lona(name, c, image=None):
    m = material("lienzo" + name, c, .95, image=image); return scan(m, "hessian_380", 1.5, normal=1.3, colour=.5)


def puntadas(pts, normals, mat, largo=.023, hueco=.013, r=.0050):
    """Hilo de verdad: un grano alargado por puntada, en una sola malla."""
    P = np.array(pts, float); N = np.array(normals, float); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; at = lambda s: Vector([np.interp(s, d, P[:, j]) for j in range(3)]); V, F = [], []; n = int(d[-1] / (largo + hueco)); ring, seg = 6, 5
    for i in range(n):
        s = (i + .5) / n * d[-1]; p = at(s); t = (at(min(d[-1], s + .01)) - at(max(0, s - .01))); no = Vector([np.interp(s, d, N[:, j]) for j in range(3)]).normalized()
        if t.length < 1e-6: continue
        t.normalize(); b = no.cross(t).normalized(); k = len(V)
        for a in range(seg):
            u = -1 + 2 * a / (seg - 1); q = r * math.sqrt(max(.04, 1 - u * u))
            for c in range(ring): w = c / ring * TAU; V.append(tuple(p + t * u * largo / 2 + (b * math.cos(w) + no * math.sin(w)) * q))
        F += [(k + a * ring + c, k + a * ring + (c + 1) % ring, k + (a + 1) * ring + (c + 1) % ring, k + (a + 1) * ring + c) for a in range(seg - 1) for c in range(ring)]
    me = bpy.data.meshes.new("hilo"); me.from_pydata(V, [], F); [setattr(p, "use_smooth", True) for p in me.polygons]; return link(me, "hilo", mat)


def cinta(pts, ups, w, t, mat, name="cordon"):
    """Cordón plano: sección ovalada que sigue la superficie."""
    from scipy.interpolate import make_interp_spline
    P, U = np.array(pts, float), np.array(ups, float); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; k = min(3, len(P) - 1); s = np.linspace(0, d[-1], 44); A, B = make_interp_spline(d, P, k=k)(s), np.array([[np.interp(q, d, U[:, j]) for j in range(3)] for q in s]); V, n = [], 14
    for i in range(44):
        q = Vector(A[min(43, i + 1)] - A[max(0, i - 1)]).normalized(); up = Vector(B[i]); up = (up - q * up.dot(q)).normalized(); side = q.cross(up)
        for j in range(n): a = j / n * TAU; c, e = math.cos(a), math.sin(a); V.append(tuple(Vector(A[i]) + side * w * abs(c) ** .7 * (1 if c > 0 else -1) + up * t * abs(e) ** .8 * (1 if e > 0 else -1)))
    F = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(43) for j in range(n)]; me = bpy.data.meshes.new(name); me.from_pydata(V, [], F); [setattr(p, "use_smooth", True) for p in me.polygons]; return link(me, name, mat)


class Zapato:
    """Horma paramétrica. x va del talón a la punta; q sube del piso (0) al borde de arriba (1). 1 unidad son unos 10 cm."""
    X0, X1 = -1.42, 1.46
    def __init__(self, pie=1, alto=False):
        self.pie, self.alto = pie, alto; self.w_ = interp([(-1.42, .0), (-1.40, .11), (-1.34, .21), (-1.22, .30), (-1.0, .355), (-.6, .365), (-.2, .365), (.2, .42), (.6, .495), (.85, .50), (1.05, .465), (1.22, .385), (1.34, .285), (1.42, .165), (1.455, .07), (1.46, 0)]); self.c_ = interp([(-1.42, 0), (-.6, .0), (0, .03), (.6, .035), (1.1, -.03), (1.46, -.10)])
        if alto: self.H = interp([(-1.42, 2.7), (-.35, 2.7), (-.12, 2.2), (.06, 1.55), (.24, 1.12), (.45, .84), (.7, .63), (.95, .52), (1.2, .44), (1.36, .33), (1.44, .18), (1.46, .02)]); self.T = interp([(-1.42, 1.50), (-1.2, 1.44), (-.95, 1.35), (-.7, 1.36), (-.45, 1.46), (-.2, 1.60), (.1, 1.70), (1.46, 1.8)])
        else: self.H = interp([(-1.42, 1.75), (-.35, 1.75), (-.1, 1.36), (.1, 1.08), (.3, .86), (.5, .72), (.7, .60), (.95, .50), (1.2, .43), (1.36, .32), (1.44, .18), (1.46, .02)]); self.T = interp([(-1.42, .86), (-1.25, .82), (-1.0, .70), (-.75, .645), (-.5, .69), (-.25, .82), (0, .98), (.3, 1.05), (1.46, 1.2)])
    def p(self, x): return 2.25 + 1.0 * (1 - sm(-.2, .7, x))
    def punta(self, x): return .13 * max(0, (x - .55) / .9) ** 2 + .03 * max(0, (-1.0 - x) / .4) ** 2
    def hueco(self, x): return .150 if x < .44 else .150 * math.sqrt(max(0, 1 - ((x - .44) / .16) ** 2))
    def tope(self, x):
        w, H, p = max(1e-4, self.w_(x)), self.H(x), self.p(x); g = min(1, self.hueco(x) / w); a = math.acos(min(1, g ** (p / 2))) if g < 1 else 0.; z = min(1, self.T(x) / H); b = math.asin(z ** (p / 2)); a = a if x > -.6 else math.pi / 2; k = 26.; return max(.03, -math.log(math.exp(-k * a) + math.exp(-k * b)) / k) if x < .62 else math.pi / 2
    def s(self, x, q, sg):
        w, H, p = self.w_(x), self.H(x), self.p(x); th = q * self.tope(x); c, e = max(0, math.cos(th)), max(0, math.sin(th)); y = w * c ** (2 / p); z = H * e ** (2 / p); inn = 1 - .10 * (z / 1.6) if not self.alto else 1 - .06 * z; back = (.085 * min(1.25, z / .86) ** 2 - .045 * math.sin(min(1, z / .86) * math.pi)) * (1 - sm(-1.42, -.75, x))
        return Vector((x + back, self.pie * (self.c_(x) + sg * y * inn * (1.03 if sg > 0 else .97)), .235 + self.punta(x) + z))
    def n(self, x, q, sg):
        e = .006; x = max(self.X0 + .02, min(self.X1 - .02, x)); a = self.s(x + e, q, sg) - self.s(x - e, q, sg); b = self.s(x, min(1, q + e), sg) - self.s(x, max(0, q - e), sg); v = a.cross(b); v = v if v.length > 1e-9 else Vector((0, 0, 1)); v.normalize(); ref = Vector((0, self.pie * sg, .6)); return v if v.dot(ref) > 0 else -v
    def malla(self, name, mat, nx=170, nq=40):
        V, F = [], []
        for sg in (1, -1):
            k = len(V)
            for i in range(nx + 1):
                x = self.X0 + (self.X1 - self.X0) * (1 - math.cos(math.pi * i / nx)) / 2
                for j in range(nq + 1): V.append(tuple(self.s(x, j / nq, sg)))
            F += [tuple(k + r for r in ((i * (nq + 1) + j, (i + 1) * (nq + 1) + j, (i + 1) * (nq + 1) + j + 1, i * (nq + 1) + j + 1)[::(1 if sg * self.pie < 0 else -1)])) for i in range(nx) for j in range(nq)]
        me = bpy.data.meshes.new(name); me.from_pydata(V, [], F); u = me.uv_layers.new(name="UVMap"); m_ = (nx + 1) * (nq + 1)
        for p in me.polygons:
            p.use_smooth = True
            for li in p.loop_indices: v = me.vertices[me.loops[li].vertex_index].co; u.data[li].uv = (v.x / 3 + .5, v.z / 3)
        bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0008); bm.to_mesh(me); bm.free(); return link(me, name, mat)
    def panel(self, name, poly, mat, alto=.026, lados=(1, -1), hilo=None, dobles=1, step=.026):
        """Pieza recortada en (x, q) y montada sobre la horma, con canto suave y pespunte."""
        out = []; esc = lambda q: (q[0], q[1] / 1.15)
        ring = igualar([(x, y * 1.15) for x, y in list(poly.exterior.coords)], step)[:-1]; P2 = Polygon(ring).buffer(0); x0, y0, x1, y1 = P2.bounds; X, Y = np.meshgrid(np.arange(x0, x1, step), np.arange(y0, y1, step)); Q = np.c_[X.ravel(), Y.ravel()]; Q = Q[contains_xy(P2.buffer(-step * .55), Q)]; n = len(ring); v, _, f, *_ = delaunay_2d_cdt([Vector(q) for q in ring] + [Vector(q) for q in Q], [(i, (i + 1) % n) for i in range(n)], [], 1, 1e-6); d = distance(P2.exterior, points(np.array([[q.x, q.y] for q in v])))
        for sg in lados:
            V = []
            for q, e in zip(v, d): x, y = esc(q); x = max(self.X0 + .001, min(self.X1 - .001, x)); y = max(0, min(1, y)); inner = y > .985 or y < .015 or x > 1.43; V.append(tuple(self.s(x, y, sg) + self.n(x, y, sg) * alto * (1 if inner else min(1, .25 + (e / .022) ** .6 * .75))))
            me = bpy.data.meshes.new(name); me.from_pydata(V, [], [t if sg * self.pie < 0 else tuple(reversed(t)) for t in f]); u = me.uv_layers.new(name="UVMap")
            for p in me.polygons:
                p.use_smooth = True
                for li in p.loop_indices: q = v[me.loops[li].vertex_index]; u.data[li].uv = ((q.x if sg * self.pie < 0 else -q.x) / 3 + .5, q.y / 3)
            out.append(link(me, name, mat))
            if hilo:
                for k in range(dobles):
                    L = P2.buffer(-.034 - k * .030)
                    for g in (L.geoms if hasattr(L, "geoms") else [L]):
                        run = []; pts = igualar(list(g.exterior.coords), .02)
                        for a, b in pts + [pts[0]]:
                            a, b = esc((a, b)); ok = .05 < b < .955 and a < 1.40
                            if ok: run.append((a, b))
                            if (not ok or (a, b) == esc(pts[0])) and len(run) > 6: out.append(puntadas([self.s(*q, sg) + self.n(*q, sg) * (alto + .001) for q in run], [self.n(*q, sg) for q in run], hilo)); run = []
                            elif not ok: run = []
                        if len(run) > 6: out.append(puntadas([self.s(*q, sg) + self.n(*q, sg) * (alto + .001) for q in run], [self.n(*q, sg) for q in run], hilo))
        return out
    def suela(self, lado, piso, hilo):
        xs = [self.X0 + (self.X1 - self.X0) * (1 - math.cos(math.pi * i / 130)) / 2 for i in range(131)]; ring = [(x, self.pie * (self.c_(x) + sg * self.w_(x) * (1.03 if sg > 0 else .97))) for sg, S in ((1, xs), (-1, xs[-2:0:-1])) for x in S]; base = Polygon(ring).buffer(0); full = igualar(list(base.buffer(.05, quad_segs=24).simplify(.0005).exterior.coords), .022)[:-1]; n = len(full); c = np.array(full); nor = np.roll(c, -1, 0) - np.roll(c, 1, 0); nor = np.c_[nor[:, 1], -nor[:, 0]]; nor /= np.linalg.norm(nor, axis=1)[:, None]; nor *= np.sign((nor * (c - c.mean(0))).sum().item()); V = []; prof = [(-.12, .0), (-.036, .0), (-.010, .016), (-.004, .05), (.0, .13), (-.002, .215), (-.008, .262), (-.022, .282), (-.040, .282), (-.049, .272), (-.054, .24), (-.12, .23)]
        for (x, y), m in zip(full, nor):
            for j, (o, z) in enumerate(prof):
                rib = .010 * max(0, math.sin(z * 150)) * sm(.95, 1.1, x) * (1 if .05 <= z <= .22 else 0); V.append((x + m[0] * (o + rib), y + m[1] * (o + rib), z + self.punta(x)))
        k = len(prof); F = [(i * k + j, ((i + 1) % n) * k + j, ((i + 1) % n) * k + j + 1, i * k + j + 1) for i in range(n) for j in range(k - 1)]; F.append(tuple(i * k for i in range(n))); me = bpy.data.meshes.new("suela"); me.from_pydata(V, [], F); me.update(); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); [setattr(p, "use_smooth", len(p.vertices) == 4) for p in me.polygons]; o = link(me, "suela", lado, piso)
        for p in o.data.polygons:
            if p.center.z - self.punta(p.center.x) < .048: p.material_index = 1
        L = [(x + m[0] * .0, y + m[1] * .0, .205 + self.punta(x)) for (x, y), m in zip(full, nor)]; return [o, puntadas(L + L[:1], [(*m, 0) for m in nor] + [(*nor[0], 0)], hilo, .034, .018, .0065)]


def par(name, floor, alto, tinta, eye, look, lens):
    M.stage(floor, eye, look, lens, key=(-3.8, -2.4, 4.4), size=1.9, power=1.1)
    def uno(pie, at, giro, lean=0.):
        before = set(bpy.data.objects); z = Zapato(pie, alto); k = f"{name}{pie}"; hilo = material("hilo" + k, tinta["hilo"], .8); cuerpo = lona(k, tinta["cuerpo"]) if not tinta.get("datos") else lona(k, "#0a0a14", None); forro = material("forro" + k, tinta["forro"], .95); scan(forro, "jogging_melange", 1.4, normal=1, colour=.4); gm = gamuza("gamuza" + k, tinta["gamuza"]); g2 = gamuza("gamuzb" + k, tinta["gamuza2"])
        up = z.malla("horma", cuerpo); up.data.materials.append(forro); q = up.modifiers.new("s", "SOLIDIFY"); q.thickness = .05; q.offset = -1; q.material_offset = 1; q.material_offset_rim = 1
        # Paneles: puntera, refuerzo, ojetera, talón y costado de datos.
        P = lambda pts: Polygon(pts).buffer(0); z.panel("puntera", P(curva([(.99, 0), (1.03, .30), (1.00, .62), (.90, .86), (.80, 1.0)]) + [(1.459, 1), (1.459, 0)]), gm, .030, hilo=hilo, dobles=2); z.panel("refuerzo", P([(.32, 0), *curva([(.30, .0), (.40, .34), (.60, .60), (.70, .80), (.735, 1.0)]), *curva([(.80, 1.0), (.90, .86), (1.00, .62), (1.03, .30), (.99, 0)])]).buffer(-.004), g2, .020, hilo=hilo)
        top = 1.0; z.panel("ojetera", P(curva([(-.42 if not alto else -.36, 1.0), (-.34, .86), (-.14, .70), (.18, .62), (.44, .66), (.64, .80), (.72, .93), (.70, 1.0)])), gm, .024, hilo=hilo, dobles=2); z.panel("talon", P([(-1.419, 0), *curva([(-.86, .0), (-.92, .34), (-1.04, .62), (-1.12, .84), (-1.10, 1.0)]), (-1.419, 1)]), gm, .026, hilo=hilo, dobles=2)
        dat = datos("dato" + k); z.panel("costado", P(curva([(-.80, .06), (-.88, .34), (-.94, .52), (-.62, .60), (-.30, .52), (.06, .44), (.26, .30), (.22, .06), (-.30, .05), (-.80, .06)])), dat, .016, hilo=hilo)
        if alto: z.panel("tobillo", P(curva([(-1.02, .66), (-1.04, .90), (-.72, .93), (-.46, .90), (-.40, .76), (-.62, .68), (-1.02, .66)])), g2, .024, hilo=hilo)
        # Cuello acolchado.
        xs = np.linspace(z.X0 + .004, .02, 46); L = [z.s(x, 1, 1) for x in xs]; R = [z.s(x, 1, -1) for x in xs]; inn = lambda p: Vector((p.x + (.03 if p.x < -1.2 else 0), p.y * .965, p.z - .012)); tube("cuello", [tuple(inn(p)) for p in L[::-3] + R[2::3]], .058 if not alto else .066, forro)
        # Plantilla y lengüeta gorda.
        slab("plantilla", [(x, pie * (z.c_(x) + s * z.w_(x) * .93)) for s, S in ((1, np.linspace(-1.38, .8, 40)), (-1, np.linspace(.8, -1.38, 40)[1:-1])) for x in S], [], .27, .03, material("plantilla" + k, tinta["forro"], .9), .01); base = .235; tz = (lambda x: base + z.H(x)); tz0 = z.T(-.02) + base
        path = curva([(.60, tz(.60) - .060), (.42, tz(.42) - .022), (.24, tz(.24) - .012), (.08, tz(.08) - .03), (-.06, tz0 + .13), (-.15, tz0 + .25), (-.19, tz0 + .35)], 7); N, K = len(path), 36; V = []
        for i, (x, h) in enumerate(path):
            t = i / (N - 1); a, b = path[max(0, i - 1)], path[min(N - 1, i + 1)]; tg = Vector((b[0] - a[0], 0, b[1] - a[1])).normalized(); no = Vector((-tg.z, 0, tg.x)) * -1; no = no if no.x > 0 or no.z > 0 else -no; fin = math.sqrt(max(.02, 1 - max(0, (t - .90) / .10) ** 2)); w = (.215 + .175 * sm(.30, .75, t)) * fin; g = (.026 + .062 * sm(.45, .8, t)) * fin
            for j in range(K): a_ = j / K * TAU; c, e = math.cos(a_), math.sin(a_); yy = w * abs(c) ** .75 * (1 if c > 0 else -1); V.append(tuple(Vector((x, pie * z.c_(x) + yy, h)) + no * (g * abs(e) ** .8 * (1 if e > 0 else -1) - .30 * yy * yy * (1.6 if t < .5 else 1.1))))
        F = [(i * K + j, i * K + (j + 1) % K, (i + 1) * K + (j + 1) % K, (i + 1) * K + j) for i in range(N - 1) for j in range(K)] + [tuple(range(K)), tuple(reversed(range((N - 1) * K, N * K)))]; me = bpy.data.meshes.new("lengüeta"); me.from_pydata(V, [], F); [setattr(p, "use_smooth", True) for p in me.polygons]; bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); link(me, "lengüeta", g2 if not alto else gm)
        a, b = Vector(V[(N - 14) * K + K // 4]), Vector(V[(N - 7) * K + K // 4]); a2 = Vector(V[(N - 14) * K + 3 * K // 4]); no = (a - a2).normalized(); no = no if no.x > 0 else -no; mid = (a + b) / 2 if (a - a2).dot(no) > 0 else (a2 + Vector(V[(N - 7) * K + 3 * K // 4])) / 2; et = slab("etiqueta", [(-.115, -.085), (.115, -.085), (.115, .085), (-.115, .085)], [], 0, .012, material("etq" + k, tinta["etiqueta"], .6, image=art("etq" + k, 100, 74, M.mark(50, 37, 30, tinta["hilo"]), px=500)), .004); u = et.data.uv_layers.get("UVMap") or et.data.uv_layers.new(name="UVMap")
        for li, lo in enumerate(et.data.loops): v = et.data.vertices[lo.vertex_index].co; u.data[li].uv = (v.x / .23 + .5, v.y / .17 + .5)
        up_ = (b - a).normalized(); xx = up_.cross(no).normalized(); et.matrix_world = Matrix.Translation(mid + no * .012) @ Matrix((xx, no.cross(xx), no)).transposed().to_4x4()
        # Ojales y cordones anchos.
        rows = np.linspace(.50, -.02 if not alto else -.10, 6 if not alto else 7); ojal = material("ojal" + k, tinta["ojal"], .25, metal=1); cor = material("cordon" + k, tinta["cordon"], .92); scan(cor, "cotton_jersey", 3, normal=1.4, colour=.5); hh = []
        for x in rows:
            pr_ = []
            for sg in (1, -1):
                qq = next((q for q in np.linspace(1, .4, 80) if abs(z.s(x, q, sg).y - pie * z.c_(x)) > z.hueco(x) * .88 + .055), .9); p, no = z.s(x, qq, sg), z.n(x, qq, sg); pr_.append((p + no * .026, no)); o = lathe("ojal", [(.013, .0), (.015, .010), (.026, .010), (.032, .002)], ojal, n=32); o.location = p + no * .024; o.rotation_euler = no.to_track_quat("Z", "Y").to_euler()
            hh.append(pr_)
        W, T_ = .043, .0125
        def lazo(a, b, na, nb, lift, off=0.):
            m = (a + b) / 2; nm = (na + nb).normalized(); arch = abs(a.y - b.y) * .15 + lift; cinta([a - na * .03, a + na * .012, m.lerp(a, .45) + nm * arch * .85, m + nm * arch, m.lerp(b, .45) + nm * arch * .85, b + nb * .012, b - nb * .03], [na, na, (na + nm) / 2, nm, (nb + nm) / 2, nb, nb], W, T_, cor)
        lazo(hh[0][0][0], hh[0][1][0], hh[0][0][1], hh[0][1][1], .030)
        for i in range(len(rows) - 1): lazo(hh[i][0][0], hh[i + 1][1][0], hh[i][0][1], hh[i + 1][1][1], .034); lazo(hh[i][1][0], hh[i + 1][0][0], hh[i][1][1], hh[i + 1][0][1], .060)
        lazo(hh[-1][0][0], hh[-1][1][0], hh[-1][0][1], hh[-1][1][1], .055)
        for s, (p, no) in zip((1, -1), hh[-1]): out = Vector((0, pie * s, 0)); cinta([p - no * .02, p + no * .03, p + no * .05 + out * .04 + Vector((-.06, 0, -.10)), p + out * .085 + Vector((-.12, 0, -.30)), p + out * .10 + Vector((-.10 - .05 * s, 0, -.50 if not alto else -.62))], [no, no, no, out + no * .3, out], W, T_, cor)
        z.suela(terrazzo("suela" + k, tinta["suela"], tinta["hojuelas"], 9, .5), material("goma" + k, tinta["goma"], .65), hilo)
        e = bpy.data.objects.new("par", None); bpy.context.scene.collection.objects.link(e)
        for o in set(bpy.data.objects) - before - {e}: o.parent = e
        e.location = at; e.rotation_euler = (lean, 0, giro); return e
    return uno


def tenis():
    """Tenis Corriente: patín de los noventa, gordo y bajo."""
    uno = par("tenis", "naranja", False, dict(cuerpo="noche", forro="rosa", gamuza="#1d1d8f", gamuza2="turquesa", hilo="hueso", ojal="#d9dde2", cordon="hueso", suela="#f4efe4", hojuelas=("turquesa", "rosa", "noche", "amarillo", "naranja"), goma="rosa", etiqueta="noche"), (-.9, -8.2, 3.3), (.05, .05, .56), 74); uno(1, (-.28, -.72, 0), math.radians(14)); uno(-1, (.48, .78, 0), math.radians(-24)); M.shoot("tenis")


def alto():
    """Tenis Rompehielos: bota alta para una liga que juega de noche."""
    uno = par("alto", "rosa", True, dict(cuerpo="hueso", forro="naranja", gamuza="violeta", gamuza2="amarillo", hilo="hueso", ojal="#d9dde2", cordon="hueso", suela="#f4efe4", hojuelas=("violeta", "naranja", "turquesa", "amarillo", "noche"), goma="turquesa", etiqueta="noche"), (-1.0, -8.6, 3.3), (.02, .05, .90), 70); uno(1, (-.30, -.72, 0), math.radians(16)); uno(-1, (.50, .82, 0), math.radians(-22)); M.shoot("alto")


# ---------- bloques ----------
def bloques():
    """Base de bloques: hexágonos con un riel de tres brazos, como un cristal de nieve. Sistema propio."""
    M.stage("verde", (-3.1, -8.2, 4.7), (.10, -.05, .82), 74, key=(-4, -2.4, 4.6), size=2.0, power=1.05); R, H = .30, .30; mats = {}
    def pl(c):
        if c not in mats: mats[c] = terrazzo("pl" + c, c, ("hueso", "turquesa", "rosa", "amarillo"), 13, .36, .15) if c == "turquesa" else material("pl" + c, c, .32, coat=.25)
        return mats[c]
    hexa = [(R * .965 * math.cos(math.radians(60 * i + 30)), R * .965 * math.sin(math.radians(60 * i + 30))) for i in range(6)]
    riel = [];
    for i in range(3):
        a = math.radians(120 * i + 90); d, n = Vector((math.cos(a), math.sin(a))), Vector((-math.sin(a), math.cos(a))); b = math.radians(120 * i + 150); riel += [tuple(d * .175 - n * .044), tuple(d * .175 + n * .044), tuple(Vector((math.cos(b), math.sin(b))) * .052)]
    cache = {}
    def pieza(q, r, z, c, h=1., tapa=True, giro=0):
        k = (c, h, tapa)
        if k not in cache:
            a = slab("bloque", hexa, [], 0, H * h - .004, pl(c), .020); b = slab("riel", riel, [], H * h - .012, .060, pl(c), .014) if tapa else None; cache[k] = (a, b); got = (a, b)
        else:
            got = []
            for o in cache[k]:
                if o: o = o.copy(); bpy.context.scene.collection.objects.link(o)
                got.append(o)
        x, y = R * math.sqrt(3) * (q + r / 2), R * 1.5 * r
        for o in got:
            if o: o.location = (x, y, z * H); o.rotation_euler[2] = math.radians(60 * giro + random.Random(hash((q, r, z)) % 999).uniform(-.5, .5))
        return x, y
    dist = lambda q, r: max(abs(q), abs(r), abs(q + r)); random.seed(4)
    for q in range(-3, 4):
        for r in range(-3, 4):
            if dist(q, r) <= 3: c = "hueso" if dist(q, r) <= 1 or (q, r) in ((-2, 0), (-1, -1), (2, -1), (1, 1), (0, 2), (-1, 2), (-2, 2), (-2, 1)) else "turquesa"; pieza(q, r, 0, c, .5)
    for i in range(6): pieza(-2, 2, .5 + i, "rojo" if i % 2 == 0 else "hueso", tapa=i == 5)                 # faro
    x, y = pieza(-2, 2, 6.5, "amarillo", .8, False); pieza(-2, 2, 7.3, "noche", .5)
    for q, r in ((0, 0), (1, 0), (0, 1), (1, -1)):                                                         # módulo de la base
        for i in range(2): pieza(q, r, .5 + i, "naranja", tapa=i == 1)
    for q, r in ((0, 0), (1, 0), (0, 1), (1, -1)): pieza(q, r, 2.5, "noche", .5)
    pieza(1, -1, 3.0, "amarillo", .5); pieza(0, 1, 3.0, "hueso", 1); pieza(0, 1, 4.0, "rosa", .5)
    for q, r, n in ((2, 0, 1), (3, -1, 2), (3, -2, 1)): [pieza(q, r, .5 + i, "hielo", tapa=i == n - 1) for i in range(n)]                 # témpano
    for (q, r), k in (((-1, -1), 1), ((-2, 0), 0)): pieza(q, r, .5, "naranja", .35, False); pieza(q, r, .85, "noche", 1.1, False); pieza(q, r, 1.95, "hueso" if k else "hueso", .5, False); pieza(q, r, 2.45, "noche", .8)        # pingüinos
    for (q, r) in ((-1, -1), (-2, 0)):
        x, y = R * math.sqrt(3) * (q + r / 2), R * 1.5 * r; f = Vector((-.34, -.94, 0)); s = Vector((f.y, -f.x, 0)) * -1; c = Vector((x, y, 2.85 * H)) + f * R * .86; bm = M.tube("pico", [tuple(c), tuple(c + f * .13 + Vector((0, 0, -.02)))], .05, pl("naranja")); [setattr(z_, "radius", k) for z_, k in zip(bm.data.splines[0].bezier_points, (1, .35))]
        for sg in (1, -1): e = c + s * sg * .10 + Vector((0, 0, .055)); bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=.030, location=e); bpy.context.object.data.materials.append(pl("hueso")); [setattr(p, "use_smooth", True) for p in bpy.context.object.data.polygons]
    for (x, y, c, g) in ((-1.15, -1.62, "rosa", .3), (-.42, -1.86, "amarillo", 1.1), (1.62, -1.10, "violeta", .7), (1.05, -1.72, "hueso", .1)):  # sobran
        a = slab("suelto", hexa, [], 0, H - .004, pl(c), .020); b = slab("suelto", riel, [], H - .012, .060, pl(c), .014)
        for o in (a, b): o.location = (x, y, 0); o.rotation_euler[2] = g
    M.shoot("bloques")


TODAS = ("tenis", "alto", "bloques")
