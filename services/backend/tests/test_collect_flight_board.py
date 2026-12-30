"""Vuelos de Aviationstack: sin clave no consulta, una vez al día como máximo, y la clave no sale en ningún lado."""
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

SPEC = importlib.util.spec_from_file_location("collect_flight_board", Path(__file__).resolve().parents[3] / "scripts/collect_flight_board.py")
B = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(B)
SECRET = "clave-de-prueba"


def flight(airport, way, code="ZZ1", **extra):
    here, there = {"iata": airport, "scheduled": "2026-12-30T10:15:00+00:00", "estimated": None}, {"iata": "SCL", "airport": "Santiago"}
    return {"flight_status": "scheduled", "flight": {"iata": code, "codeshared": None}, "airline": {"name": "Prueba"}, "arrival": here if way == "llegada" else there, "departure": there if way == "llegada" else here, **extra}


class BoardTests(unittest.TestCase):
    def run_it(self, folder, env, ask):
        out = io.StringIO()
        with patch.dict(B.os.environ, env, clear=True), patch.object(B, "ask", ask), contextlib.redirect_stdout(out):
            self.assertEqual(B.main(["--out", str(folder)]), 0)
        text = (folder / "flight_board.json").read_text(encoding="utf8")
        self.assertNotIn(SECRET, text + out.getvalue())
        return json.loads(text)

    def folder(self):
        return Path(self.enterContext(tempfile.TemporaryDirectory()))

    def test_without_key_asks_nothing(self):
        doc = self.run_it(self.folder(), {}, lambda *a: self.fail("no debe consultar"))
        self.assertEqual((doc["status"], doc["flights"]), ("sin_clave", []))

    def test_three_requests_a_day_and_no_codeshares(self):
        calls, folder = [], self.folder()
        def ask(key, airport, way):
            calls.append((airport, way))
            return {"data": [flight(airport, way), flight(airport, way, "YY9", flight={"iata": "YY9", "codeshared": {"flight_iata": "zz1"}})]}
        doc = self.run_it(folder, {"AVIATIONSTACK_KEY": SECRET}, ask)
        self.assertEqual((doc["status"], len(doc["flights"]), len(calls)), ("ok", 3, 3))
        self.assertEqual(doc["flights"][0]["hora_local"], "2026-12-30T10:15")
        self.run_it(folder, {"AVIATIONSTACK_KEY": SECRET}, ask)
        self.assertEqual(len(calls), 3)
        self.assertLessEqual(len(B.ASKS) * 31, 100)

    def test_a_rejected_key_stops_and_keeps_the_old_copy(self):
        folder, calls = self.folder(), []
        (folder / "flight_board.json").write_text(json.dumps({"asked_utc": "2026-01-01T00:00:00+00:00", "data_utc": "2026-01-01T00:00:00+00:00", "flights": [{"vuelo": "ZZ1"}]}))
        def ask(key, airport, way):
            calls.append(1)
            raise urllib.error.HTTPError(f"https://x/?access_key={SECRET}", 401, SECRET, None, None)
        doc = self.run_it(folder, {"AVIATIONSTACK_KEY": SECRET}, ask)
        self.assertEqual((doc["status"], doc["detail"], len(calls), doc["flights"], doc["data_utc"]), ("error", "HTTP 401", 1, [{"vuelo": "ZZ1"}], "2026-01-01T00:00:00+00:00"))


if __name__ == "__main__":
    unittest.main()
