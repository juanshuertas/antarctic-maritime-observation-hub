"""Informe semanal de OLEA (YYYY-Www, semana ISO en UTC). Solo biblioteca estándar; funciona sin red.

  python scripts/generate_weekly_report.py                       # semana actual, datos del repositorio
  python scripts/generate_weekly_report.py --live DIR            # carpeta data/live ya descargada (red cerrada)
  python scripts/generate_weekly_report.py --live-url URL        # la lee del sitio publicado
  python scripts/generate_weekly_report.py --institution "Nombre del cliente" --out /ruta/informes

Compara con el informe anterior de --out. Un cambio se calcula solo si las dos semanas tienen el mismo indicador,
la misma unidad, la misma resolución y fechas de dato distintas. Lo demás se dice, no se rellena.
"""
import argparse, csv, datetime as dt, hashlib, html, io, json, math, re, urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
LIVE = ["tracks.geojson", "status.json", "satellites_tle.json", "weather.json", "media_status.json", "ocean/sea_ice_forecast.json", "ocean/sea_level_anomalies.geojson", "ocean/spilhaus_currents.json", "ocean/cameras.json", "ocean/open_media.json"]
NOTICE = "No apto para navegación directa ni para decisiones de seguridad. Incluye datos modelados, archivados y de baja resolución. Consulte cartas y avisos oficiales."
SECRET = re.compile(r"(TOKEN_GFW|AVIATIONSTACK_KEY|[A-Z_]*API_KEY|CLIENT_SECRET)\s*[=:]\s*[\"']?[A-Za-z0-9_\-.]{12,}|eyJ[A-Za-z0-9_-]{20,}\.|AIza[0-9A-Za-z_-]{30}|gh[pousr]_[A-Za-z0-9]{30}|sk-[A-Za-z0-9_-]{24}|-----BEGIN [A-Z ]*PRIVATE KEY")


def sha(data):
    return hashlib.sha256(data).hexdigest()


def when(text):
    """Fecha del dato en UTC, o None. No se deduce una fecha que la fuente no da."""
    m = re.match(r"(\d{4})-(\d\d)(?:-(\d\d))?(?:[T ](\d\d):(\d\d))?", str(text or ""))
    return dt.datetime(int(m[1]), int(m[2]), int(m[3] or 1), int(m[4] or 0), int(m[5] or 0), tzinfo=dt.timezone.utc) if m else None


def geodesic(a, b):
    """Distancia WGS84 en metros (Vincenty, inversa). None si no converge (puntos casi antípodas)."""
    A, F = 6378137.0, 1 / 298.257223563; B = A * (1 - F)
    if a == b:
        return 0.0
    L = math.radians(b[0] - a[0]); u1, u2 = (math.atan((1 - F) * math.tan(math.radians(p[1]))) for p in (a, b)); s1, c1, s2, c2 = math.sin(u1), math.cos(u1), math.sin(u2), math.cos(u2); lam = L
    for _ in range(200):
        sl, cl = math.sin(lam), math.cos(lam); ss = math.hypot(c2 * sl, c1 * s2 - s1 * c2 * cl)
        if ss == 0:
            return 0.0
        cs = s1 * s2 + c1 * c2 * cl; sig = math.atan2(ss, cs); sa = c1 * c2 * sl / ss; ca = 1 - sa * sa; cm = cs - 2 * s1 * s2 / ca if ca else 0
        C = F / 16 * ca * (4 + F * (4 - 3 * ca)); old = lam; lam = L + (1 - C) * F * sa * (sig + C * ss * (cm + C * cs * (2 * cm * cm - 1)))
        if abs(lam - old) < 1e-12:
            u = ca * (A * A - B * B) / (B * B); K = 1 + u / 16384 * (4096 + u * (-768 + u * (320 - 175 * u))); M = u / 1024 * (256 + u * (-128 + u * (74 - 47 * u)))
            return B * K * (sig - M * ss * (cm + M / 4 * (cs * (2 * cm * cm - 1) - M / 6 * cm * (4 * ss * ss - 3) * (4 * cm * cm - 3))))
    return None


def polar(lon, lat):
    e, r = 0.0818191908426215, math.radians
    f = lambda p: math.tan(math.pi / 4 - p / 2) / ((1 - e * math.sin(p)) / (1 + e * math.sin(p))) ** (e / 2)
    k = 6378137 * math.cos(r(71)) / math.sqrt(1 - (e * math.sin(r(71))) ** 2) / f(r(71)); rho = k * f(r(-lat))
    return rho * math.sin(r(lon)), rho * math.cos(r(lon))


def load_live(a, week_start):
    out, missing = {}, []
    for name in LIVE:
        raw = None
        try:
            if a.live:
                raw = (a.live / name).read_bytes()
            elif a.live_url and not a.offline:
                with urllib.request.urlopen(urllib.request.Request(a.live_url.rstrip("/") + "/" + name, headers={"User-Agent": "OLEA-observatory/1.0"}), timeout=30) as r:
                    raw = r.read()
            if raw:
                out[name] = (json.loads(raw), sha(raw))
        except (OSError, ValueError):
            pass
        if name not in out:
            missing.append(name)
    return out, missing


def freshness(layer, previous, start, live):
    """actualizado · sin cambios desde <fecha> · snapshot congelado · requiere credenciales · feed desconectado"""
    if layer["feed"] == "en vivo":
        source = {"vessels": "tracks.geojson", "aircraft": "tracks.geojson", "satellites": "satellites_tle.json", "weather": "weather.json", "cameras": "ocean/cameras.json", "recent_media": "ocean/open_media.json", "sealevel": "ocean/sea_level_anomalies.geojson"}.get(layer["id"])
        if source not in live:
            return "feed desconectado", None, None
        doc, digest = live[source]
        rows = doc.get("satellites") or next((v for v in doc.values() if isinstance(v, list)), []) if isinstance(doc, dict) else doc
        time = doc.get("generated_utc") or doc.get("fetched_at") or (doc.get("metadata") or {}).get("generated_utc") or (max((r.get("epoch", "") for r in rows), default=None) if layer["id"] == "satellites" else None)
        if layer["id"] == "sealevel":  # cuenta la última medición, no la hora en que se procesó
            time = max((f["properties"].get("data_end") or "" for f in doc["features"]), default=None) or None
        moment = when(time)
        if layer["id"] in ("vessels", "aircraft") and not any(f["properties"]["kind"] == ("vessel" if layer["id"] == "vessels" else "aircraft") for f in doc["features"]):
            return "sin detecciones", time, digest
        return ("actualizado" if moment and moment >= start else f"sin cambios desde {time}" if time else "snapshot congelado"), time, digest
    moment, before = when(layer.get("time")), (previous or {}).get(layer["id"])
    if moment and moment >= start:
        return "actualizado", layer["time"], layer.get("sha256")
    if before and before.get("sha256") and before["sha256"] != layer.get("sha256"):
        return "actualizado", layer.get("time"), layer.get("sha256")
    if before and before.get("sha256") == layer.get("sha256"):
        return f"sin cambios desde {before.get('unchanged_since') or before['report_utc']}", layer.get("time"), layer.get("sha256")
    return "snapshot congelado", layer.get("time"), layer.get("sha256")


def indicators(live, data):
    out = []
    def put(id_, name, value, unit, time, source, kind, resolution, note=None):
        if isinstance(value, (int, float)) and math.isfinite(value) and time:
            out.append({k: v for k, v in dict(id=id_, name=name, value=value, unit=unit, time_utc=time, source=source, kind=kind, resolution=resolution, note=note).items() if v is not None})
    if "ocean/sea_ice_forecast.json" in live:
        doc = live["ocean/sea_ice_forecast.json"][0]
        for s in doc["sectors"]:
            put(f"ice_{s['sector']}", f"Extensión de hielo marino · {s['label_es']}", s["latest_extent_mkm2"], "millones de km²", s["latest_date"], doc["source"]["name"], "observación", "sector, media de 5 días",
                f"{s['latest_anomaly_vs_1991_2020_mkm2']:+.3f} frente al promedio 1991–2020")
    if "tracks.geojson" in live:
        doc = live["tracks.geojson"][0]
        for kind, name in (("vessel", "Barcos con posición AIS"), ("aircraft", "Aviones con posición ADS-B")):
            put(f"tracks_{kind}", f"{name} al sur de 50° S", sum(f["properties"]["kind"] == kind for f in doc["features"]), "detecciones", doc["metadata"].get("generated_utc"), "scripts/collect_tracks.py", "observación", "una corrida", "Con tan pocos receptores, un cambio puede ser de cobertura y no de tráfico.")
    if "ocean/spilhaus_currents.json" in live:
        doc = live["ocean/spilhaus_currents.json"][0]; south = [s[4] / 3.6 for s in doc["samples"] if s[1] < -50 and isinstance(s[4], (int, float))]
        if south:
            put("current_mean", "Corriente superficial media al sur de 50° S", round(sum(south) / len(south), 3), "m/s", doc["valid_time_utc"], doc["model"], "modelo", "muestras cada 2,5°, una sola hora")
    if "weather.json" in live:
        for p in live["weather.json"][0]["points"]:
            put(f"wind_{p['station']}", f"Viento en {p['station']}", p.get("windKts"), "nudos", p["validAt"], "Open-Meteo", "modelo", "un punto, un instante")
            put(f"temp_{p['station']}", f"Temperatura en {p['station']}", p.get("temperatureC"), "°C", p["validAt"], "Open-Meteo", "modelo", "un punto, un instante")
    return out


def deltas(now, before):
    old = {i["id"]: i for i in (before or {}).get("indicators", [])}
    for i in now:
        o = old.get(i["id"])
        if not o:
            i["change"] = None; i["change_note"] = "sin semana anterior comparable"
        elif (o["unit"], o["resolution"]) != (i["unit"], i["resolution"]):
            i["change"] = None; i["change_note"] = "la semana anterior usa otra unidad o resolución"
        elif o["time_utc"] == i["time_utc"]:
            i["change"] = None; i["change_note"] = f"el dato no cambió desde {i['time_utc']}"
        else:
            i["change"] = round(i["value"] - o["value"], 4); i["change_from"] = {"value": o["value"], "time_utc": o["time_utc"], "week": before["week"]}
    return now


def glyphs():
    """Los mismos dibujos del mapa, leídos de su código."""
    text = (REPO / "apps/web/src/lib/living/catalog.ts").read_text(encoding="utf8")
    return dict(re.findall(r"^\s*(\w+): '(M[^']+)',?$", text, re.M))


def map_svg(data, features, shapes):
    size, half = 720, polar(0, -50)[1]; at = lambda lon, lat: ((lambda p: (size / 2 + p[0] / half * size / 2, size / 2 - p[1] / half * size / 2))(polar(lon, lat)))
    parts = [f'<svg viewBox="0 0 {size} {size}" role="img" aria-label="Mapa polar con las posiciones del informe"><defs><clipPath id="c"><circle cx="{size/2}" cy="{size/2}" r="{size/2-1}"/></clipPath></defs><circle cx="{size/2}" cy="{size/2}" r="{size/2-1}" fill="#eaf3f8" stroke="#7d97a5"/><g clip-path="url(#c)">']
    for name, fill, stroke in (("ne_land.json", "#fff", "#5b7685"), ("ne_antarctic_ice.json", "#dbe8ef", "#8fa8b5")):
        path = data / name
        if not path.exists():
            continue
        d = []
        for f in json.loads(path.read_bytes())["features"]:
            g = f["geometry"]
            for poly in ([g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]):
                for ring in poly:
                    if min(p[1] for p in ring) > -50:
                        continue
                    dense = []
                    for p, q in zip(ring, ring[1:]):
                        n = max(1, int(abs(q[0] - p[0]) // 3)); dense += [(p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n) for k in range(n)]
                    d.append("M" + "L".join("%.1f %.1f" % at(lo, max(-90, min(-1, la))) for lo, la in dense) + "Z")
        parts.append(f'<path d="{"".join(d)}" fill="{fill}" stroke="{stroke}" stroke-width=".7"/>')
    for lat in (-60, -70, -80):
        r = polar(0, lat)[1] / half * size / 2
        parts.append(f'<circle cx="{size/2}" cy="{size/2}" r="{r:.1f}" fill="none" stroke="{"#b91c1c" if lat == -60 else "#9fb4bf"}" stroke-width="{1.6 if lat == -60 else .7}"/><text x="{size/2+4}" y="{size/2-r-4:.1f}" font-size="12" fill="{"#b91c1c" if lat == -60 else "#5b7685"}">{-lat}° S</text>')
    for f in features:
        style = LEGEND.get(f["properties"]["layer"])
        if not style or f["geometry"]["type"] != "Point":
            continue
        x, y = at(*f["geometry"]["coordinates"]); turn = f["properties"].get("heading_deg"); turn = f' rotate({turn + f["geometry"]["coordinates"][0]:.0f})' if turn is not None else ""
        parts.append(f'<path transform="translate({x:.1f} {y:.1f}){turn} scale({style[2]})" d="{shapes[style[0]]}" fill="{style[1]}" fill-rule="evenodd" stroke="#0b1f2b" stroke-width=".25"/>')
    return "".join(parts) + "</g></svg>"


LEGEND = {"bases": ("square", "#ea7c1c", 3.4, "Bases (COMNAP 2017)"), "vessel": ("ship", "#0369a1", 7, "Barcos (AIS)"), "aircraft": ("plane", "#7c3aed", 7, "Aviones (ADS-B)"), "sealevel": ("drop", "#0f766e", 6, "Mareógrafos")}


def page(r, svg, shapes):
    e = lambda v: html.escape("—" if v in (None, "") else str(v)); n = lambda v: "—" if v is None else f"{v:,.3f}".rstrip("0").rstrip(".").replace(",", " ").replace(".", ",")
    table = lambda head, rows: "<div class='t'><table><thead><tr>" + "".join(f"<th>{e(h)}</th>" for h in head) + "</tr></thead><tbody>" + "".join("<tr>" + "".join(f"<td>{c}</td>" for c in row) + "</tr>" for row in rows) + "</tbody></table></div>"
    tidy = lambda v: re.sub(r'(\d{4}-\d\d-\d\d)T(\d\d:\d\d)[\d:.]*Z', r'\1 \2 UTC', str(v)); day_ = lambda v: f"<i>{e(re.sub(r'[T ](\d\d:\d\d).*', r' \1', str(v)))}</i>" if v else '—'
    change = lambda i: (("+" if i["change"] > 0 else "−" if i["change"] < 0 else "") + n(abs(i["change"])) + f"<small>antes {n(i['change_from']['value'])}, {e(i['change_from']['time_utc'])}</small>") if i.get("change") is not None else f"<small>{e(i['change_note'])}</small>"
    ship = [f for f in r["_features"] if f["properties"]["layer"] in ("vessel", "aircraft")]
    legend = "".join(f'<span><svg viewBox="-1.6 -1.6 3.2 3.2"><path d="{shapes[g]}" fill="{c}" fill-rule="evenodd"/></svg>{e(t)}</span>' for g, c, _, t in LEGEND.values()) + '<span><svg viewBox="-1.6 -1.6 3.2 3.2"><path d="M-1.5 0H1.5" stroke="#b91c1c" stroke-width=".35"/></svg>Paralelo 60° S</span>'
    counts = {}
    for l in r["layers"]:
        key = "sin cambios" if l["freshness"].startswith("sin cambios") else l["freshness"]; counts[key] = counts.get(key, 0) + 1
    return f"""<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Informe {r['week']} · {e(r['institution'])}</title><style>
body{{margin:0 auto;max-width:1040px;padding:28px 22px 60px;color:#12242e;background:#fff;font:14px/1.5 system-ui,sans-serif;font-variant-numeric:tabular-nums}}h1{{font-size:26px;margin:0}}h2{{font-size:18px;margin:34px 0 8px}}header{{border-bottom:2px solid #12242e;padding-bottom:12px;display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap}}small{{display:block;color:#556b77;font-size:12px}}.n{{border:1px solid #b91c1c;padding:9px 13px;border-radius:6px;margin:16px 0;font-weight:600}}table{{border-collapse:collapse;width:100%;font-size:12.5px}}th,td{{text-align:left;padding:5px 8px;border-bottom:1px solid #d5dfe5;vertical-align:top;overflow-wrap:anywhere}}th{{background:#eef4f7}}td i{{font-style:normal;white-space:nowrap}}.t{{overflow-x:auto}}.m{{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:24px;align-items:start}}.m>svg{{width:100%}}.g span{{display:block;margin:5px 0}}.g svg{{width:16px;height:16px;vertical-align:-3px;margin-right:7px}}a{{color:#0b5d85}}button{{padding:7px 14px;border:1px solid #12242e;border-radius:6px;background:#fff;font:inherit}}
@media(max-width:700px){{.m{{grid-template-columns:1fr}}}}@media print{{@page{{size:A4;margin:14mm}}body{{padding:0;max-width:none;font-size:10.5pt}}button,.x{{display:none}}table{{font-size:8pt}}thead{{display:table-header-group}}tr{{break-inside:avoid}}.t{{overflow:visible}}}}</style></head><body>
<header><div><small>{e(r['institution'])}</small><h1>Informe semanal {r['week']}</h1>del {r['period'][0]} al {r['period'][1]} (UTC)</div><div>Generado {tidy(r['generated_utc'])}<small>Océano Austral, al sur de 50° S</small><button onclick="print()">Imprimir o guardar PDF</button></div></header>
<p class="n">{e(NOTICE)}</p><p class="x">Descargar: <a href="data.geojson">GeoJSON</a> · <a href="summary.csv">CSV</a> · <a href="audit.json">auditoría JSON</a> · <a href="SHA256SUMS.txt">huellas SHA-256</a></p>
<h2>Indicadores de la semana</h2>{table(["Indicador", "Valor", "Cambio", "Fecha del dato (UTC)", "Tipo", "Resolución"], [[e(i["name"]) + (f"<small>{e(i['note'])}</small>" if i.get("note") else ""), f"{n(i['value'])} {e(i['unit'])}", change(i), day_(i["time_utc"]), f"<i>{e(i['kind'])}</i>", e(i["resolution"])] for i in r["indicators"]]) if r["indicators"] else "<p>No hubo indicadores en vivo disponibles.</p>"}
<h2>Mapa</h2><div class="m">{svg}<div class="g"><b>Leyenda</b>{legend}<p>{e(r['traffic_note'])}</p></div></div>
<h2>Barcos y aviones observados ({len(ship)})</h2>{table(["Nombre", "Tipo", "Lat", "Lon", "Hora (UTC)", "Base más cercana", "Fuente"], [[e(f["properties"].get("name") or f["properties"].get("callsign") or f["properties"]["id"]), "barco" if f["properties"]["layer"] == "vessel" else "avión", f"{f['geometry']['coordinates'][1]:.3f}", f"{f['geometry']['coordinates'][0]:.3f}", day_(f["properties"]["timestamp_utc"]), e(f"{f['properties']['nearest_station']}, {f['properties']['nearest_station_km']} km") if f["properties"].get("nearest_station") else "—", e(f["properties"]["source"])] for f in ship]) if ship else "<p>Sin detecciones. Con la cobertura actual, eso no significa que no hubiera tráfico.</p>"}
<h2>Estado de las fuentes externas</h2>{table(["Fuente", "Estado", "Detalle"], [[e(f["name"]), e(f["status"]), e(f.get("detail"))] for f in r["feeds"]])}
<h2>Frescura de las {len(r['layers'])} capas</h2><p>{" · ".join(f"{v} {e(k)}" for k, v in sorted(counts.items(), key=lambda x: -x[1]))}</p>{table(["Capa", "Tipo", "Frescura", "Fecha del dato", "Escala", "Rango real", "Fuente"], [[e(l["name"]), f"<i>{e(l['kind'])}</i>", e(tidy(l["freshness"])), day_(l.get("time")), e(l["scale"]), e(f"{n(l['min'])} a {n(l['max'])} {l.get('unit') or ''}") if l.get("min") is not None else "—", e(l.get("source"))] for l in r["layers"]])}
<h2>Método</h2><p>Coordenadas WGS84. Distancias geodésicas sobre el elipsoide WGS84 (Vincenty). Mapa en EPSG:3031, sin exageración vertical. {e("Comparado con " + r["compared_with"] + "." if r["compared_with"] else "Es el primer informe: todavía no hay semana anterior con la que comparar.")}</p></body></html>"""


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data", type=Path, default=REPO / "apps/web/public/data"); ap.add_argument("--live", type=Path); ap.add_argument("--live-url"); ap.add_argument("--offline", action="store_true")
    ap.add_argument("--out", type=Path, default=REPO / "apps/web/public/reports"); ap.add_argument("--institution", default="Observatorio O.L.E.A."); ap.add_argument("--date", help="AAAA-MM-DD; por defecto hoy en UTC")
    a = ap.parse_args()
    now = dt.datetime.now(dt.timezone.utc); day = dt.date.fromisoformat(a.date) if a.date else now.date(); year, number, _ = day.isocalendar(); week = f"{year}-W{number:02d}"
    monday = dt.date.fromisocalendar(year, number, 1); start = dt.datetime.combine(monday, dt.time(), dt.timezone.utc); stamp = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    index_path = a.out / "index.json"; index = json.loads(index_path.read_text(encoding="utf8")) if index_path.exists() else {"reports": []}
    earlier = sorted(r["week"] for r in index["reports"] if r["week"] < week); before = json.loads((a.out / earlier[-1] / "audit.json").read_text(encoding="utf8")) if earlier else None
    catalog = json.loads((a.data / "science/living_catalog.json").read_text(encoding="utf8")); live, missing = load_live(a, start)
    past = {l["id"]: {**l, "report_utc": before["generated_utc"]} for l in before["layers"]} if before else {}
    layers = []
    for l in catalog["layers"]:
        state, time, digest = freshness(l, past, start, live)
        row = {"id": l["id"], "name": l["es"], "kind": l["kind"], "freshness": state, "time": time, "scale": l["scale"], "feed": l["feed"], "source": l.get("source"), "license": l.get("license"), "resolution": l.get("resolution") or l["scale"], "domain": "al sur de 50° S", "records": l.get("south", l.get("records")),
               "min": l.get("min"), "max": l.get("max"), "unit": l.get("unit"), "vertical_exaggeration": "ninguna", "sha256": digest, "file": l["file"] or None}
        if state.startswith("sin cambios desde") and l["feed"] != "en vivo":
            row["unchanged_since"] = state[18:]
        layers.append({k: v for k, v in row.items() if v is not None})
    status = live.get("status.json", ({}, ""))[0]
    words = {"ok": "conectado", "sin_clave": "requiere credenciales", "error": "feed desconectado", "sin_detecciones": "conectado, sin detecciones"}
    feeds = [{"name": p["provider"], "status": words.get(p["status"], p["status"]), "detail": p.get("detail")} for p in status.get("providers", [])] or [{"name": "Aviones y barcos", "status": "feed desconectado", "detail": "El colector aún no ha publicado status.json"}]
    feeds += [{"name": c["name"], "status": words.get(c["status"], c["status"]), "detail": f"Necesita {c['needs']}" if c["status"] == "sin_clave" else c.get("detail")} for c in live.get("media_status.json", ({"connectors": []}, ""))[0]["connectors"]]
    feeds += [{"name": d["id"], "status": "requiere credenciales", "detail": d["why"].split(". ")[0] + "."} for d in catalog["not_drawn"] if d["status"].startswith("requiere clave")]
    feeds += [{"name": m, "status": "feed desconectado", "detail": "Sin archivo en esta ejecución"} for m in missing if m not in ("tracks.geojson", "status.json", "media_status.json")]

    features = []
    bases = json.loads((a.data / "bases_antarticas_olea.geojson").read_text(encoding="utf8"))["features"]
    for f in live.get("tracks.geojson", ({"features": []}, ""))[0]["features"]:
        p = {**f["properties"], "layer": f["properties"]["kind"]}
        near = min(((d, b["properties"]["base"]) for b in bases if (d := geodesic(f["geometry"]["coordinates"], b["geometry"]["coordinates"])) is not None), default=None)
        if near:
            p["nearest_station"], p["nearest_station_km"] = near[1], round(near[0] / 1000, 1)
        features.append({"type": "Feature", "geometry": f["geometry"], "properties": p})
    features += [{"type": "Feature", "geometry": f["geometry"], "properties": {**{k: v for k, v in f["properties"].items() if v is not None}, "layer": "sealevel"}} for f in live.get("ocean/sea_level_anomalies.geojson", ({"features": []}, ""))[0]["features"]]
    features = [{"type": "Feature", "geometry": f["geometry"], "properties": {**{k: v for k, v in f["properties"].items() if v is not None}, "layer": "bases"}} for f in bases] + features
    report = {"week": week, "period": [monday.isoformat(), (monday + dt.timedelta(days=6)).isoformat()], "generated_utc": stamp, "institution": a.institution, "compared_with": before["week"] if before else None,
              "indicators": deltas(indicators(live, a.data), before), "layers": layers, "feeds": feeds, "traffic_note": status.get("coverage_note") or "Hay muy pocos receptores ADS-B y AIS al sur de 60° S.",
              "geodesy": "WGS84, distancia geodésica (Vincenty)", "map_projection": "EPSG:3031", "vertical_exaggeration": "ninguna", "notice": NOTICE, "attribution": status.get("attribution", []), "not_drawn": len(catalog["not_drawn"])}
    shapes = glyphs(); folder = a.out / week; folder.mkdir(parents=True, exist_ok=True)
    files = {"report.html": page({**report, "_features": features}, map_svg(a.data, features, shapes), shapes).encode(),
             "data.geojson": json.dumps({"type": "FeatureCollection", "name": f"OLEA {week}", "metadata": {"generated_utc": stamp, "notice": NOTICE, "attribution": report["attribution"]}, "features": features}, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()}
    sheet = io.StringIO(); w = csv.writer(sheet, lineterminator="\n"); w.writerow(["seccion", "id", "nombre", "valor", "unidad", "cambio", "minimo", "maximo", "registros", "tipo", "frescura", "fecha_dato_utc", "escala", "fuente", "sha256"])
    for i in report["indicators"]:
        w.writerow(["indicador", i["id"], i["name"], i["value"], i["unit"], "" if i["change"] is None else i["change"], "", "", "", i["kind"], "", i["time_utc"], i["resolution"], i["source"], ""])
    for l in layers:
        w.writerow(["capa", l["id"], l["name"], "", l.get("unit", ""), "", l.get("min", ""), l.get("max", ""), l.get("records", ""), l["kind"], l["freshness"], l.get("time", ""), l["scale"], l.get("source", ""), l.get("sha256", "")])
    files["summary.csv"] = b"\xef\xbb\xbf" + sheet.getvalue().encode()
    files["audit.json"] = json.dumps({**report, "files_sha256": {k: sha(v) for k, v in files.items()}}, ensure_ascii=False, indent=1).encode()
    for name, data in files.items():
        if SECRET.search(data.decode("utf8")):
            raise SystemExit(f"{name}: parece contener una clave. No se escribe nada.")
    files["SHA256SUMS.txt"] = "".join(f"{sha(v)}  {k}\n" for k, v in files.items()).encode()
    for name, data in files.items():
        (folder / name).write_bytes(data)
    fresh = {}
    for l in layers:
        key = "sin cambios" if l["freshness"].startswith("sin cambios") else l["freshness"]; fresh[key] = fresh.get(key, 0) + 1
    index["reports"] = sorted([r for r in index["reports"] if r["week"] != week] + [{"week": week, "period": report["period"], "generated_utc": stamp, "institution": a.institution, "freshness": fresh, "indicators": len(report["indicators"]), "vessels": sum(f["properties"]["layer"] == "vessel" for f in features), "aircraft": sum(f["properties"]["layer"] == "aircraft" for f in features),
        "needs_credentials": sum(f["status"] == "requiere credenciales" for f in feeds), "files": {k: len(v) for k, v in files.items()}}], key=lambda r: r["week"], reverse=True)
    index["updated_utc"] = stamp; index_path.write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf8")
    print(week, "·", len(report["indicators"]), "indicadores ·", fresh, "·", "comparado con " + before["week"] if before else "primer informe", "→", folder)


if __name__ == "__main__":
    main()
