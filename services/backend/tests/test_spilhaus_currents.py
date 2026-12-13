"""Offline tests for the Spilhaus current field and the daily ``currents`` job.

No network: the Open-Meteo answers are replayed from the samples recorded in the published
static product (apps/web/public/data/science/spilhaus_currents.json). Nothing here is published.
Skipped where pyproj lacks ESRI:54099 (pyproj < 3.8, e.g. the Python 3.11 CI job).
"""
from __future__ import annotations

import hashlib
import importlib.util
import json
import sys
from pathlib import Path

import numpy as np
import pytest

try:
    from app.ocean import spilhaus_currents as sc
except Exception as exc:  # pyproj missing or without Spilhaus (PROJ < 9.6)
    pytest.skip(f"Spilhaus currents need pyproj>=3.8: {exc}", allow_module_level=True)

REPO = Path(__file__).resolve().parents[3]
SCIENCE = REPO / "apps/web/public/data/science"
PUBLISHED = json.loads((SCIENCE / "spilhaus_currents.json").read_text(encoding="utf-8"))


def published_records():
    return [{"lon": a, "lat": b, "grid_lon": c, "grid_lat": d, "kmh": e, "toward_deg": f}
            for a, b, c, d, e, f in PUBLISHED["samples"]]


def replay_getter(drop_all=False):
    """Answer like Open-Meteo Marine for each requested coordinate, from the recorded samples."""
    by_point = {(r["lon"], r["lat"]): r for r in published_records()}

    def getter(url, params, **_):
        assert url == sc.API
        hour = params["start_hour"]
        lats = [float(v) for v in params["latitude"].split(",")]
        lons = [float(v) for v in params["longitude"].split(",")]
        body = []
        for lon, lat in zip(lons, lats):
            r = None if drop_all else by_point.get((lon, lat))
            body.append({"longitude": r["grid_lon"] if r else lon, "latitude": r["grid_lat"] if r else lat,
                         "hourly": {"time": [hour], "ocean_current_velocity": [r["kmh"] if r else None],
                                    "ocean_current_direction": [r["toward_deg"] if r else None]}})
        return json.dumps(body).encode()

    return getter


def run_forecasts(monkeypatch, tmp_path, getter):
    monkeypatch.setattr(sc, "MAX_COORDS_PER_MINUTE", 10**9)
    monkeypatch.setattr(sc, "http_get", getter)
    spec = importlib.util.spec_from_file_location("run_ocean_forecasts", REPO / "scripts/run_ocean_forecasts.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    out = tmp_path / "live"
    monkeypatch.setattr(sys, "argv", ["run_ocean_forecasts.py", "--out", str(out), "--cache", str(tmp_path / "cache"),
                                      "--jobs", "currents"])
    return module.main(), out


def test_sampling_matches_published_request():
    points = sc.sample_points(sc.ocean_mask(SCIENCE / "one_ocean_land.png"))
    assert len(points) == PUBLISHED["requested_points"]


def test_grid_rebuild_matches_published_field():
    planes, nodes = sc.build_grid(published_records(), sc.ocean_mask(SCIENCE / "one_ocean_land.png"))
    reference = np.frombuffer((SCIENCE / "spilhaus_currents.bin").read_bytes(), "<i2").reshape(4, sc.N, sc.N)
    assert nodes == PUBLISHED["grid_nodes_with_data"]
    assert np.array_equal(planes == sc.NODATA, reference == sc.NODATA)
    # Published sample grid coordinates are rounded to 3 decimals; that moves a few IDW weights.
    diff = np.abs(planes.astype(int) - reference)[:, reference[2] != sc.NODATA]
    assert np.percentile(diff, 99.9) <= 1 and diff.mean() < 0.1


def test_currents_job_publishes_hashed_field(monkeypatch, tmp_path):
    code, out = run_forecasts(monkeypatch, tmp_path, replay_getter())
    assert code == 0
    index = json.loads((out / "index.json").read_text(encoding="utf-8"))
    assert "currents" not in index.get("errors", {})
    field = (out / "spilhaus_currents.bin").read_bytes()
    meta = json.loads((out / "spilhaus_currents.json").read_text(encoding="utf-8"))
    for name in ("spilhaus_currents.bin", "spilhaus_currents.json"):
        entry = index["products"][name]
        assert entry["job"] == "currents" and entry["status"] == "ok"
        assert entry["sha256"] == hashlib.sha256((out / name).read_bytes()).hexdigest()
    assert meta["bin_sha256"] == hashlib.sha256(field).hexdigest()
    assert meta["sample_count"] == PUBLISHED["sample_count"]
    assert meta["valid_time_utc"].endswith(":00Z") and meta["generated_utc"]
    assert len(field) == 4 * sc.N * sc.N * 2
    assert not any(p.name.startswith(".") for p in out.iterdir())  # no cache inside the Pages folder


def test_partial_fetch_publishes_nothing(monkeypatch, tmp_path):
    code, out = run_forecasts(monkeypatch, tmp_path, replay_getter(drop_all=True))
    assert code == 1
    index = json.loads((out / "index.json").read_text(encoding="utf-8"))
    assert "SMOC samples returned" in index["errors"]["currents"]["error"]
    assert not (out / "spilhaus_currents.bin").exists() and not (out / "spilhaus_currents.json").exists()


def test_snapshot_dir_and_prune(tmp_path):
    from datetime import datetime, timezone

    root = tmp_path / "spilhaus_currents"
    cache, hour = sc.snapshot_dir(root, refresh=False, now=datetime(2026, 12, 13, 10, 7, tzinfo=timezone.utc))
    assert hour == "2026-12-13T10:00" and cache.name == "2026-12-13T1000"
    for stamp in ("2026-12-11T1000", "2026-12-12T1000", "2026-12-13T1000"):
        (root / stamp).mkdir(parents=True)
    assert sc.snapshot_dir(root, refresh=False) == (root / "2026-12-13T1000", "2026-12-13T10:00")
    sc.prune(root, keep=2)
    assert sorted(p.name for p in root.iterdir()) == ["2026-12-12T1000", "2026-12-13T1000"]
