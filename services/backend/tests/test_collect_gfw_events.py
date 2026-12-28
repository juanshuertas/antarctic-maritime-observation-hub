"""Eventos de Global Fishing Watch: sin clave se salta con aviso; con clave pagina, limpia y no señala a nadie."""
from __future__ import annotations

import contextlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import urllib.error

SPEC = importlib.util.spec_from_file_location("collect_gfw_events", Path(__file__).resolve().parents[3] / "scripts/collect_gfw_events.py")
G = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(G)
SECRET = "clave-de-prueba"


class GfwTests(unittest.TestCase):
    def run_it(self, env, ask=None):
        out, folder = io.StringIO(), Path(self.enterContext(tempfile.TemporaryDirectory()))
        with patch.dict(G.os.environ, env, clear=True), patch.object(G, "ask", ask), patch.object(G.time, "sleep"), contextlib.redirect_stdout(out):
            self.assertEqual(G.main(["--out", str(folder)]), 0)
        return folder, out.getvalue()

    def test_without_key_it_warns_and_makes_no_request(self):
        folder, out = self.run_it({}, lambda *a: self.fail("no debe consultar"))
        self.assertIn("::warning::", out)
        self.assertEqual(json.loads((folder / "gfw_status.json").read_text())["status"], "sin_clave")
        self.assertFalse((folder / "gfw_events.geojson").exists())

    def test_pages_and_neutral_fields(self):
        def ask(token, dataset, start, end, offset):
            event = {"start": "2026-12-01T00:00:00Z", "end": "2026-12-01T05:00:00Z", "position": {"lat": "-61.5", "lon": "-50.25"}, "vessel": {"name": "BARCO", "ssvid": "1", "flag": "XXX"}, "fishing": {"potentialRisk": True}}
            return {"entries": [event, {**event, "position": {"lat": -10, "lon": 0}}], "nextOffset": G.PAGE if offset == 0 else None, "total": 4}
        folder, out = self.run_it({"TOKEN_GFW": SECRET}, ask)
        rows = [f["properties"] for f in json.loads((folder / "gfw_events.geojson").read_text())["features"]]
        self.assertEqual(len(rows), 2 * len(G.KINDS))
        self.assertTrue(all("barco" not in p and "mmsi" not in p for p in rows if p["tipo"] == "gap"))
        everything = "".join(p.read_text() for p in folder.iterdir()) + out
        for word in (SECRET, "potentialRisk", "ilegal"):
            self.assertNotIn(word, everything)

    def test_refused_key_keeps_the_previous_copy(self):
        def ask(*a):
            raise urllib.error.HTTPError("https://example.invalid", 401, "no", {}, None)
        folder, out = self.run_it({"TOKEN_GFW": SECRET}, ask)
        self.assertFalse((folder / "gfw_events.geojson").exists())
        self.assertEqual(json.loads((folder / "gfw_status.json").read_text())["kinds"], {"fishing": {"status": "error", "count": 0, "detail": "HTTP 401"}})


if __name__ == "__main__":
    unittest.main()
