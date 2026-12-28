"""Colector programado de aviones: lista de matrículas, posiciones viejas, bloqueo del proveedor y archivos de datos."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import importlib.util
import json
from pathlib import Path
import unittest
from unittest.mock import patch
import urllib.error

REPO = Path(__file__).resolve().parents[3]
SPEC = importlib.util.spec_from_file_location("collect_open_aircraft", REPO / "scripts/collect_open_aircraft.py")
C = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(C)
NOW = datetime(2026, 12, 28, 12, tzinfo=timezone.utc)
WATCH = ({"4241f7": {"matricula": "VP-FBC", "programa": "British Antarctic Survey", "solo_antartida": True}}, {"LAN809": {"ruta": "Sídney y Santiago"}})


def payload(*rows):
    return {"now": NOW.timestamp() * 1000, "ac": list(rows)}


def blocked(code, headers=None):
    return urllib.error.HTTPError("https://example.invalid", code, "no", headers or {}, None)


class CollectorTests(unittest.TestCase):
    def one(self, row):
        found = list(C.features(payload(row), "adsb.lol", *WATCH))
        return found[0]["properties"] if found else None

    def test_last_position_and_missing_altitude_are_kept(self):
        p = self.one({"hex": "4241F7", "lastPosition": {"lat": -67.5, "lon": -68.1, "seen_pos": 1500}})
        self.assertEqual((p["callsign"], p["program"], p["altitude_ft"]), ("VP-FBC", "British Antarctic Survey", None))
        self.assertEqual(p["observed_at"], (NOW - timedelta(seconds=1500)).isoformat())
        self.assertIsNone(self.one({"hex": "4241f7", "lastPosition": {"lat": -67.5, "lon": -68.1, "seen_pos": 4000}}))

    def test_ground_only_for_programme_aircraft_in_antarctica(self):
        self.assertTrue(self.one({"hex": "4241f7", "lat": -67.5, "lon": -68.1, "seen_pos": 3, "alt_baro": "ground"})["on_ground"])
        self.assertIsNone(self.one({"hex": "4241f7", "lat": -53, "lon": -70.8, "seen_pos": 3, "alt_baro": "ground"}))
        self.assertIsNone(self.one({"hex": "abcdef", "lat": -67.5, "lon": -68.1, "seen_pos": 3, "alt_baro": "ground"}))

    def test_airline_and_route(self):
        p = self.one({"hex": "e80449", "flight": "LAN809  ", "lat": -58, "lon": -140, "seen_pos": 3, "alt_baro": 36000})
        self.assertEqual((p["operator"], p["route"]), ("LATAM", "Sídney y Santiago"))
        self.assertIsNone(self.one({"hex": "e80449", "lat": 10, "lon": 0, "seen_pos": 1}))

    def test_asks_by_hex_and_callsign_before_the_sectors(self):
        with patch.object(C, "fetch", return_value=payload()) as fetch:
            result = C.collect(now=NOW, pause=0, watch=WATCH)
        urls = [c.args[0] for c in fetch.call_args_list]
        self.assertTrue(urls[0].endswith("/v2/hex/4241f7") and urls[1].endswith("/v2/callsign/LAN809"))
        self.assertEqual(len(urls), 2 + C.PER_RUN)
        self.assertEqual(result["metadata"]["sectors_total"], C.PER_RUN)

    def test_429_waits_once_then_stops_and_backup_is_opt_in(self):
        with patch.object(C.urllib.request, "urlopen", side_effect=lambda *a, **k: (_ for _ in ()).throw(blocked(429))) as web:
            with self.assertRaises(RuntimeError):
                C.collect(now=NOW, pause=0, watch=WATCH)
        self.assertEqual(web.call_count, 2)
        seen = []

        def fetch(url):
            seen.append(url)
            if "adsb.lol" in url:
                raise C.Blocked("HTTP 403")
            return payload({"hex": "4241f7", "lat": -67.5, "lon": -68.1, "seen_pos": 3})
        with patch.object(C, "fetch", fetch):
            result = C.collect(now=NOW, pause=0, watch=WATCH, backup="adsb.fi")
        self.assertEqual(sum("adsb.lol" in u for u in seen), 1)
        self.assertEqual(result["metadata"]["provider"], "adsb.fi")
        self.assertIn("non-commercial", result["metadata"]["license"])
        self.assertIn("adsb.fi", result["features"][0]["properties"]["source"])

    def test_every_sector_gets_its_turn_and_the_last_hour_is_kept(self):
        self.assertEqual(len(C.SECTORS) % C.PER_RUN, 0)
        turns = {s for k in range(len(C.SECTORS) // C.PER_RUN) for s in C.sectors_at(NOW + timedelta(minutes=5 * k))}
        self.assertEqual(turns, set(C.SECTORS))
        old = [{"type": "Feature", "geometry": {"type": "Point", "coordinates": [0, -70]}, "properties": {"icao24": str(m), "observed_at": (NOW - timedelta(minutes=m)).isoformat()}} for m in (50, 70)]
        with patch.object(C, "fetch", return_value=payload()):
            result = C.collect({"features": old}, now=NOW, pause=0, watch=WATCH)
        self.assertEqual([f["properties"]["icao24"] for f in result["features"]], ["50"])


class DataTests(unittest.TestCase):
    def test_watch_list_has_sources_and_unique_hex(self):
        doc = json.loads(C.WATCH.read_text(encoding="utf8"))
        codes = [a["hex"] for a in doc["aeronaves"]]
        self.assertEqual(len(codes), len(set(codes)))
        for a in doc["aeronaves"]:
            self.assertRegex(a["hex"], r"^[0-9a-f]{6}$")
            self.assertTrue(a["fuente"].startswith("https://"))

    def test_airfields_mark_what_is_not_confirmed(self):
        doc = json.loads((C.WATCH.parent / "antarctic_airfields.json").read_text(encoding="utf8"))
        placed = {p["codigo"]: p for p in (f["properties"] for f in doc["features"]) if "codigo" in p}
        asked = set("QAB TNM QAU QAX QAW QAI QAZ QAK QAD QAP QAO WFR QAT QAS QAF QAN".split())
        self.assertLessEqual(asked, set(placed) | {u["codigo"] for u in doc["sin_ubicar"]})
        for p in placed.values():
            self.assertIn(p["codigo_certeza"], ("confirmado", "publicado en fuente abierta", "por confirmar"))
            self.assertTrue(p["codigo_fuente"].startswith("https://") and "flightradar24" not in p["codigo_fuente"])
        self.assertEqual({c for c, p in placed.items() if p["codigo_certeza"] == "confirmado"}, {"TNM", "UGL"})


if __name__ == "__main__":
    unittest.main()
