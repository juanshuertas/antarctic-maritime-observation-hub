"""Khalifa/KU sediment-thickness pipeline: machinery and negative-result checks.

The grids come from ``make_geophysics_fixtures.py``: synthetic, test-only, written
to a pytest temp dir and never published. ``signal`` has thickness that depends
on the predictors; ``nosignal`` has none, so a sound blocked/buffered CV must
refuse to call it supported.
"""
from __future__ import annotations

import pytest

pytest.importorskip("scipy", reason="NetCDF fixtures need scipy (requirements-geophysics.txt)")

from app.services import geophysics_catalog as cat  # noqa: E402
from app.services import geophysics_ml as ml  # noqa: E402
from app.services.polar_stereographic import lonlat_to_xy, xy_to_lonlat  # noqa: E402

from make_geophysics_fixtures import build  # noqa: E402


@pytest.fixture(scope="module")
def fixtures(tmp_path_factory):
    root = tmp_path_factory.mktemp("geophysics_fixtures")
    for scenario in ("signal", "nosignal"):
        build(root / scenario, scenario)
    return root


def _run(path):
    ds = ml.build_dataset(path, label_units="km", max_points=4000)
    return ml.train_and_validate(ds, random_forest=False)


def test_signal_fixture_is_supported(fixtures):
    result = _run(fixtures / "signal")
    assert result["gates"]["beats_mean"]
    assert result["hypothesis_supported"] is True
    assert result["verdict"].startswith("SUPPORTED")


def test_nosignal_fixture_is_not_supported(fixtures):
    result = _run(fixtures / "nosignal")
    assert result["hypothesis_supported"] is False
    assert result["verdict"].startswith("NOT SUPPORTED")
    # Below the training mean no gate may count, even if raw k-NN skill is positive.
    if not result["gates"]["beats_mean"]:
        assert not result["gates"]["gate1_beats_bathymetry_alone"]
        assert not result["gates"]["gate2_beats_spatial_proximity"]
        assert "fails both gates" not in result["verdict"]


def test_excluded_doi_is_not_in_catalogue():
    # run_ku_block_cv_2deg.py refuses to validate if this DOI is referenced.
    text = open(cat.__file__, encoding="utf-8").read()
    assert "10.1594/PANGAEA.869912" not in text


def test_polar_stereographic_round_trip():
    lon, lat = -60.0, -65.0
    x, y = lonlat_to_xy(lon, lat)
    back_lon, back_lat = xy_to_lonlat(x, y)
    assert back_lon == pytest.approx(lon, abs=1e-6)
    assert back_lat == pytest.approx(lat, abs=1e-6)
