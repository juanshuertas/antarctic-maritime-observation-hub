"""Offline tests for the quantum-kernel processing (quantum_kernel.py).

Every example comes from data committed in the repository (the Telemanom benchmark candidates and
the WAP 2024 field stations). Nothing here reaches IBM: the QPU path is exercised with a stand-in
service that records what would have been sent. Skipped when qiskit is not installed (the main
backend CI job); .github/workflows/quantum-tests.yml installs requirements-quantum.txt and runs them.
"""
from __future__ import annotations

import csv
import json
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
import pytest

pytest.importorskip("qiskit")
pytest.importorskip("sklearn")

from app.ocean import quantum_kernel as qk  # noqa: E402

REPO = Path(__file__).resolve().parents[3]


# ----------------------------------------------------------------- real examples load correctly
def test_telemanom_candidates_match_the_committed_benchmark():
    ds = qk.load_telemanom()
    assert ds.X.shape == (106, 4)
    assert int(ds.y.sum()) == 91 and int((ds.y == 0).sum()) == 15
    # results.json counts 15 false positives over all channels; the candidates must agree
    summary = json.loads((REPO / "research/telemanom_benchmark/results.json").read_text())["summary"]
    assert summary["Total"]["false_positives"] == int((ds.y == 0).sum())
    assert len(np.unique(ds.groups)) > 50
    assert np.isfinite(ds.X).all()


def test_first_telemanom_example_is_p1():
    ds = qk.load_telemanom()
    first = ds.meta[0]
    assert first == {"chan_id": "P-1", "sequence": [4520, 4785]}
    assert ds.y[0] == 1          # overlaps the labeled sequence [4536, 4844]
    assert ds.X[0, 0] == pytest.approx(np.log10(0.3396))


@pytest.mark.parametrize("dims", [4, 5])
def test_field_stations_as_4d_and_5d_points(dims):
    ds = qk.load_field(dims)
    assert ds.X.shape == (26, dims)          # 31 stations, 5 without a measured density
    assert ds.task == "regression"
    assert np.isfinite(ds.X).all() and np.isfinite(ds.y).all()
    assert (ds.X[:, 0] < 0).all()            # every station is in the southern hemisphere
    assert set(np.unique(ds.groups)) == {"SE_PACIFIC", "WAP_NORTH"}


def test_field_example_p2p_is_read_as_published():
    ds = qk.load_field(5)
    k = [m["station_id"] for m in ds.meta].index("P2P")
    lat, lon, depth, t, temp = ds.X[k]
    assert (lat, lon, depth, temp) == pytest.approx((-1.323919, -84.564473, 25.0, 22.81))
    assert ds.y[k] == pytest.approx(np.log10(60))
    assert t == pytest.approx(((np.datetime64("2023-12-17") - np.datetime64("2000-01-01")).astype(int) + 3))


def test_generic_csv_loader_reads_a_map_export(tmp_path):
    src = REPO / "research/olea_catalog/field_ground_truth/wap_2024_stations_verified_v3_1.csv"
    out = tmp_path / "export.csv"
    with open(src, encoding="utf-8-sig") as fh, open(out, "w", newline="", encoding="utf-8") as fo:
        w = csv.writer(fo)
        w.writerow(["lat", "lon", "depth_m", "temp_c", "density"])
        for row in csv.DictReader(fh):
            w.writerow([row["latitude"], row["longitude"], row["max_chlorophyll_depth_m"],
                        row["temperature_c"], row["total_microphytoplankton_density_cells_l"]])
    ds = qk.load_csv(out, ["lat", "lon", "depth_m", "temp_c"], "density", "regression")
    assert ds.X.shape == (26, 4)             # empty densities are skipped, never filled
    with pytest.raises(ValueError):
        qk.load_csv(out, ["lat"], "density", "regression")


# ----------------------------------------------------------------- kernels
def test_exact_kernel_is_a_valid_kernel():
    A = qk.scale_to_angles(qk.load_field(5).X) * 0.3
    K = qk.statevector_kernel(A)
    assert K.shape == (26, 26)
    np.testing.assert_allclose(np.diag(K), 1.0, atol=1e-10)
    np.testing.assert_allclose(K, K.T, atol=1e-12)
    assert K.min() >= -1e-12 and K.max() <= 1 + 1e-12
    assert np.linalg.eigvalsh(K).min() > -1e-9


def test_overlap_circuit_estimates_the_exact_kernel():
    from qiskit.primitives import StatevectorSampler
    A = qk.scale_to_angles(qk.load_telemanom().X[:6]) * 0.5
    exact = qk.statevector_kernel(A)
    pub = (qk.overlap_circuit(4), qk.pair_parameters(A))
    res = StatevectorSampler(seed=7).run([pub], shots=4096).result()
    K = qk.kernel_from_counts(6, qk.zero_counts_from_pub(res[0], len(pub[1])), 4096)
    np.testing.assert_allclose(K, exact, atol=0.04)


def test_noisy_fake_backend_runs_all_datasets_in_one_job():
    from qiskit_aer import AerSimulator
    from qiskit_ibm_runtime import SamplerV2
    from qiskit_ibm_runtime.fake_provider import FakeFez
    device = AerSimulator.from_backend(FakeFez(), seed_simulator=1)
    prepared = []
    for ds in (qk.load_telemanom(), qk.load_field(5)):
        A = qk.scale_to_angles(ds.X[:5]) * 0.3
        prepared.append({"ds": ds, "A": A, "params": qk.pair_parameters(A)})
    jobs = []
    kernels = qk._sample(prepared, SamplerV2(mode=device), device, 512, None, {}, print, jobs.append)
    assert len(jobs) == 1 and len(kernels) == 2
    for p, K in zip(prepared, kernels):
        exact = qk.statevector_kernel(p["A"])
        assert np.abs(K - exact).max() < 0.25        # device noise, not a different kernel
        assert np.linalg.eigvalsh(K).min() > -1e-9    # projected to PSD


def test_nearest_psd_keeps_a_psd_matrix():
    K = qk.statevector_kernel(qk.scale_to_angles(qk.load_field(4).X) * 0.2)
    np.testing.assert_allclose(qk.nearest_psd(K), K, atol=1e-9)


# ----------------------------------------------------------------- budget
def test_shots_fill_the_budget_without_exceeding_it():
    n = 6215
    shots = qk.shots_for_budget(n, 540)
    assert qk.estimate_qpu_seconds(n, shots) <= 540 < qk.estimate_qpu_seconds(n, shots + 1)
    assert qk.shots_for_budget(n, 15) <= 0


def test_subsample_keeps_every_rare_example():
    ds = qk.load_telemanom()
    idx = qk.subsample(ds, n_max=40)
    assert len(idx) == 40 and (ds.y[idx] == 0).sum() == 15
    np.testing.assert_array_equal(idx, qk.subsample(ds, n_max=40))


# ----------------------------------------------------------------- QPU path without IBM
class _StandInService:
    def __init__(self, remaining_seconds):
        self.remaining = remaining_seconds
        self.backend_requested = False

    def usage(self):
        return {"usage_limit_seconds": 600, "usage_consumed_seconds": 600 - self.remaining,
                "usage_remaining_seconds": self.remaining}

    def least_busy(self, **kw):
        self.backend_requested = True
        raise AssertionError("must not choose a QPU when the run does not fit")

    backend = least_busy


def test_qpu_without_token_sends_nothing(monkeypatch):
    monkeypatch.delenv("IBM_QUANTUM_TOKEN", raising=False)
    with pytest.raises(SystemExit, match="IBM_QUANTUM_TOKEN is not set"):
        qk.run([qk.load_field(4)], backend="qpu", tune_first=False, log=lambda m: None)


def test_qpu_refuses_when_the_window_is_almost_spent():
    svc = _StandInService(remaining_seconds=40)
    with pytest.raises(SystemExit, match="Nothing sent"):
        qk.run([qk.load_telemanom()], backend="qpu", tune_first=False, log=lambda m: None,
               service_factory=lambda: svc)
    assert not svc.backend_requested


def test_qpu_budget_follows_remaining_allocation():
    svc = _StandInService(remaining_seconds=300)
    with pytest.raises(AssertionError, match="must not choose"):
        # it fits, so it goes on to pick a QPU: the stand-in stops it right there
        qk.run([qk.load_field(4)], backend="qpu", tune_first=False, log=lambda m: None,
               service_factory=lambda: svc)
    assert svc.backend_requested


def test_dry_run_plans_the_full_run_without_a_token(monkeypatch):
    monkeypatch.delenv("IBM_QUANTUM_TOKEN", raising=False)
    datasets = [f() for f in qk.DATASETS.values()]
    out = qk.run(datasets, backend="qpu", dry_run=True, tune_first=False, log=lambda m: None)
    run = out["run"]
    assert out["dry_run"] and run["kernel_circuits"] == 5565 + 325 + 325 + 1770 + 1225 + 1225
    assert run["estimated_qpu_seconds"] <= qk.QPU_SECONDS_BUDGET_MAX
    assert run["shots"] >= qk.SHOTS_MIN


# ----------------------------------------------------------------- end to end
def test_exact_run_compares_quantum_and_classical_on_every_dataset():
    out = qk.run([f() for f in qk.DATASETS.values()], backend="statevector", log=lambda m: None)
    assert set(out["results"]) == {"telemanom", "field4d", "field5d", "seaice_navigation",
                                   "krill_fisheries", "fauna_conservation"}
    tel = out["results"]["telemanom"]
    assert tel["baseline_keep_all"]["false_kept"] == 15
    for block in ("classical_rbf", "quantum_kernel"):
        assert tel[block]["true_kept"] + tel[block]["true_dropped"] == 91
    for name in ("field4d", "field5d"):
        r = out["results"][name]
        assert r["quantum_kernel"]["rmse_log10"] > 0 and r["tuning"]["bandwidth"] in qk.BANDWIDTHS


def test_cli_writes_results_and_never_mentions_a_token(tmp_path):
    env = {k: v for k, v in os.environ.items() if k != "IBM_QUANTUM_TOKEN"}
    proc = subprocess.run([sys.executable, str(REPO / "scripts/run_quantum_kernel.py"), "--datasets", "field4d",
                           "--out", str(tmp_path)], capture_output=True, text=True, env=env, timeout=600)
    assert proc.returncode == 0, proc.stderr
    data = json.loads((tmp_path / "results_statevector.json").read_text())
    assert "field4d" in data["results"]
    assert "token" not in (proc.stdout + json.dumps(data)).lower()


# ----------------------------------------------------------------- maritime security: GFW events
def _gfw_file(tmp_path, n_gap, n_other):
    """Test-only events in the exact format collect_gfw_events.py writes (never published)."""
    feats = []
    for k in range(n_gap + n_other):
        kind = "gap" if k < n_gap else ("encounter", "loitering", "fishing")[k % 3]
        day = 1 + k % 27
        feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [-60.0 + k * 0.1, -62.0 - k * 0.05]},
                      "properties": {"tipo": kind, "inicio_utc": f"2026-11-{day:02d}T0{k % 10}:00:00Z",
                                     "fin_utc": f"2026-11-{day:02d}T{10 + k % 10}:30:00Z"}})
    feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [-60, -62]},
                  "properties": {"tipo": "gap", "inicio_utc": "2026-11-02T00:00:00Z"}})   # no end: skipped
    path = tmp_path / "gfw_events.geojson"
    path.write_text(json.dumps({"type": "FeatureCollection", "features": feats}))
    return path


def test_gfw_events_become_5d_points(tmp_path):
    ds = qk.load_gfw(_gfw_file(tmp_path, 6, 12))
    assert ds.X.shape == (18, 5) and int(ds.y.sum()) == 6
    lat, lon, t, logdur, hour = ds.X[0]
    assert (lat, lon) == pytest.approx((-62.0, -60.0))
    assert 10 ** logdur == pytest.approx(10.5) and hour == pytest.approx(0.0)


def test_gfw_needs_both_kinds(tmp_path):
    with pytest.raises(ValueError):
        qk.load_gfw(_gfw_file(tmp_path, 0, 12))


def test_gfw_is_capped_so_the_month_fits_one_run(tmp_path):
    ds = qk.load_gfw(_gfw_file(tmp_path, 30, 150))
    idx = qk.subsample(ds)
    assert len(idx) == qk.GFW_MAX_POINTS and int(ds.y[idx].sum()) == 30
    datasets = [f() for f in qk.DATASETS.values()] + [ds]
    out = qk.run(datasets, backend="qpu", dry_run=True, tune_first=False, log=lambda m: None)
    assert out["run"]["kernel_circuits"] == 6215 + 4220 + 1770
    assert out["run"]["shots"] >= qk.SHOTS_MIN and out["run"]["estimated_qpu_seconds"] <= 540


def test_dry_run_with_a_key_checks_the_connection_but_sends_no_job(monkeypatch):
    monkeypatch.setenv("IBM_QUANTUM_TOKEN", "not-a-real-key")

    class Device:
        name = "ibm_standin"

    class Svc(_StandInService):
        def least_busy(self, **kw):
            self.backend_requested = True
            return Device()

    svc, lines = Svc(remaining_seconds=600), []
    out = qk.run([qk.load_field(4)], backend="qpu", dry_run=True, tune_first=False,
                 log=lines.append, service_factory=lambda: svc)
    assert out["dry_run"] and out["run"]["connection"] == "ok" and out["run"]["device"] == "ibm_standin"
    assert out["run"]["instance_remaining_seconds_before"] == 600
    assert any("Conexion OK" in line for line in lines)
    assert not any("not-a-real-key" in line for line in lines)



# ----------------------------------------------------------------- sector datasets (published layers)
def test_seaice_points_join_the_four_era5_fields():
    ds = qk.load_seaice()
    assert ds.X.shape == (2625, 5) and set(np.unique(ds.y)) == {0, 1}
    assert int(ds.y.sum()) == 976                      # ERA5 concentration > 0.15
    assert (ds.X[:, 0] <= -50).all()                   # every point south of 50 S
    idx = qk.subsample(ds)
    assert len(idx) == 60 and int(ds.y[idx].sum()) == 30


def test_krill_hauls_read_dates_and_densities():
    ds = qk.load_krill()
    assert ds.X.shape == (544, 4)
    first = ds.X[0]
    assert first[2] == 2008 and first[3] == 15           # 15/01/2008
    assert ds.y[0] == pytest.approx(np.log10(305.411))


def test_fauna_records_without_a_date_are_skipped():
    ds = qk.load_fauna()
    assert ds.X.shape[0] < 1688 and ds.X.shape[1] == 4
    assert 0 < ds.y.mean() < 1


# ----------------------------------------------------------------- map layer from the real QPU runs
def test_published_quantum_map_layer_rebuilds_from_the_qpu_runs(tmp_path):
    runs = [REPO / "research/quantum_kernel", REPO / "research/quantum_kernel/run_52878206279"]
    if not all((r / "results_qpu.json").is_file() for r in runs):
        pytest.skip("QPU run files not in this checkout")
    out = tmp_path / "layer.geojson"
    proc = subprocess.run([sys.executable, str(REPO / "scripts/build_quantum_map_layers.py"), "--no-register",
                           "--out", str(out), *sum((["--run", str(r)] for r in runs), [])],
                          capture_output=True, text=True, timeout=120)
    assert proc.returncode == 0, proc.stderr
    published = REPO / "apps/web/public/data/science/quantum_kernel_layers.geojson"
    assert out.read_bytes() == published.read_bytes()
    doc = json.loads(out.read_text())
    assert {f["properties"]["acierta"] for f in doc["features"]} <= {"ambos", "solo_cuantico", "solo_clasico", "ninguno"}
    assert doc["metadata"]["runs"]["gfw_ais_gaps"]["shots"] == 253      # the AIS-only run wins for AIS
