"""Licitaciones del mar: procesos de SECOP II (datos.gov.co, p6dx-8zbt) sobre robots, fondo, seguridad y costa.

SECOP tarda unos diez segundos por consulta y corta las ráfagas: por eso se lee una vez al día y no desde el
navegador. Las palabras se buscan en la descripción y luego se descartan las coincidencias por azar.
OLEA no trabaja con armamento: esos procesos se omiten.

    python scripts/collect_tenders.py salida.json
"""
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

HOME = "https://www.datos.gov.co/resource/p6dx-8zbt.json"
THEMES = {
    "rov": (["SUBACU", "SUBMARIN", "OPERADO REMOTAMENTE", " ROV ", "BUCEO", "BUZOS"], r"subacu[aá]tic|submarin[oa]s?\b|\brov\b|operado remotamente|\bbuceo\b|\bbuzos\b"),
    "fondo": (["BATIMETR", "ECOSONDA", "HIDROGRAF", "HIDROGRÁF", "SONAR"], r"batim[eé]tr|(levantamiento|servicio|oficina|carta|informaci[oó]n)s? (topo)?hidrogr[aá]f|ecosonda|\bsonar\b"),
    "seguridad": (["GUARDACOSTA", "SALVAMENTO MAR", "MARITIMA", "MARÍTIMA", "BOYAS", "SALVAVIDAS"], r"guardacosta|salvamento (mar|acu)|navegaci[oó]n mar|se[nñ]alizaci[oó]n mar|seguridad mar[ií]tima|\bboyas?\b|salvavidas"),
    "oceano": (["OCEANOGR", "ANTART", "ANTÁRT", "ARRECIFE", "MANGLAR", "MARINO COSTER"], r"oceanogr|ant[aá]rtic|arrecife|manglar|marino[- ]coster"),
}
NEVER = re.compile(r"armament|munici[oó]n|fusil|ametrallad|misil|torpedo|explosiv|pistola|granada|artiller", re.I)
STAFF = re.compile(r"prest(ar|aci[oó]n)( de)?( los)? servicios?( de)? (profesional|apoyo|asistencial|t[eé]cnicos? (profesional|de apoyo))|apoyo a la gesti[oó]n|brindar apoyo|profesional(es)? (en|como|de)|como profesional|servicios? personal|interventor[ií]a|"
                   r"sillas|mobiliario|gasolina|combustible|\baseo\b|papeler[ií]a|mesa de servicio|aliment|aires? acondicionad|tiquetes|p[oó]liza|\bseguros\b|carga multimodal|uniforme|instituci[oó]n educativa|cerramiento|avisos informativos|refrigeraci|aunar esfuerzos|m[eé]dico|deportist|piscina|recreativ|tablero el[eé]ctrico|grafeno", re.I)
NOW = datetime.now(timezone.utc)


def ask(words, since):
    col = "upper(descripci_n_del_procedimiento)"
    q = {"$select": "id_del_proceso,entidad,nombre_del_procedimiento,descripci_n_del_procedimiento,fecha_de_publicacion_del,fecha_de_recepcion_de,precio_base,estado_de_apertura_del_proceso,adjudicado,urlproceso",
         "$where": f"fecha_de_publicacion_del>='{since}' AND (" + " OR ".join(f"{col} like '%{w}%'" for w in words) + ")", "$order": "fecha_de_publicacion_del DESC", "$limit": "400"}
    url = HOME + "?" + urllib.parse.urlencode(q)
    for wait in (0, 20, 60):
        time.sleep(wait)
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "OLEA observatory"}), timeout=90) as r:
                return json.load(r)
        except OSError as error:
            print("SECOP:", type(error).__name__, file=sys.stderr)
    return None


def main():
    out, since, rows, answered = Path(sys.argv[1]), (NOW - timedelta(days=180)).strftime("%Y-%m-%d"), {}, 0
    for theme, (words, rule) in THEMES.items():
        found = ask(words, since)
        if found is None:
            continue
        answered += 1
        for r in found:
            # SECOP mezcla comillas de Windows-1252: aquí pasan a comillas normales y se quitan los demás controles.
            what = re.sub(r"[\x00-\x1f\x7f-\x9f]", " ", r.get("descripci_n_del_procedimiento", "").replace("\x93", "«").replace("\x94", "»"))
            what = re.sub(r"\s+", " ", what).strip()
            text = r.get("nombre_del_procedimiento", "") + ". " + what
            if NEVER.search(text) or STAFF.search(text) or not re.search(rule, text, re.I) or r["id_del_proceso"] in rows:
                continue
            url = (r.get("urlproceso") or {}).get("url", "")
            rows[r["id_del_proceso"]] = {"id": r["id_del_proceso"], "who": re.sub(r"\s+", " ", r["entidad"]).strip(), "what": what, "published": r.get("fecha_de_publicacion_del", "")[:10],
                                         "closes": r.get("fecha_de_recepcion_de", "")[:10], "money": float(r.get("precio_base") or 0), "url": url if "OpportunityDetail" in url else "", "theme": theme,
                                         "live": r.get("estado_de_apertura_del_proceso") == "Abierto" and r.get("adjudicado") != "Si"}
        time.sleep(3)
    if answered < len(THEMES):
        raise SystemExit(f"SECOP contestó {answered} de {len(THEMES)} temas: se conserva lo anterior")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps({"checked_utc": NOW.strftime("%Y-%m-%dT%H:%MZ"), "since": since, "source": "SECOP II, Procesos de Contratación (Colombia Compra Eficiente)", "license": "CC BY-SA 4.0", "url": "https://www.datos.gov.co/d/p6dx-8zbt", "rows": sorted(rows.values(), key=lambda r: r["published"], reverse=True)}, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(len(rows), "procesos;", sum(r["live"] and r["closes"] >= NOW.strftime("%Y-%m-%d") for r in rows.values()), "con plazo abierto")


main()
