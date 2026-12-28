"""Reglas del informe semanal: geodesia, comparación entre semanas, frescura y rechazo de claves."""
import datetime as dt

import generate_weekly_report as w

START = dt.datetime(2026, 12, 21, tzinfo=dt.timezone.utc)


def test_geodesic_matches_published_vincenty_example():
    # Flinders Peak – Buninyong (Geoscience Australia): 54 972,271 m
    assert abs(w.geodesic((144 + 25 / 60 + 29.52440 / 3600, -(37 + 57 / 60 + 3.72030 / 3600)), (143 + 55 / 60 + 35.38390 / 3600, -(37 + 39 / 60 + 10.15610 / 3600))) - 54972.271) < 0.01


def indicator(**k):
    return {"id": "a", "value": 2.0, "unit": "m", "resolution": "1 km", "time_utc": "2026-12-26", **k}


def test_change_only_when_comparable():
    before = {"week": "2026-W51", "indicators": [indicator(value=1.5, time_utc="2026-12-19")]}
    assert w.deltas([indicator()], before)[0]["change"] == 0.5
    for other in ({"unit": "km"}, {"resolution": "5 km"}, {"time_utc": "2026-12-19"}):
        assert w.deltas([indicator(**other)], before)[0]["change"] is None
    assert w.deltas([indicator()], None)[0]["change"] is None


def test_old_data_is_never_called_new():
    layer = {"id": "x", "feed": "copia con fecha", "time": "2025-08-01T12:00Z", "sha256": "aa"}
    assert w.freshness(layer, {}, START, {})[0] == "snapshot congelado"
    assert w.freshness(layer, {"x": {"sha256": "aa", "report_utc": "2026-12-20T08:00:00Z"}}, START, {})[0] == "sin cambios desde 2026-12-20T08:00:00Z"
    assert w.freshness({"id": "vessels", "feed": "en vivo"}, {}, START, {})[0] == "feed desconectado"


def test_secret_pattern():
    assert w.SECRET.search("TOKEN_GFW=abcdefghijklmnop") and w.SECRET.search("AIza" + "a" * 35)
    assert not w.SECRET.search("Falta TOKEN_GFW en el entorno")
