"""Extensión diaria del hielo marino antártico desde 1978, para la obra «Obsidiana».

NSIDC Sea Ice Index v4 (G02135), hemisferio sur, millones de km². Sin rellenar los días que faltan.

    python scripts/build_sea_ice_daily.py
"""
import csv
import io
import json
import urllib.request
from pathlib import Path

URL = "https://noaadata.apps.nsidc.org/NOAA/G02135/south/daily/data/S_seaice_extent_daily_v4.0.csv"
OUT = Path(__file__).resolve().parents[1] / "apps/web/public/data/science/sea_ice_daily.json"

with urllib.request.urlopen(urllib.request.Request(URL, headers={"User-Agent": "OLEA observatory"}), timeout=90) as r:
    rows = [q for q in csv.reader(io.StringIO(r.read().decode())) if q and q[0].strip().isdigit()]
days = [[int(q[0]) * 10000 + int(q[1]) * 100 + int(q[2]), round(float(q[3]), 3)] for q in rows if float(q[3]) > 0]
years = {}
for d, v in days:
    years.setdefault(str(d // 10000), []).append([d % 10000, v])
OUT.write_text(json.dumps({"what": "extensión diaria del hielo marino antártico", "unit": "millones de km²", "source": "NSIDC Sea Ice Index v4, G02135", "doi": "10.7265/a98x-0f50", "url": URL, "first": days[0][0], "last": days[-1][0], "days": len(days), "years": years}, separators=(",", ":"), ensure_ascii=False) + "\n")
print(len(days), "días,", days[0], days[-1], OUT.stat().st_size // 1024, "KB")
