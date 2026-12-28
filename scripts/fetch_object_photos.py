"""Una foto con licencia abierta para cada objeto del mapa: especie, satélite, base y buque.

Solo guarda el enlace, el autor y la licencia; la imagen no se copia. Sin licencia Creative Commons,
CC0 o dominio público, el objeto queda sin foto. Fuentes: iNaturalist (especies) y Wikidata +
Wikimedia Commons (satélites por número NORAD, bases por nombre y cercanía, buques por MMSI).

  python scripts/fetch_object_photos.py --objects objetos.json --out object_photos.json
"""
import argparse, json, math, re, time, unicodedata, urllib.error, urllib.parse, urllib.request
from pathlib import Path

UA = "OLEA-observatory/1.0 (https://github.com/juanshuertas/antarctic-maritime-observation-hub)"


def get(url, tries=4):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=70) as r:
                return json.load(r)
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
            print("  reintento", i + 1, str(error)[:80], flush=True)
            time.sleep(8 * (i + 1))
    return None


def sparql(q):
    d = get("https://query.wikidata.org/sparql?" + urllib.parse.urlencode({"query": q, "format": "json"}))
    return [{k: v["value"] for k, v in b.items()} for b in d["results"]["bindings"]] if d else []


def file_name(url):
    return urllib.parse.unquote(url.rsplit("/", 1)[-1]).replace("_", " ")


def commons(names):
    """Autor y licencia de cada archivo; descarta lo que no sea abierto."""
    out, names = {}, sorted(set(names))
    for i in range(0, len(names), 40):
        d = get("https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode({
            "action": "query", "format": "json", "prop": "imageinfo", "iiprop": "extmetadata",
            "iiextmetadatafilter": "Artist|LicenseShortName", "titles": "|".join("File:" + n for n in names[i:i + 40])}))
        for p in ((d or {}).get("query", {}).get("pages", {}) or {}).values():
            m = (p.get("imageinfo") or [{}])[0].get("extmetadata", {})
            lic = m.get("LicenseShortName", {}).get("value", "")
            if not re.match(r"(CC|Public domain|No restrictions|PD|Attribution|OGL|KOGL)", lic, re.I):
                continue
            who = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", m.get("Artist", {}).get("value", ""))).strip()[:90]
            n = p["title"][5:]
            q = urllib.parse.quote(n)
            out[n] = {"img": f"https://commons.wikimedia.org/wiki/Special:FilePath/{q}?width=330", "by": who or "Autor en la ficha",
                      "lic": lic, "url": f"https://commons.wikimedia.org/wiki/File:{q}"}
        time.sleep(1.2)
    return out


def plain(s):
    s = unicodedata.normalize("NFD", s).encode("ascii", "ignore").decode().lower()
    return set(re.findall(r"[a-z0-9]{3,}", s)) - {"base", "station", "antarctic", "antartica", "research", "estacion", "camp", "refuge", "refugio", "island", "point", "the"}


def km(a, b):
    p, q = math.radians(a[1]), math.radians(b[1])
    h = math.sin((q - p) / 2) ** 2 + math.cos(p) * math.cos(q) * math.sin(math.radians(b[0] - a[0]) / 2) ** 2
    return 12742 * math.asin(math.sqrt(h))


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--objects", type=Path, required=True)
    ap.add_argument("--out", type=Path, required=True)
    a = ap.parse_args()
    want = json.loads(a.objects.read_text(encoding="utf8"))
    out = {"species": {}, "satellites": {}, "stations": {}, "vessels": {}}

    for name in want["species"]:
        d = get("https://api.inaturalist.org/v1/taxa?" + urllib.parse.urlencode({"q": name, "per_page": 5}))
        taxon = next((t for t in (d or {}).get("results", []) if t["name"].lower() == name.lower()), None)
        if taxon:
            photos = [taxon.get("default_photo") or {}]
            if not (photos[0].get("license_code") or "").startswith("cc"):
                time.sleep(1.05)
                full = get(f"https://api.inaturalist.org/v1/taxa/{taxon['id']}")
                photos = [x["photo"] for x in ((full or {}).get("results") or [{}])[0].get("taxon_photos", [])]
            for p in photos:
                if (p.get("license_code") or "").startswith("cc") and p.get("medium_url"):
                    by = re.sub(r"^\(c\)\s*|,\s*(some|no) rights reserved.*$", "", p.get("attribution", ""))[:90]
                    out["species"][name] = {"img": p["medium_url"], "by": by, "lic": p["license_code"].upper().replace("CC-", "CC ").replace("CC0", "CC0 1.0"),
                                            "url": f"https://www.inaturalist.org/taxa/{taxon['id']}"}
                    break
        time.sleep(1.05)
    print("especies", len(out["species"]), "de", len(want["species"]), flush=True)

    pending = []
    norad = set(map(str, want["satellites"]))
    for r in sparql("SELECT ?n ?img WHERE { ?x wdt:P377 ?n; wdt:P18 ?img. }"):
        n = r["n"].lstrip("0")
        if n in norad:
            pending.append(("satellites", n, file_name(r["img"])))
    places = sparql("""SELECT DISTINCT ?x ?img ?c ?en ?es WHERE {
      SERVICE wikibase:box { ?x wdt:P625 ?c. bd:serviceParam wikibase:cornerSouthWest "Point(-180 -90)"^^geo:wktLiteral.
        bd:serviceParam wikibase:cornerNorthEast "Point(180 -60)"^^geo:wktLiteral. }
      ?x wdt:P18 ?img. OPTIONAL {?x rdfs:label ?en. FILTER(LANG(?en)="en")} OPTIONAL {?x rdfs:label ?es. FILTER(LANG(?es)="es")} }""")
    print("lugares de Wikidata con foto", len(places), flush=True)
    for s in want["stations"]:
        best = None
        for r in places:
            m = re.match(r"Point\(([-\d.eE]+) ([-\d.eE]+)\)", r["c"])
            if not m:
                continue
            d = km((s["lon"], s["lat"]), (float(m[1]), float(m[2])))
            if d < 12 and plain(s["name"]) & (plain(r.get("en", "")) | plain(r.get("es", ""))) and (best is None or d < best[0]):
                best = (d, r)
        if best:
            pending.append(("stations", s["name"], file_name(best[1]["img"])))
    for r in sparql("""SELECT DISTINCT ?n ?img WHERE { VALUES ?t { wd:Q14978 wd:Q391022 wd:Q39804 }
      ?x wdt:P587 ?n; wdt:P18 ?img; wdt:P31/wdt:P279* ?t. }"""):
        pending.append(("vessels", r["n"], file_name(r["img"])))
    print("por licenciar", len(pending), flush=True)
    info = commons([p[2] for p in pending])
    for kind, key, name in pending:
        if name in info:
            out[kind].setdefault(key, info[name])
    print({k: len(v) for k, v in out.items()}, "bases pedidas", len(want["stations"]), "satélites pedidos", len(norad))
    a.out.write_text(json.dumps({"kind": "enlaces a fotos con licencia abierta; no se copian imágenes", "sources": ["iNaturalist", "Wikidata", "Wikimedia Commons"],
                                 "retrieved": time.strftime("%Y-%m-%d", time.gmtime()), **out}, ensure_ascii=False, separators=(",", ":")), encoding="utf8")


if __name__ == "__main__":
    main()
