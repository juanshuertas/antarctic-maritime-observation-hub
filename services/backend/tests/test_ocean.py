"""Offline tests for the OLEA ocean forecasting and monitoring modules.

All series here are constructed inside the test (test-only, never published) so the
machinery can be checked without network access.
"""
from __future__ import annotations

import json
import math
from urllib.error import HTTPError
from datetime import date, datetime, timedelta, timezone

import numpy as np
import pytest

from app.ocean import cameras, common, marine, open_media, sea_level
from app.ocean import sea_ice

sklearn = pytest.importorskip("sklearn")


# ----------------------------------------------------------------------------- sea ice

def _seasonal_series(years=range(1989, 2027), seed=3):
    rng = np.random.default_rng(seed)
    out, anomaly = {}, 0.0
    d = date(years[0], 1, 1)
    end = date(years[-1], 6, 30)
    while d <= end:
        anomaly = 0.97 * anomaly + rng.normal(0, 0.05)
        seasonal = 10 + 8 * np.cos(2 * np.pi * (sea_ice.day_of_year(d) - 260) / 365)
        out[d] = seasonal + anomaly
        d += timedelta(days=1)
    return out


def test_daily_array_fills_only_short_gaps():
    series = {date(2000, 1, 1) + timedelta(days=i): float(i) for i in range(30)}
    for k in (5, 6):                         # 2-day gap -> filled
        series.pop(date(2000, 1, 1) + timedelta(days=k))
    for k in range(12, 17):                  # 5-day gap -> left missing
        series.pop(date(2000, 1, 1) + timedelta(days=k))
    _, x = sea_ice.daily_array(series, start=date(2000, 1, 1))
    assert x[5] == pytest.approx(5.0) and x[6] == pytest.approx(6.0)
    assert np.isnan(x[12:17]).all()


def test_day_of_year_maps_leap_day_to_feb_28():
    assert sea_ice.day_of_year(date(2024, 2, 29)) == sea_ice.day_of_year(date(2023, 2, 28))
    assert sea_ice.day_of_year(date(2023, 12, 31)) == 364


def test_sector_forecast_structure_and_honest_selection():
    result = sea_ice.forecast_sector("Weddell", _seasonal_series()).payload
    assert [f["horizon_days"] for f in result["forecasts"]] == list(sea_ice.HORIZONS)
    for f in result["forecasts"]:
        assert f["p10_mkm2"] <= f["extent_mkm2"] <= f["p90_mkm2"]
    for h, s in result["skill"].items():
        maes = {k: v for k, v in s["mae_mkm2"].items() if v is not None}
        assert s["selected"] == min(maes, key=maes.get)       # published method = lowest test MAE
        assert s["mae_mkm2"]["climatology"] > s["mae_mkm2"]["damped_persistence"]


# ----------------------------------------------------------------------------- sea level

def test_parse_uhslc_drops_missing_values():
    hours, level = sea_level.parse_uhslc_csv("2020,1,1,0,1500\n2020,1,1,1,-32767\n2020,1,1,2,1520\n")
    assert len(hours) == 2 and hours[1] - hours[0] == 2
    assert level.tolist() == [1.5, 1.52]


def test_wind_components_follow_meteorological_convention():
    met = sea_level.parse_open_meteo_hourly({"hourly": {
        "time": ["2026-01-01T00:00", "2026-01-01T01:00"], "pressure_msl": [1000, 1001],
        "wind_speed_10m": [10, 10], "wind_direction_10m": [0, 90]}})
    assert met["v"][0] == pytest.approx(-10)     # from the north blows southward
    assert met["u"][1] == pytest.approx(-10)     # from the east blows westward


def test_ioc_parser_removes_spikes_and_picks_preferred_sensor():
    t0 = datetime(2026, 12, 1, tzinfo=timezone.utc)
    rows = []
    for i in range(240):
        stamp = (t0 + timedelta(minutes=15 * i)).strftime("%Y-%m-%d %H:%M:%S")
        level = 1.0 + 0.5 * np.sin(2 * np.pi * i / 49.7) + (9.0 if i == 100 else 0.0)
        rows.append({"stime": stamp, "slevel": level, "sensor": "rad"})
        rows.append({"stime": stamp, "slevel": 0.97, "sensor": "atm"})
    hours, z, sensor = sea_level.parse_ioc(rows, ("pr1", "rad"))
    assert sensor == "rad" and len(hours) == 60
    assert z.max() < 1.6                          # the 9 m spike is gone


def test_tide_fit_recovers_a_known_m2_constituent():
    pytest.importorskip("utide")
    hours = np.arange(0, 24 * 120, dtype=np.int64) + 480000
    m2 = 12.4206012
    level = 0.8 * np.cos(2 * np.pi * hours / m2 + 0.3) + 2.0
    coef = sea_level.fit_tide(hours, level, lat=-65.0)
    pred = sea_level.predict_tide(coef, hours)
    assert np.abs(pred - level).max() < 0.02
    # UTide reports the amplitude corrected by the M2 nodal factor (0.96-1.04), the signal has none.
    assert coef.A[list(coef.name).index("M2")] == pytest.approx(0.8, rel=0.05)


# ----------------------------------------------------------------------------- navigation

def test_wmo_scales():
    assert marine.sea_state(0.0) == (0, "calma")
    assert marine.sea_state(5.0) == (6, "muy gruesa")
    assert marine.sea_state(7.5)[0] == 7
    assert marine.beaufort(33.9) == 7 and marine.beaufort(34) == 8 and marine.beaufort(70) == 12


@pytest.mark.parametrize("missing_wind", [False, True])
def test_drake_route_distance_and_windows_with_stub_api(missing_wind):
    route = marine._great_circle(marine.USHUAIA, marine.FILDES, 12)
    assert 500 < marine.route_distance_nm(route) < 560
    now = datetime(2026, 12, 9, 1, 0, tzinfo=timezone.utc)
    times = [(now.replace(minute=0) + timedelta(hours=h)).strftime("%Y-%m-%dT%H:%M") for h in range(0, 168)]

    def getter(url, params, **kw):
        n = len(params["latitude"].split(","))
        var = params["hourly"]
        value = 3.0 if var == "wave_height" else 25.0
        payload = [{"hourly": {"time": times, var: [value] * len(times)}} for _ in range(n)]
        if missing_wind and var == "wind_speed_10m":
            payload[0]["hourly"][var][5] = None
        return json.dumps(payload).encode()

    result = marine.drake_windows(now, getter)
    assert result["windows"] and result["windows"][0]["depart_utc"] == "2026-12-09T06:00:00Z"
    w = result["windows"][0]
    assert w["complete"] is not missing_wind
    if missing_wind:
        assert w["max_hs_m"] is None and w["max_wind_kn"] is None
        assert result["windows"][1]["complete"]
    else:
        assert w["max_hs_m"] == 3.0 and w["wmo_sea_state"] == 5 and w["beaufort"] == 6


def test_http_failure_omits_request_query(monkeypatch):
    def reject(request, **kwargs):
        raise HTTPError(request.full_url, 403, request.full_url, None, None)

    monkeypatch.setattr(common, "urlopen", reject)
    with pytest.raises(RuntimeError, match=r"^GET failed: example\.org \(HTTP 403\)$"):
        common.http_get("https://example.org/rest", {"api_key": "test-only"})


def test_sea_level_preprocessing_is_independent_of_future_observations():
    hours = np.arange(24 * 5)
    level = np.sin(hours * np.pi / 6)
    cutoff = 24 * 3 + 12
    modified = level.copy()
    modified[cutoff:] += 100
    for raw in (level[:cutoff], modified):
        clean = sea_level.despike(raw)
        baseline = sea_level.trailing_median(hours[:len(raw)], clean, days=2, min_days=1)
        expected = sea_level.trailing_median(hours, sea_level.despike(level), days=2, min_days=1)
        np.testing.assert_allclose(baseline[:cutoff], expected[:cutoff])


def test_wind_history_uses_exact_lags_and_includes_hours_before_forecast_origin():
    hours = np.arange(100, 120)
    wind = (hours - 100).astype(float)
    np.testing.assert_allclose(sea_level.wind_history(np.array([110, 111, 112]), hours, wind),
                               [5.5, 6.5, 7.5])


# ----------------------------------------------------------------------------- cameras

def test_persistent_candidates_are_flagged_as_fixed_objects():
    box = [0.67, 0.72, 0.90, 0.91]
    rows = [{"sha256": f"frame{i}", "boxes": [box]} for i in range(5)]
    entry = {"sha256": "now", "analysis": {"detection": {"status": "ok", "vessel_candidates": [
        {"score": 0.96, "box_rel": [0.68, 0.72, 0.90, 0.90]}, {"score": 0.6, "box_rel": [0.1, 0.1, 0.2, 0.2]}]}}}
    cameras.flag_persistent(entry, rows)
    cands = entry["analysis"]["detection"]["vessel_candidates"]
    assert cands[0]["persistent_fixed_object"] is True
    assert cands[1]["persistent_fixed_object"] is False
    assert entry["analysis"]["detection"]["non_persistent_candidates"] == 1


def test_offline_usap_camera_is_reported_not_filled():
    cam = next(c for c in cameras.CAMERAS if c.key == "usap_southpole_aro")
    getter = lambda url, params=None, **kw: b"camera-offline.jpg,Disabled,Seasonal Downtime"
    entry = cameras.check_camera(cam, datetime(2026, 12, 9, tzinfo=timezone.utc), None, detect=False, getter=getter)
    assert entry["status"] == "offline" and entry["reason"] == "Seasonal Downtime"
    assert "analysis" not in entry and entry["stored_image"] is None


def test_aad_page_parser_reads_utc_from_file_name():
    cam = next(c for c in cameras.CAMERAS if c.key == "aad_casey")
    html = b'<img src="https://images.antarctica.gov.au/webcams/casey/2026/12/09/C2612090136s.jpg">'
    url, stamp = cameras._aad_image(cam, lambda *a, **k: html)
    assert url.endswith("C2612090136s.jpg") and stamp == "2026-12-09T01:36:00Z"


# ----------------------------------------------------------------------------- open media

@pytest.mark.parametrize("name,ok", [("CC BY-SA 4.0", True), ("CC BY 2.0", True), ("CC0", True),
                                     ("Public domain", True), ("CC BY-NC 4.0", False), ("CC BY-ND 2.0", False),
                                     ("All rights reserved", False), (None, False)])
def test_licence_filter(name, ok):
    assert open_media.licence_ok(name) is ok


def test_inaturalist_keeps_only_redistributable_photos():
    payload = {"results": [
        {"id": 1, "geojson": {"coordinates": [-58.9, -62.2]}, "taxon": {"name": "Pygoscelis papua"},
         "photos": [{"url": "https://x/square.jpg", "license_code": "cc-by", "attribution": "(c) a, CC BY"}]},
        {"id": 2, "geojson": {"coordinates": [-58.9, -62.2]}, "taxon": {"name": "Pygoscelis papua"},
         "photos": [{"url": "https://x/square.jpg", "license_code": "cc-by-nc", "attribution": "(c) b"}]},
    ]}
    items = open_media.inaturalist_items(datetime(2026, 12, 9, tzinfo=timezone.utc), lambda *a, **k: json.dumps(payload).encode())
    assert [i["id"] for i in items] == ["inat:1"]
    assert items[0]["media_url"] == "https://x/medium.jpg"


def test_vision_descriptors_on_constructed_image():
    PIL = pytest.importorskip("PIL")
    from PIL import Image

    from app.ocean import vision

    img = Image.new("RGB", (200, 100), (250, 250, 250))
    img.paste((20, 40, 80), (0, 50, 200, 100))
    d = vision.descriptors(img)
    assert 0.45 < d["white_pixel_share"] < 0.55
    assert d["dark_frame"] is False


# ----------------------------------------------------------------------------- 4D camera scenes
def _picture(color: tuple[int, int, int]) -> bytes:
    import io

    from PIL import Image
    out = io.BytesIO()
    Image.new("RGB", (64, 36), color).save(out, "JPEG")
    return out.getvalue()


def test_4d_lift_keeps_the_picture_seen_from_the_camera():
    from app.ocean import camera_4d
    disparity = np.linspace(0, 1, 36 * 64).reshape(36, 64)
    s = camera_4d.lift(np.zeros((36, 64, 3), np.uint8), disparity)
    tan = np.tan(np.radians(camera_4d.FOV_DEG) / 2)
    x, y, z = s["xyz"].T
    assert np.allclose(((x / -z) / (2 * tan * 64 / 36) + .5) * 64 - .5, np.tile(np.arange(64), 36), atol=1e-3)
    assert np.allclose((.5 - (y / -z) / (2 * tan)) * 36 - .5, np.repeat(np.arange(36), 64), atol=1e-3)
    assert abs(-z.max() - 1) < 1e-5 and abs(-z.min() - camera_4d.FAR) < 1e-4
    assert camera_4d.read_ply_count(camera_4d.ply(s, "prueba")) == 36 * 64


def test_4d_scene_spaces_prunes_and_never_repeats_a_frame(tmp_path):
    from app.ocean import camera_4d
    depth = lambda image: np.full((9, 16), .5)
    meta = {"key": "cam", "name": "Cam", "credit": "NSF"}
    put = lambda sha, t: camera_4d.publish_frame(tmp_path, meta, _picture((9, 9, 9)), sha, t, depth)
    assert put("a", "2026-12-01T00:00:00Z")
    assert not put("a", "2026-12-01T09:00:00Z")   # same picture
    assert not put("b", "2026-12-01T03:00:00Z")   # too soon
    assert put("b", "2026-12-01T06:00:00Z")
    assert put("c", "2026-12-08T03:00:00Z")       # the first one is now older than a week
    doc = json.loads((tmp_path / "4d/cam/scene.json").read_text())
    assert [f["sha256"] for f in doc["frames"]] == ["b", "c"] and doc["relief"] == "estimado"
    assert len(list((tmp_path / "4d/cam").glob("*.webp"))) == 4


def test_4d_frames_only_from_cameras_that_allow_it():
    seen = []
    getter = lambda url, params=None, **kw: b"x.jpg,Live" if params else _picture((120, 130, 140))
    now = datetime(2026, 12, 28, tzinfo=timezone.utc)
    usap = next(c for c in cameras.CAMERAS if c.key == "usap_palmer")
    entry = cameras.check_camera(usap, now, None, detect=False, getter=getter, on_frame=lambda *a: seen.append(a[0].key))
    assert seen == ["usap_palmer"] and "NSF" not in entry["licence"] and "National Science Foundation" in entry["credit"]
    casey = next(c for c in cameras.CAMERAS if c.key == "aad_casey")
    html = b'src="https://images.antarctica.gov.au/webcams/casey/2026/12/09/C2612090136s.jpg"'
    pages = lambda url, params=None, **kw: _picture((1, 2, 3)) if url.endswith(".jpg") else html
    entry = cameras.check_camera(casey, now, None, detect=False, getter=pages, on_frame=lambda *a: seen.append(a[0].key))
    assert seen == ["usap_palmer"] and entry["status"] == "live" and "sin alterar" in entry["licence"]


def test_vision_tidy_keeps_one_box_per_object_and_drops_group_boxes():
    from app.ocean import vision
    a, b = [0.10, 0.1, 0.2, 0.3], [0.30, 0.1, 0.4, 0.3]
    found = [{"label": "pingüino", "score": s, "box_rel": q} for s, q in ((0.9, a), (0.6, [0.11, 0.1, 0.2, 0.3]), (0.8, b), (0.4, [0.05, 0.05, 0.45, 0.35]))]
    assert [q["box_rel"] for q in vision.tidy(found)] == [a, b]
    assert "persona" not in {v[0] for v in vision.OBJECTS.values()}


from app.ocean import vision  # noqa: E402


def test_panorama_windows_cover_the_circle_and_wrap():
    assert vision.windows(1280, 720) == [(0, 1280)]
    parts = vision.windows(4000, 800)
    covered = {(x + i) % 4000 for x, width in parts for i in range(width)}
    assert len(covered) == 4000 and any(x + width > 4000 for x, width in parts)
    # A 2:1 picture is a panorama too (until 28 Dec 2026 it was read whole), and one that does not go round stays inside.
    assert len(vision.windows(4096, 2048)) > 1
    open_parts = vision.windows(4000, 800, closed=False)
    assert open_parts[0][0] == 0 and open_parts[-1][0] + open_parts[-1][1] == 4000


def test_window_boxes_return_to_the_whole_picture():
    whole = {"label": "témpano", "score": 0.8, "box_rel": [0.5, 0.2, 0.6, 0.4]}
    cut = {"label": "témpano", "score": 0.8, "box_rel": [0.9, 0.2, 1.0, 0.4]}
    out = vision.merge_windows([(3600, 1280, [whole, cut])], 4000)
    assert len(out) == 1 and out[0]["box_rel"] == [0.06, 0.2, 0.092, 0.4]


# ----------------------------------------------------------------------------- 360-degree pictures
# Constructed pictures, test-only: a grey world with bright squares where the "objects" are.

def _sphere_with_marks(w=1440, h=720, marks=()):
    """Equirectangular picture with a bright patch of ``size`` degrees at each (lon, lat) in degrees."""
    rgb = np.full((h, w, 3), 90, np.uint8)
    lon = (np.arange(w) + 0.5) / w * 360 - 180
    lat = 90 - (np.arange(h) + 0.5) / h * 180
    for mlon, mlat, size in marks:
        d_lon = (lon[None, :] - mlon + 180) % 360 - 180
        inside = (np.abs(d_lon) * np.cos(np.radians(mlat)) < size / 2) & (np.abs(lat[:, None] - mlat) < size / 2)
        rgb[inside] = 250
    return rgb


def _bright_finder(image):
    """Stand-in for the model: one box around each bright blob in the view (4-connected)."""
    from scipy import ndimage

    a = np.asarray(image)[..., 0] > 200
    lab, n = ndimage.label(a)
    h, w = a.shape
    out = []
    for sl in ndimage.find_objects(lab):
        y, x = sl
        out.append({"label": "témpano", "score": 0.9, "box_rel": [x.start / w, y.start / h, x.stop / w, y.stop / h]})
    return out


def test_sphere_views_cover_horizon_and_below_and_skip_narrow_strips():
    assert len(vision.eyes_for(4096, 2048)) == 20
    assert {e["ring"] for e in vision.eyes_for(4096, 2048)} == {0, 1}
    assert vision.eyes_for(6000, 1000) == []                      # reaches 30 degrees: windows are enough
    assert len(vision.eyes_for(4096, 1300)) == 8                  # reaches 57 degrees: horizon ring only
    u, v = vision.to_sphere(0.5, 0.5, 0.0, 0.0)
    assert abs(u - 0.5) < 1e-9 and abs(v - 0.5) < 1e-9
    assert abs(vision.to_sphere(1.0, 0.5, 0.0, 0.0)[0] - (0.5 + 40 / 360)) < 1e-9


def test_view_puts_the_mark_in_the_middle():
    rgb = _sphere_with_marks(marks=[(90, 0, 6)])
    view = vision.view_of(rgb, math.pi / 2, 0.0, 101)   # yaw 0 looks at the middle of the picture (lon 0)
    assert view[50, 50, 0] > 200 and view[50, 5, 0] < 120


def test_read_sphere_finds_marks_on_the_seam_and_far_below_once_each():
    # One on the seam (lon 180), one at the horizon, one 62 degrees down: the old reading never looked there.
    rgb = _sphere_with_marks(w=2048, h=1024, marks=[(180, 0, 8), (40, -3, 6), (-100, -62, 8)])
    from PIL import Image

    found = vision.read_sphere(Image.fromarray(rgb), find=_bright_finder)
    assert len(found) == 3
    centres = [((b[0] + b[2]) / 2, (b[1] + b[3]) / 2) for b in (q["box_rel"] for q in found)]
    for lon, lat, _ in [(180, 0, 8), (40, -3, 6), (-100, -62, 8)]:
        ex, ey = (lon + 180) / 360 % 1, (90 - lat) / 180
        assert any(min(abs(cx - ex), 1 - abs(cx - ex)) < 0.03 and abs(cy - ey) < 0.03 for cx, cy in centres), (lon, lat)


def test_join_sphere_counts_a_seam_box_once():
    a = {"label": "barco", "score": 0.9, "xywh": (0.99, 0.5, 0.02, 0.05)}
    b = {"label": "barco", "score": 0.8, "xywh": (-0.0105 + 1, 0.5, 0.02, 0.05)}
    c = {"label": "barco", "score": 0.7, "xywh": (0.0, 0.5, 0.01, 0.05)}
    out = vision.join_sphere([a, b, c])
    assert len(out) == 1 and out[0]["box_rel"][2] <= 1.0
