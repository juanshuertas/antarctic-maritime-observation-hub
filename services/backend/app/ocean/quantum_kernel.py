"""Quantum-kernel processing for OLEA data on IBM Quantum (or a simulator).

One fidelity kernel, k(x, y) = |<0|U(y)^dagger U(x)|0>|^2 with a ZZ feature map (one qubit per
feature), is estimated for every pair of points of each dataset. All datasets go to the QPU in
ONE Sampler V2 job (one PUB per dataset), so a single run can spend the month's allocation at
once instead of in small pieces. The kernels then feed support-vector / kernel-ridge models that
are scored against the classical RBF version of the same model on the same points.

Datasets (all real, committed in the repository; nothing is made up):

* ``telemanom``: the 106 candidate anomalies that OLEA's LSTM detector (``anomaly.py``) flagged on
  the 82 NASA JPL SMAP/MSL channels (``research/telemanom_benchmark/channels.jsonl``); 91 overlap an
  expert label, 15 do not. Task: classify true vs false candidates (4 qubits).
* ``field4d``: the WAP 2024 field stations with a measured microphytoplankton density
  (``research/olea_catalog/field_ground_truth``), as map points (latitude, longitude,
  depth of chlorophyll maximum, sampling time). Task: regress log10 density (4 qubits).
* ``field5d``: the same stations plus water temperature as a fifth dimension (5 qubits).
* ``gfw_ais_gaps`` (``load_gfw``): maritime-security events south of 50 S from Global Fishing Watch
  as published by ``collect_gfw_events.py``; tells AIS signal gaps from other events (5 qubits).
* ``seaice_navigation``: sea ice or open water from the atmosphere (ERA5, 5 qubits): navigation safety.
* ``krill_fisheries``: krill density in high-density hauls (KRILLBASE, 4 qubits): fisheries.
* ``fauna_conservation``: penguins vs other fauna records (OBIS/GBIF layer, 4 qubits): conservation.
* ``csv``: any table exported from the 4D/5D map, choosing 2 to 8 columns and a target.

Backends: ``statevector`` (exact, classical, default and what CI runs), ``fake`` (shots on Aer
with the noise model of IBM's ``FakeFez``; no account), ``qpu`` (a real IBM Quantum QPU through
``qiskit-ibm-runtime``; needs ``IBM_QUANTUM_TOKEN`` and ``IBM_QUANTUM_INSTANCE`` in the
environment). On ``qpu`` the shots are chosen to fill a QPU-seconds budget (default: what is left
in the instance's 28-day window minus a safety margin, at most ``QPU_SECONDS_BUDGET_MAX``); the job
is not sent if the estimate exceeds the budget or the remaining allocation, and is cancelled while
queued if IBM's own estimate exceeds the budget.

Honest scope: with up to 10 QPU minutes per 28 days (Open Plan) and today's noisy QPUs, this does
not speed up the map. It measures whether a quantum kernel helps on these data, compared with the
classical kernel. The map keeps its classical path.
"""
from __future__ import annotations

import csv
import json
import math
import os
import threading
import time
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Any, Callable

import numpy as np

REPO = Path(__file__).resolve().parents[4]
TELEMANOM_FILE = REPO / "research" / "telemanom_benchmark" / "channels.jsonl"
FIELD_FILE = REPO / "research" / "olea_catalog" / "field_ground_truth" / "wap_2024_stations_verified_v3_1.csv"
PUBLIC_DATA = REPO / "apps" / "web" / "public" / "data"
ERA5_DIR = PUBLIC_DATA / "science"
KRILL_FILE = PUBLIC_DATA / "verified_layers" / "fauna_krill_swarms.geojson"
FAUNA_FILE = PUBLIC_DATA / "verified_layers" / "antarctic_marine_monitoring.csv"
SECTOR_MAX_POINTS = 50  # 1,225 circuits per sector dataset; keeps ~90 shots per circuit in 540 s

SEED = 20261230
FEATURE_MAP_REPS = 2
SHOTS_MIN = 64
SHOTS_MAX = 4096
MAX_POINTS_PER_DATASET = 130          # 130 points -> 8,385 kernel circuits
QPU_SECONDS_BUDGET_MAX = 540.0        # Open Plan: up to 600 QPU s per 28-day window
QPU_SAFETY_MARGIN_SECONDS = 45.0
# QPU time model, used only to choose shots and to decide whether to submit. Measured on
# ibm_kingston (job dcqqobh8s8ec73d8ukcg, 31 Dec 2026): 12,205 circuits x 118 shots used 407 QPU s,
# i.e. ~0.28 ms per shot all included; 0.30 ms keeps a margin.
SECONDS_PER_SHOT = 0.00030
SECONDS_PER_CIRCUIT = 0.002
JOB_OVERHEAD_SECONDS = 10.0


# --------------------------------------------------------------------------- datasets
@dataclass
class Dataset:
    name: str
    task: str                       # "classification" or "regression"
    X: np.ndarray                   # (n, d) raw features
    y: np.ndarray
    feature_names: list[str]
    groups: np.ndarray | None = None
    source: str = ""
    meta: list[dict[str, Any]] = field(default_factory=list)
    max_points: int = 0             # 0 = MAX_POINTS_PER_DATASET

    @property
    def dims(self) -> int:
        return int(self.X.shape[1])


def load_telemanom(path: Path = TELEMANOM_FILE) -> Dataset:
    X, y, groups, meta = [], [], [], []
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        row = json.loads(line)
        n_test = max(int(row["n_test"]), 1)
        for (start, end), score in zip(row["predicted_sequences"], row["scores"]):
            hit = any(start <= b and a <= end for a, b in row["labeled_sequences"])
            X.append([math.log10(max(float(score), 1e-6)), math.log10(end - start + 1),
                      start / n_test, float(row["normalized_mae"])])
            y.append(int(hit))
            groups.append(row["chan_id"])
            meta.append({"chan_id": row["chan_id"], "sequence": [start, end]})
    return Dataset("telemanom", "classification", np.asarray(X, float), np.asarray(y, int),
                   ["log10_score", "log10_length", "relative_start", "channel_normalized_mae"],
                   np.asarray(groups), _rel(path), meta)


def _period_midpoint(period: str) -> float:
    """'2023-12-17/2023-12-23' -> days since 2000-01-01 at the midpoint."""
    parts = [date.fromisoformat(p.strip()) for p in period.split("/") if p.strip()]
    days = [(p - date(2000, 1, 1)).days for p in parts]
    return sum(days) / len(days)


def load_field(dims: int = 4, path: Path = FIELD_FILE) -> Dataset:
    """Field stations as map points; only rows with every needed value measured."""
    if dims not in (4, 5):
        raise ValueError("field dataset is 4D (lat, lon, depth, time) or 5D (+ temperature)")
    names = ["latitude", "longitude", "max_chlorophyll_depth_m", "sampling_days_since_2000"]
    if dims == 5:
        names.append("temperature_c")
    X, y, groups, meta = [], [], [], []
    with open(path, encoding="utf-8-sig", newline="") as fh:
        for row in csv.DictReader(fh):
            dens = (row.get("total_microphytoplankton_density_cells_l") or "").strip()
            needed = [row["latitude"], row["longitude"], row["max_chlorophyll_depth_m"], row["sampling_period"]]
            if dims == 5:
                needed.append(row["temperature_c"])
            if not dens or any(not str(v).strip() for v in needed) or float(dens) <= 0:
                continue
            vec = [float(row["latitude"]), float(row["longitude"]), float(row["max_chlorophyll_depth_m"]),
                   _period_midpoint(row["sampling_period"])]
            if dims == 5:
                vec.append(float(row["temperature_c"]))
            X.append(vec)
            y.append(math.log10(float(dens)))
            groups.append(row["region"])
            meta.append({"station_id": row["station_id"], "region": row["region"]})
    return Dataset(f"field{dims}d", "regression", np.asarray(X, float), np.asarray(y, float),
                   names, np.asarray(groups), _rel(path), meta)


def load_csv(path: Path, columns: list[str], target: str, task: str,
             group: str | None = None, name: str = "csv") -> Dataset:
    """Any table exported from the map: 2-8 numeric feature columns and a target column.
    Rows with an empty or non-numeric value are skipped (never filled in)."""
    if not 2 <= len(columns) <= 8:
        raise ValueError("choose between 2 and 8 feature columns (one qubit each)")
    if task not in ("classification", "regression"):
        raise ValueError("task must be classification or regression")
    X, y, groups = [], [], []
    with open(path, encoding="utf-8-sig", newline="") as fh:
        for row in csv.DictReader(fh):
            try:
                vec = [float(row[c]) for c in columns]
                t = float(row[target])
            except (KeyError, TypeError, ValueError):
                continue
            if not all(math.isfinite(v) for v in vec + [t]):
                continue
            X.append(vec)
            y.append(int(t) if task == "classification" else t)
            groups.append(row.get(group, "") if group else len(groups))
    if len(X) < 4:
        raise ValueError(f"{path}: fewer than 4 usable rows")
    return Dataset(name, task, np.asarray(X, float), np.asarray(y), list(columns),
                   np.asarray(groups) if group else None, str(path))


# --------------------------------------------------------------------------- sector datasets
def _day_of_year_and_year(text: str) -> tuple[float, float] | None:
    """'15/01/2008' or ISO '2008-01-15[T..]' -> (day of year, year)."""
    from datetime import datetime
    text = (text or "").strip()
    for fmt in ("%d/%m/%Y", "%Y-%m-%d"):
        try:
            dt = datetime.strptime(text[:10], fmt)
            return float(dt.timetuple().tm_yday), float(dt.year)
        except ValueError:
            continue
    return None


def load_seaice(era5_dir: Path = ERA5_DIR) -> Dataset:
    """Navigation and maritime safety: is there sea ice (ERA5 concentration > 0.15) at a point,
    from the atmosphere alone (latitude, longitude, 2 m air temperature, 10 m wind, sea-level
    pressure)? ERA5 snapshot published by OLEA (ARCO-ERA5, 2026-06-21 12 UTC); SST is left out
    on purpose because it nearly gives the answer away."""
    fields = {}
    for v in ("sic", "t2m", "wind10m", "msl"):
        doc = json.loads((Path(era5_dir) / f"polar_era5_{v}.geojson").read_text(encoding="utf-8"))
        fields[v] = {tuple(f["geometry"]["coordinates"]): f["properties"].get("value") for f in doc["features"]}
    X, y = [], []
    for (lon, lat), sic in sorted(fields["sic"].items()):
        vals = [fields[v].get((lon, lat)) for v in ("t2m", "wind10m", "msl")]
        if sic is None or any(v is None for v in vals):
            continue
        X.append([float(lat), float(lon), *map(float, vals)])
        y.append(int(float(sic) > 0.15))
    return Dataset("seaice_navigation", "classification", np.asarray(X, float), np.asarray(y, int),
                   ["latitude", "longitude", "t2m_c", "wind10m_m_s", "msl_hpa"], None,
                   _rel(Path(era5_dir) / "polar_era5_sic.geojson"), max_points=60)


def load_krill(path: Path = KRILL_FILE) -> Dataset:
    """Fisheries: log10 density of Antarctic krill in high-density net hauls (KRILLBASE,
    Atkinson et al. 2017) from latitude, longitude, year and day of year (4D)."""
    doc = json.loads(Path(path).read_text(encoding="utf-8"))
    X, y = [], []
    for f in doc["features"]:
        props, coords = f.get("properties") or {}, (f.get("geometry") or {}).get("coordinates") or []
        when = _day_of_year_and_year(props.get("date", ""))
        dens = props.get("density_ind_m2")
        if len(coords) < 2 or when is None or dens is None or float(dens) <= 0:
            continue
        X.append([float(coords[1]), float(coords[0]), when[1], when[0]])
        y.append(math.log10(float(dens)))
    return Dataset("krill_fisheries", "regression", np.asarray(X, float), np.asarray(y, float),
                   ["latitude", "longitude", "year", "day_of_year"], None, _rel(path),
                   max_points=SECTOR_MAX_POINTS)


def load_fauna(path: Path = FAUNA_FILE) -> Dataset:
    """Conservation: are OBIS/GBIF records in OLEA's marine monitoring layer penguins or other
    fauna, by latitude, longitude, year and day of year (4D)? Rows without a date are skipped."""
    X, y = [], []
    with open(path, encoding="utf-8-sig", newline="") as fh:
        for row in csv.DictReader(fh):
            when = _day_of_year_and_year(row.get("event_date", ""))
            try:
                lat, lon = float(row["latitude"]), float(row["longitude"])
            except (KeyError, ValueError):
                continue
            if when is None or not row.get("category"):
                continue
            X.append([lat, lon, when[1], when[0]])
            y.append(int(row["category"] == "penguins"))
    return Dataset("fauna_conservation", "classification", np.asarray(X, float), np.asarray(y, int),
                   ["latitude", "longitude", "year", "day_of_year"], None, _rel(path),
                   max_points=SECTOR_MAX_POINTS)


GFW_MAX_POINTS = 60    # 1,770 circuits: keeps ~118 shots per circuit for all sectors in one 540 s run


def _iso_days(ts: str) -> float:
    from datetime import datetime
    dt = datetime.fromisoformat(ts.replace("Z", "+00:00"))
    return (dt - datetime(2000, 1, 1, tzinfo=dt.tzinfo)).total_seconds() / 86400.0


def load_gfw(path: Path) -> Dataset:
    """Maritime events south of 50 S from Global Fishing Watch, as written by
    ``scripts/collect_gfw_events.py`` (``gfw_events.geojson``). Each event is a 5D point:
    latitude, longitude, start time, log10 duration in hours and UTC hour of day. Task: tell AIS
    signal gaps (vessels that stop transmitting) from the other events (fishing, encounter,
    loitering, port visit) by where, when and for how long they happen. GFW events are model
    estimates over AIS: they describe behaviour, not intent, and gaps carry no vessel identity.
    Licence CC BY-NC 4.0 (non-commercial)."""
    doc = json.loads(Path(path).read_text(encoding="utf-8"))
    X, y, meta = [], [], []
    for feat in doc.get("features") or []:
        props = feat.get("properties") or {}
        coords = (feat.get("geometry") or {}).get("coordinates") or []
        start, end = props.get("inicio_utc"), props.get("fin_utc")
        if len(coords) < 2 or not start or not end or not props.get("tipo"):
            continue
        try:
            t0, t1 = _iso_days(start), _iso_days(end)
        except ValueError:
            continue
        hours = (t1 - t0) * 24.0
        if hours <= 0:
            continue
        X.append([float(coords[1]), float(coords[0]), t0, math.log10(hours), (t0 % 1.0) * 24.0])
        y.append(int(props["tipo"] == "gap"))
        meta.append({"tipo": props["tipo"]})
    if len(X) < 10 or len(set(y)) < 2:
        raise ValueError(f"{path}: needs at least 10 events of both kinds (gaps and others)")
    return Dataset("gfw_ais_gaps", "classification", np.asarray(X, float), np.asarray(y, int),
                   ["latitude", "longitude", "start_days_since_2000", "log10_duration_h", "utc_hour"],
                   None, _rel(path), meta, max_points=GFW_MAX_POINTS)


def _rel(path: Path) -> str:
    try:
        return str(Path(path).resolve().relative_to(REPO))
    except ValueError:
        return str(path)


def subsample(ds: Dataset, n_max: int | None = None, seed: int = SEED) -> np.ndarray:
    """At most n_max points. Classification keeps the rarer class whole (up to half), then
    fills at random; regression picks at random. Fixed seed, sorted indices."""
    n_max = n_max or ds.max_points or MAX_POINTS_PER_DATASET
    n = len(ds.y)
    if n <= n_max:
        return np.arange(n)
    rng = np.random.default_rng(seed)
    if ds.task == "classification":
        labels, counts = np.unique(ds.y, return_counts=True)
        rare = np.flatnonzero(ds.y == labels[np.argmin(counts)])
        rest = np.setdiff1d(np.arange(n), rare)
        keep_rare = rare if len(rare) <= n_max // 2 else rng.choice(rare, n_max // 2, replace=False)
        keep = np.concatenate([keep_rare, rng.choice(rest, n_max - len(keep_rare), replace=False)])
    else:
        keep = rng.choice(n, n_max, replace=False)
    return np.sort(keep)


# --------------------------------------------------------------------------- kernels
def scale_to_angles(X: np.ndarray) -> np.ndarray:
    """Min-max each column to [0, pi]; label-free, fitted on all points of the dataset."""
    lo, hi = X.min(axis=0), X.max(axis=0)
    span = np.where(hi > lo, hi - lo, 1.0)
    return (X - lo) / span * np.pi


def feature_map(num_features: int, reps: int = FEATURE_MAP_REPS):
    from qiskit.circuit.library import zz_feature_map
    return zz_feature_map(num_features, reps=reps, entanglement="linear")


def overlap_circuit(num_features: int, reps: int = FEATURE_MAP_REPS):
    from qiskit.circuit.library import unitary_overlap
    fm = feature_map(num_features, reps)
    circ = unitary_overlap(fm, fm)
    circ.measure_all()
    return circ


def statevector_kernel(A: np.ndarray, reps: int = FEATURE_MAP_REPS) -> np.ndarray:
    """Exact kernel, computed classically from statevectors."""
    from qiskit.quantum_info import Statevector
    fm = feature_map(A.shape[1], reps)
    S = np.array([Statevector(fm.assign_parameters(row)).data for row in A])
    return np.abs(S.conj() @ S.T) ** 2


def upper_pairs(n: int) -> list[tuple[int, int]]:
    return [(i, j) for i in range(n) for j in range(i + 1, n)]


def pair_parameters(A: np.ndarray) -> np.ndarray:
    pairs = upper_pairs(len(A))
    if not pairs:
        return np.zeros((0, 2 * A.shape[1]))
    i, j = np.array(pairs).T
    return np.hstack([A[i], A[j]])


def kernel_from_counts(n: int, zero_counts: np.ndarray, shots: int) -> np.ndarray:
    K = np.eye(n)
    for (i, j), z in zip(upper_pairs(n), zero_counts):
        K[i, j] = K[j, i] = z / shots
    return K


def nearest_psd(K: np.ndarray) -> np.ndarray:
    """Shot noise and device noise make a sampled kernel slightly non positive semidefinite,
    which breaks kernel ridge. Clip negative eigenvalues (label-free, applied to the whole K)."""
    K = (K + K.T) / 2
    w, V = np.linalg.eigh(K)
    return (V * np.clip(w, 0, None)) @ V.T


def zero_counts_from_pub(pub_result, n_params: int) -> np.ndarray:
    data = pub_result.data
    reg = data.meas if hasattr(data, "meas") else next(iter(data.values()))
    return np.array([reg[k].get_int_counts().get(0, 0) for k in range(n_params)], float)


# --------------------------------------------------------------------------- QPU budget
def estimate_qpu_seconds(n_circuits: int, shots: int) -> float:
    return JOB_OVERHEAD_SECONDS + n_circuits * (SECONDS_PER_CIRCUIT + shots * SECONDS_PER_SHOT)


def shots_for_budget(n_circuits: int, budget_seconds: float) -> int:
    """Most shots per circuit (capped at SHOTS_MAX) whose estimate stays inside the budget."""
    if n_circuits <= 0:
        return SHOTS_MIN
    spare = budget_seconds - JOB_OVERHEAD_SECONDS - n_circuits * SECONDS_PER_CIRCUIT
    shots = int(spare / (n_circuits * SECONDS_PER_SHOT)) if spare > 0 else 0
    return min(shots, SHOTS_MAX)


def remaining_seconds(usage: dict[str, Any]) -> float | None:
    if usage.get("usage_remaining_seconds") is not None:
        return float(usage["usage_remaining_seconds"])
    if usage.get("usage_remaining_ru") is not None:   # Open Plan: 1 RU = 1 QPU minute
        return float(usage["usage_remaining_ru"]) * 60.0
    return None


def ibm_service():
    """Runtime service from the environment. The token is never printed or written."""
    token = os.environ.get("IBM_QUANTUM_TOKEN", "").strip()
    if not token:
        raise SystemExit("IBM_QUANTUM_TOKEN is not set: add it in Settings > Secrets and variables > "
                         "Actions. Nothing was sent to IBM.")
    instance = os.environ.get("IBM_QUANTUM_INSTANCE", "").strip() or None
    from qiskit_ibm_runtime import QiskitRuntimeService
    return QiskitRuntimeService(channel="ibm_quantum_platform", token=token, instance=instance)


# --------------------------------------------------------------------------- evaluation
def evaluate_classification(K: np.ndarray, A: np.ndarray, y: np.ndarray,
                            groups: np.ndarray | None, rbf_gamma: float | str = "scale") -> dict[str, Any]:
    from sklearn.metrics import balanced_accuracy_score
    from sklearn.model_selection import GroupKFold, StratifiedKFold
    from sklearn.svm import SVC

    if groups is not None and len(np.unique(groups)) >= 5:
        splits = list(GroupKFold(n_splits=5).split(A, y, groups))
        cv = "GroupKFold(5)"
    else:
        splits = list(StratifiedKFold(n_splits=min(5, int(np.bincount(y).min())), shuffle=True,
                                      random_state=SEED).split(A, y))
        cv = "StratifiedKFold"
    keep_all = np.ones_like(y)
    pred_q, pred_c = keep_all.copy(), keep_all.copy()
    for train, test in splits:
        if len(np.unique(y[train])) < 2:
            continue
        q = SVC(kernel="precomputed", class_weight="balanced").fit(K[np.ix_(train, train)], y[train])
        pred_q[test] = q.predict(K[np.ix_(test, train)])
        c = SVC(kernel="rbf", gamma=rbf_gamma, class_weight="balanced").fit(A[train], y[train])
        pred_c[test] = c.predict(A[test])

    def summary(pred):
        kept = pred == 1
        return {"kept": int(kept.sum()),
                "true_kept": int(np.sum(kept & (y == 1))), "true_dropped": int(np.sum(~kept & (y == 1))),
                "false_kept": int(np.sum(kept & (y == 0))), "false_dropped": int(np.sum(~kept & (y == 0))),
                "balanced_accuracy": round(float(balanced_accuracy_score(y, pred)), 4)}

    return {"cv": cv, "baseline_keep_all": summary(keep_all),
            "classical_rbf": summary(pred_c), "quantum_kernel": summary(pred_q),
            "_predictions": {"quantum": pred_q.tolist(), "classical": pred_c.tolist()}}


def evaluate_regression(K: np.ndarray, A: np.ndarray, y: np.ndarray,
                        rbf_gamma: float | str = "scale") -> dict[str, Any]:
    from scipy.stats import spearmanr
    from sklearn.kernel_ridge import KernelRidge
    from sklearn.model_selection import LeaveOneOut

    y = y.astype(float)
    n = len(y)
    pred_q, pred_c, pred_m = np.zeros(n), np.zeros(n), np.zeros(n)
    gamma = (1.0 / (A.shape[1] * A.var()) if A.var() > 0 else 1.0) if rbf_gamma == "scale" else rbf_gamma
    for train, test in LeaveOneOut().split(A):
        mu = y[train].mean()
        q = KernelRidge(kernel="precomputed", alpha=0.1).fit(K[np.ix_(train, train)], y[train] - mu)
        pred_q[test] = q.predict(K[np.ix_(test, train)]) + mu
        c = KernelRidge(kernel="rbf", gamma=gamma, alpha=0.1).fit(A[train], y[train] - mu)
        pred_c[test] = c.predict(A[test]) + mu
        pred_m[test] = mu

    def summary(pred):
        rho = spearmanr(y, pred).statistic if np.std(pred) > 0 else float("nan")
        return {"rmse_log10": round(float(np.sqrt(np.mean((pred - y) ** 2))), 4),
                "spearman": None if not np.isfinite(rho) else round(float(rho), 4)}

    return {"cv": "LeaveOneOut (points are few and spatially correlated: read as indicative)",
            "baseline_mean": summary(pred_m), "classical_rbf": summary(pred_c),
            "quantum_kernel": summary(pred_q),
            "_predictions": {"quantum": [round(float(v), 4) for v in pred_q],
                             "classical": [round(float(v), 4) for v in pred_c]}}


# --------------------------------------------------------------------------- tuning
BANDWIDTHS = (0.05, 0.1, 0.15, 0.2, 0.3, 0.5, 0.75, 1.0)
RBF_GAMMA_FACTORS = (0.03, 0.1, 0.3, 1.0, 3.0, 10.0)


def _evaluate(ds: Dataset, K, A, y, groups, rbf_gamma="scale"):
    return (evaluate_classification(K, A, y.astype(int), groups, rbf_gamma) if ds.task == "classification"
            else evaluate_regression(K, A, y, rbf_gamma))


def _score(ds: Dataset, block: dict[str, Any]) -> float:
    """Higher is better: balanced accuracy, or minus the RMSE."""
    return block["balanced_accuracy"] if ds.task == "classification" else -block["rmse_log10"]


def tune(ds: Dataset, idx: np.ndarray) -> dict[str, Any]:
    """Free, on the exact (statevector) kernel: pick the feature-map bandwidth (angles scaled to
    [0, pi * b]) and, for a fair comparison, the RBF gamma, each by the same cross-validation.
    Both choices are optimistic in the same way; the QPU run then reuses them unchanged."""
    A0 = scale_to_angles(ds.X[idx])
    y = ds.y[idx]
    groups = None if ds.groups is None else ds.groups[idx]
    q_scores = {}
    for b in BANDWIDTHS:
        A = A0 * b
        q_scores[b] = _score(ds, _evaluate(ds, statevector_kernel(A), A, y, groups)["quantum_kernel"])
    best_b = max(q_scores, key=lambda b: (q_scores[b], -b))
    base_gamma = 1.0 / (A0.shape[1] * A0.var()) if A0.var() > 0 else 1.0
    K_dummy = np.eye(len(idx))
    c_scores = {}
    for f in RBF_GAMMA_FACTORS:
        c_scores[f] = _score(ds, _evaluate(ds, K_dummy, A0, y, groups, base_gamma * f)["classical_rbf"])
    best_f = max(c_scores, key=lambda f: (c_scores[f], -f))
    return {"bandwidth": best_b, "rbf_gamma": base_gamma * best_f,
            "bandwidth_scores": {str(k): round(v, 4) for k, v in q_scores.items()},
            "rbf_gamma_factor": best_f,
            "rbf_scores": {str(k): round(v, 4) for k, v in c_scores.items()}}


# --------------------------------------------------------------------------- run
def run(datasets: list[Dataset], backend: str = "statevector", shots: int | None = None,
        qpu_seconds_budget: float | None = None, qpu_name: str | None = None, dry_run: bool = False,
        log: Callable[[str], None] = print, service_factory: Callable[[], Any] = ibm_service,
        tune_first: bool = True, retrieve_job: str | None = None) -> dict[str, Any]:
    if backend not in ("statevector", "fake", "qpu"):
        raise ValueError(f"unknown backend {backend!r}")

    prepared = []
    for ds in datasets:
        idx = subsample(ds)
        tuned = tune(ds, idx) if tune_first else {"bandwidth": 1.0, "rbf_gamma": "scale"}
        A0 = scale_to_angles(ds.X[idx])
        A = A0 * tuned["bandwidth"]
        prepared.append({"ds": ds, "idx": idx, "A": A, "A0": A0, "tuned": tuned, "params": pair_parameters(A)})
    n_circuits = sum(len(p["params"]) for p in prepared)
    info: dict[str, Any] = {"backend": backend, "kernel_circuits": n_circuits,
                            "datasets": {p["ds"].name: {"points": int(len(p["idx"])), "qubits": p["ds"].dims,
                                                        "circuits": int(len(p["params"]))} for p in prepared}}
    started = time.time()
    kernels: list[np.ndarray]

    if backend == "statevector":
        kernels = [statevector_kernel(p["A"]) for p in prepared]
    elif backend == "fake":
        shots = int(min(max(shots or 1024, SHOTS_MIN), SHOTS_MAX))
        from qiskit_aer import AerSimulator
        from qiskit_ibm_runtime import SamplerV2
        from qiskit_ibm_runtime.fake_provider import FakeFez
        device = AerSimulator.from_backend(FakeFez(), seed_simulator=SEED)
        info.update(device="FakeFez noise model on Aer", shots=shots)
        kernels = _sample(prepared, SamplerV2(mode=device), device, shots, None, info, log)
    elif retrieve_job:
        kernels = retrieve_qpu(prepared, retrieve_job, info, service_factory)
    else:
        kernels = _run_qpu(prepared, n_circuits, shots, qpu_seconds_budget, qpu_name, dry_run, info,
                           log, service_factory)
        if kernels is None:
            return {"product": "olea_quantum_kernel", "dry_run": True, "run": info}

    info["wall_seconds"] = round(time.time() - started, 1)
    log(json.dumps(info, default=str))
    results, points, kernel_store = {}, [], {}
    for p, K in zip(prepared, kernels):
        ds, idx, A = p["ds"], p["idx"], p["A"]
        y = ds.y[idx]
        groups = None if ds.groups is None else ds.groups[idx]
        ev = _evaluate(ds, K, p["A0"], y, groups, p["tuned"]["rbf_gamma"])
        preds = ev.pop("_predictions")
        kernel_store[ds.name] = {"kernel": K, "angles": A, "y": y, "raw": ds.X[idx]}
        if "latitude" in ds.feature_names and "longitude" in ds.feature_names:
            ilat, ilon = ds.feature_names.index("latitude"), ds.feature_names.index("longitude")
            for k, row in enumerate(ds.X[idx]):
                points.append({"dataset": ds.name, "task": ds.task, "lat": float(row[ilat]), "lon": float(row[ilon]),
                               "features": {n: round(float(v), 5) for n, v in zip(ds.feature_names, row)},
                               "observed": float(y[k]), "quantum": preds["quantum"][k],
                               "classical": preds["classical"][k]})
        # the RBF model sees the unscaled angles with its own tuned gamma; the quantum model sees K
        off = K[~np.eye(len(K), dtype=bool)]
        results[ds.name] = {"task": ds.task, "source": ds.source, "features": ds.feature_names,
                            "points": int(len(idx)), "tuning": p["tuned"], "kernel_offdiag_mean": round(float(off.mean()), 4),
                            "kernel_offdiag_std": round(float(off.std()), 4), **ev}
    return {"product": "olea_quantum_kernel", "generated_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "feature_map": f"ZZFeatureMap(reps={FEATURE_MAP_REPS}, linear), one qubit per feature",
            "run": info, "results": results, "points": points, "_kernels": kernel_store,
            "note": "Experiment: the map keeps its classical path. Compare quantum_kernel with classical_rbf."}


def _sample(prepared, sampler, device, shots, budget, info, log, submit_hook=None):
    from qiskit.transpiler.preset_passmanagers import generate_preset_pass_manager
    pm = generate_preset_pass_manager(optimization_level=3, backend=device, seed_transpiler=SEED)
    circuits: dict[int, Any] = {}
    pubs = []
    for p in prepared:
        d = p["ds"].dims
        if d not in circuits:
            circuits[d] = pm.run(overlap_circuit(d))
        pubs.append((circuits[d], p["params"]))
    info["two_qubit_depth"] = {d: c.depth(lambda g: g.operation.num_qubits == 2) for d, c in circuits.items()}
    job = sampler.run(pubs, shots=shots)
    if submit_hook:
        submit_hook(job)
    result = job.result()
    return [nearest_psd(kernel_from_counts(len(p["A"]), zero_counts_from_pub(result[k], len(p["params"])), shots))
            for k, p in enumerate(prepared)]


def retrieve_qpu(prepared, job_id: str, info, service_factory=None) -> list[np.ndarray]:
    """Rebuild the kernels from a finished QPU job (same datasets, same order, same seed), so a
    run whose workflow timed out while queued is not paid twice."""
    service = (service_factory or ibm_service)()
    job = service.job(job_id)
    result = job.result()
    shots = int(result[0].data.meas.num_shots) if hasattr(result[0].data, "meas") else None
    info.update(job_id=job_id, shots=shots, retrieved=True)
    try:
        info["job_quantum_seconds"] = job.usage()
    except Exception as exc:  # noqa: BLE001
        info["job_quantum_seconds"] = f"unavailable: {type(exc).__name__}"
    return [nearest_psd(kernel_from_counts(len(p["A"]), zero_counts_from_pub(result[k], len(p["params"])), shots))
            for k, p in enumerate(prepared)]


def _run_qpu(prepared, n_circuits, shots, budget, qpu_name, dry_run, info, log, service_factory):
    budget = min(float(budget or QPU_SECONDS_BUDGET_MAX), QPU_SECONDS_BUDGET_MAX)
    service = None
    # A dry run with a key also checks the connection: it only reads the instance's usage and
    # the list of QPUs, which spends no QPU time. Without a key it plans offline.
    connect = (not dry_run) or bool(os.environ.get("IBM_QUANTUM_TOKEN", "").strip())
    if connect:
        service = service_factory()
        remaining = remaining_seconds(service.usage())
        info["instance_remaining_seconds_before"] = remaining
        if remaining is not None:
            budget = min(budget, remaining - QPU_SAFETY_MARGIN_SECONDS)
    info["qpu_seconds_budget"] = round(budget, 1)
    if shots is None:
        shots = shots_for_budget(n_circuits, budget)
    shots = int(min(shots, SHOTS_MAX))
    estimate = estimate_qpu_seconds(n_circuits, shots)
    info.update(shots=shots, estimated_qpu_seconds=round(estimate, 1))
    if shots < SHOTS_MIN:
        raise SystemExit(f"The budget ({budget:.0f} s) allows only {shots} shots per circuit for "
                         f"{n_circuits} circuits (minimum {SHOTS_MIN}). Nothing sent.")
    if estimate > budget:
        raise SystemExit(f"Estimated {estimate:.0f} QPU s exceeds the budget of {budget:.0f} s. Nothing sent.")
    if dry_run:
        if service is not None:
            device = service.backend(qpu_name) if qpu_name else service.least_busy(
                operational=True, simulator=False, min_num_qubits=max(p["ds"].dims for p in prepared))
            info["device"] = device.name
            info["connection"] = "ok"
            rem = info.get("instance_remaining_seconds_before")
            log(f"::notice title=IBM Quantum::Conexion OK. QPU {device.name}. Quedan "
                f"{'?' if rem is None else round(rem)} s en la ventana de 28 dias. Plan: "
                f"{n_circuits} circuitos x {shots} disparos, unos {round(estimate)} s.")
        log("Dry run, nothing sent: " + json.dumps(info, default=str))
        return None

    device = service.backend(qpu_name) if qpu_name else service.least_busy(
        operational=True, simulator=False, min_num_qubits=max(p["ds"].dims for p in prepared))
    info["device"] = device.name
    from qiskit_ibm_runtime import SamplerV2
    holder: dict[str, Any] = {}
    out: dict[str, Any] = {}

    sampler = SamplerV2(mode=device)
    # IBM stops the job on its side if it runs longer than this on the QPU: a hard cap on top of
    # our estimate and the cancel-while-queued check below.
    sampler.options.max_execution_time = int(budget)
    info["max_execution_time"] = int(budget)

    def work():
        try:
            out["kernels"] = _sample(prepared, sampler, device, shots, budget, info, log,
                                     submit_hook=lambda job: holder.setdefault("job", job))
        except BaseException as exc:  # noqa: BLE001  re-raised in the main thread
            out["error"] = exc

    worker = threading.Thread(target=work, daemon=True)
    worker.start()
    while "job" not in holder and worker.is_alive():
        time.sleep(1)
    job = holder.get("job")
    if job is not None:
        info["job_id"] = job.job_id()
        log(f"::notice title=IBM Quantum job::{job.job_id()} en {device.name}: {n_circuits} circuitos x {shots} disparos")
        for _ in range(60):
            if not worker.is_alive():
                break
            try:
                est = (job.usage_estimation or {}).get("quantum_seconds")
            except Exception:  # noqa: BLE001
                est = None
            if est is not None:
                info["ibm_estimated_quantum_seconds"] = est
                if est > budget:
                    job.cancel()
                    worker.join(timeout=30)
                    raise SystemExit(f"IBM estimates {est:.0f} QPU s, over the {budget:.0f} s budget: job "
                                     f"{job.job_id()} cancelled before running.")
                break
            time.sleep(5)
    worker.join()
    if "error" in out:
        raise out["error"]
    for key, call in (("job_quantum_seconds", lambda: job.usage()),
                      ("instance_remaining_seconds_after", lambda: remaining_seconds(service.usage()))):
        try:
            info[key] = call()
        except Exception as exc:  # noqa: BLE001  usage can lag behind the job
            info[key] = f"unavailable: {type(exc).__name__}"
    return out["kernels"]


DATASETS: dict[str, Callable[[], Dataset]] = {
    "telemanom": load_telemanom,
    "field4d": lambda: load_field(4),
    "field5d": lambda: load_field(5),
    "seaice": load_seaice,
    "krill": load_krill,
    "fauna": load_fauna,
}
