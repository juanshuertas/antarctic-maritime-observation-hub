"""LSTM telemetry anomaly detection with nonparametric dynamic thresholds (telemanom).

Reimplementation of Hundman et al. (2018), "Detecting Spacecraft Anomalies Using LSTMs and
Nonparametric Dynamic Thresholding", KDD '18, doi:10.1145/3219819.3219845, arXiv:1802.04431,
following the published paper and the configuration of the authors' reference code
(https://github.com/khundman/telemanom, BSD-3-Clause, NASA JPL / Caltech):

  1. One model per channel: a 2-layer LSTM (80 units, dropout 0.3) reads the previous ``l_s``
     steps of every input column (telemetry value + encoded commands, or exogenous drivers) and
     predicts the next value of the channel (l_p = 1, as in the paper).
  2. Prediction errors e(t) = |y(t) - y_hat(t)| are smoothed with an EWMA whose span is
     ``smoothing_perc * batch_size * window_size``.
  3. For each window of ``window_size`` batches the threshold eps = mu(e_s) + z*sigma(e_s) is the z
     that maximises (dmu/mu + dsigma/sigma) / (|E_seq|^2 + |e_a|), and the same is done on the
     inverted errors so that unusually small errors are not missed.
  4. Pruning: the maxima of the anomalous sequences, plus the largest normal smoothed error, are
     sorted and every sequence below the last step whose decrease exceeds ``p`` is reclassified as
     nominal (p = 0.13 in the paper).

The thresholding and scoring are plain numpy so they can be tested without torch; only
``train_lstm`` / ``predict_lstm`` need torch (CPU is enough). Nothing here fabricates a value:
callers pass real series and get back indices of anomalous sequences.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any, Iterable, Sequence

import numpy as np

REFERENCE = {
    "paper": "Hundman, Constantinou, Laporte, Colwell, Soderstrom (2018). Detecting Spacecraft Anomalies Using LSTMs "
             "and Nonparametric Dynamic Thresholding. KDD '18. doi:10.1145/3219819.3219845",
    "arxiv": "https://arxiv.org/abs/1802.04431",
    "code": "https://github.com/khundman/telemanom",
}


@dataclass(frozen=True)
class TelemanomConfig:
    """Defaults are the paper / reference-code values for 1-minute spacecraft telemetry."""

    l_s: int = 250                 # input sequence length
    layers: tuple[int, int] = (80, 80)
    dropout: float = 0.3
    epochs: int = 35
    patience: int = 10
    min_delta: float = 0.0003
    validation_split: float = 0.2  # last share of the training windows, as in Keras
    lstm_batch_size: int = 64
    learning_rate: float = 1e-3    # Keras Adam default
    batch_size: int = 70           # values evaluated per batch
    window_size: int = 30          # trailing batches used to set each threshold (h = 2100)
    smoothing_perc: float = 0.05
    error_buffer: int = 100        # values around an anomalous error pulled into its sequence
    p: float = 0.13                # minimum percent decrease used for pruning
    z_values: tuple[float, ...] = field(default_factory=lambda: tuple(np.arange(2.5, 12.0, 0.5)))
    seed: int = 20180519

    def as_dict(self) -> dict[str, Any]:
        d = asdict(self)
        d["z_values"] = [float(z) for z in self.z_values]
        d["layers"] = list(self.layers)
        return d


# ----------------------------------------------------------------------------- smoothing

def ewma(values: np.ndarray, span: int) -> np.ndarray:
    """Exponentially weighted mean with ``adjust=True`` (identical to ``pandas.Series.ewm(span).mean()``)."""
    x = np.asarray(values, dtype=float)
    alpha = 2.0 / (span + 1.0)
    out = np.empty_like(x)
    num = den = 0.0
    for i, v in enumerate(x):
        num = v + (1.0 - alpha) * num
        den = 1.0 + (1.0 - alpha) * den
        out[i] = num / den
    return out


def smooth_errors(y_true: np.ndarray, y_hat: np.ndarray, cfg: TelemanomConfig) -> np.ndarray:
    span = max(1, int(cfg.batch_size * cfg.window_size * cfg.smoothing_perc))
    return ewma(np.abs(np.asarray(y_true, float) - np.asarray(y_hat, float)), span)


# ----------------------------------------------------------------------------- sequences

def group_sequences(indices: Iterable[int]) -> list[tuple[int, int]]:
    """Consecutive integer runs as inclusive (start, end) pairs."""
    idx = np.unique(np.asarray(list(indices), dtype=int))
    if idx.size == 0:
        return []
    breaks = np.flatnonzero(np.diff(idx) != 1) + 1
    return [(int(run[0]), int(run[-1])) for run in np.split(idx, breaks)]


def _buffered(i_anom: np.ndarray, buffer: int, n: int) -> np.ndarray:
    if i_anom.size == 0 or buffer <= 0:
        return i_anom
    offsets = np.arange(-buffer + 1, buffer)
    return np.unique(np.clip((i_anom[:, None] + offsets[None, :]).ravel(), 0, n - 1))


# ----------------------------------------------------------------------------- thresholds

def find_epsilon(e_s: np.ndarray, cfg: TelemanomConfig) -> tuple[float, float]:
    """Return (epsilon, z) maximising the paper's score; z = max(z_values) when nothing qualifies."""
    mean, sd = float(np.mean(e_s)), float(np.std(e_s))
    best_score, best_z = -np.inf, float(max(cfg.z_values))
    if sd == 0 or mean == 0:
        return mean + best_z * sd, best_z
    for z in cfg.z_values:
        eps = mean + z * sd
        below = e_s[e_s < eps]
        i_anom = np.flatnonzero(e_s >= eps)
        if i_anom.size == 0 or below.size == 0:
            continue
        i_anom = _buffered(i_anom, cfg.error_buffer, len(e_s))
        n_seq = len(group_sequences(i_anom))
        mean_dec = (mean - float(np.mean(below))) / mean
        sd_dec = (sd - float(np.std(below))) / sd
        score = (mean_dec + sd_dec) / (n_seq ** 2 + i_anom.size)
        # Reference-code guards against overly greedy thresholds.
        if score >= best_score and n_seq <= 5 and i_anom.size < len(e_s) * 0.5:
            best_score, best_z = score, float(z)
    return mean + best_z * sd, best_z


def prune(e_s: np.ndarray, sequences: list[tuple[int, int]], i_anom: np.ndarray, p: float) -> list[tuple[int, int]]:
    """Section 3.3: drop sequences whose maxima are not separated by at least ``p`` from the next."""
    if not sequences:
        return []
    seq_max = np.array([float(np.max(e_s[a:b + 1])) for a, b in sequences])
    mask = np.ones(len(e_s), bool)
    mask[i_anom] = False
    normal_max = float(np.max(e_s[mask])) if mask.any() else 0.0
    order = np.argsort(seq_max)[::-1]
    e_max = np.concatenate([seq_max[order], [normal_max]])
    keep_upto = 0  # number of top sequences that stay anomalous
    for i in range(len(e_max) - 1):
        if e_max[i] <= 0:
            break
        if (e_max[i] - e_max[i + 1]) / e_max[i] >= p:
            keep_upto = i + 1
    kept = set(order[:keep_upto].tolist())
    return [s for k, s in enumerate(sequences) if k in kept]


def _window_anomalies(e_s: np.ndarray, values: np.ndarray, cfg: TelemanomConfig, inverse: bool) -> tuple[list[tuple[int, int]], list[float]]:
    """Pruned anomalous sequences of one window and their severity s = (max - eps) / (mu + sigma)."""
    mean = float(np.mean(e_s))
    series = mean + (mean - e_s) if inverse else e_s
    eps, _ = find_epsilon(series, cfg)
    sd_values = float(np.std(values)) if values.size else 0.0
    inter_range = float(np.percentile(values, 95) - np.percentile(values, 5)) if values.size else 0.0
    # Reference-code guard: errors too small relative to the signal are not evaluated.
    if not (float(np.std(series)) > 0.05 * sd_values or float(np.max(series)) > 0.05 * inter_range) \
            or not float(np.max(series)) > 0.05:
        return [], []
    i_anom = np.flatnonzero((series >= eps) & (series > 0.05 * inter_range))
    if i_anom.size == 0:
        return [], []
    i_anom = _buffered(i_anom, cfg.error_buffer, len(series))
    seqs = prune(series, group_sequences(i_anom), i_anom, cfg.p)
    denom = max(float(np.mean(series)) + float(np.std(series)), 1e-12)
    return seqs, [(float(np.max(series[a:b + 1])) - eps) / denom for a, b in seqs]


def detect(y_true: np.ndarray, y_hat: np.ndarray, cfg: TelemanomConfig) -> dict[str, Any]:
    """Anomalous sequences (indices into ``y_true``) with the paper's severity score.

    Errors are evaluated window by window as in a downlink stream: each window covers the trailing
    ``window_size`` batches and only anomalies in its newest batch are added (the first window keeps
    all of its own). Overlapping or touching sequences are merged.
    """
    y_true = np.asarray(y_true, float)
    e_s = smooth_errors(y_true, y_hat, cfg)
    n = len(e_s)
    w = cfg.batch_size * cfg.window_size
    n_windows = max(0, (n - w) // cfg.batch_size)
    # Reference code: the first errors are unreliable while the EWMA warms up and are ignored.
    num_to_ignore = 0 if n < 1800 else (cfg.l_s if n < 2500 else 2 * cfg.l_s)
    severity: dict[int, float] = {}
    for i in range(n_windows + 1):
        lo = i * cfg.batch_size
        hi = n if i == n_windows else w + i * cfg.batch_size
        if hi - lo < 2:
            continue
        win = e_s[lo:hi]
        vals = y_true[lo:hi]
        newest_from = num_to_ignore if i == 0 else (hi - lo) - cfg.batch_size
        for inverse in (False, True):
            seqs, scores = _window_anomalies(win, vals, cfg, inverse)
            for (a, b), s in zip(seqs, scores):
                if b < newest_from:
                    continue
                for k in range(lo + max(a, newest_from), lo + b + 1):
                    severity[k] = max(severity.get(k, 0.0), s)
    merged = group_sequences(severity)
    scores = [round(max(severity[k] for k in range(a, b + 1)), 4) for a, b in merged]
    eps_global, z_global = find_epsilon(e_s, cfg)
    return {"sequences": merged, "scores": scores, "smoothed_errors": e_s,
            "global_epsilon": eps_global, "global_z": z_global}


# ----------------------------------------------------------------------------- evaluation

def score_against_labels(predicted: Sequence[tuple[int, int]], labeled: Sequence[Sequence[int]]) -> dict[str, int]:
    """Paper Section 4.1 rules: a labeled sequence is a TP if any predicted sequence overlaps it
    (counted once), otherwise a FN; a predicted sequence overlapping no label is a FP."""
    tp = fn = 0
    used = np.zeros(len(predicted), bool)
    for la, lb in labeled:
        hit = [k for k, (a, b) in enumerate(predicted) if a <= lb and b >= la]
        if hit:
            tp += 1
            used[hit] = True
        else:
            fn += 1
    fp = int((~used).sum())
    return {"true_positives": tp, "false_positives": fp, "false_negatives": fn}


def precision_recall(tp: int, fp: int, fn: int, beta: float = 0.5) -> dict[str, float | None]:
    precision = tp / (tp + fp) if tp + fp else None
    recall = tp / (tp + fn) if tp + fn else None
    if not precision or not recall:
        f = None
    else:
        f = (1 + beta ** 2) * precision * recall / (beta ** 2 * precision + recall)
    return {"precision": precision, "recall": recall, f"f{beta:g}": f}


# ----------------------------------------------------------------------------- LSTM (torch)

def make_windows(data: np.ndarray, l_s: int, target_col: int = 0) -> tuple[np.ndarray, np.ndarray]:
    """X[i] = data[i : i + l_s, :], y[i] = data[i + l_s, target_col] (one step ahead)."""
    data = np.asarray(data, dtype=np.float32)
    if data.ndim == 1:
        data = data[:, None]
    n = len(data) - l_s
    if n <= 0:
        return np.empty((0, l_s, data.shape[1]), np.float32), np.empty(0, np.float32)
    from numpy.lib.stride_tricks import sliding_window_view

    X = sliding_window_view(data, (l_s, data.shape[1]))[:n, 0]
    return np.ascontiguousarray(X), data[l_s:, target_col].copy()


def _build_model(n_inputs: int, cfg: TelemanomConfig):
    import torch
    from torch import nn

    class LSTMForecaster(nn.Module):
        def __init__(self) -> None:
            super().__init__()
            self.lstm1 = nn.LSTM(n_inputs, cfg.layers[0], batch_first=True)
            self.drop1 = nn.Dropout(cfg.dropout)
            self.lstm2 = nn.LSTM(cfg.layers[0], cfg.layers[1], batch_first=True)
            self.drop2 = nn.Dropout(cfg.dropout)
            self.out = nn.Linear(cfg.layers[1], 1)

        def forward(self, x: "torch.Tensor") -> "torch.Tensor":
            h, _ = self.lstm1(x)
            h, _ = self.lstm2(self.drop1(h))
            return self.out(self.drop2(h[:, -1, :])).squeeze(-1)

    return LSTMForecaster()


def train_lstm(train: np.ndarray, cfg: TelemanomConfig, target_col: int = 0) -> tuple[Any, dict[str, Any]]:
    """Fit the channel model on ``train`` (time x columns). Returns (model, training log)."""
    import torch

    torch.manual_seed(cfg.seed)
    np.random.seed(cfg.seed)
    X, y = make_windows(train, cfg.l_s, target_col)
    if len(X) < 10:
        raise ValueError(f"too few training windows ({len(X)}) for l_s={cfg.l_s}")
    n_val = max(1, int(round(len(X) * cfg.validation_split)))
    Xt, yt = torch.from_numpy(X[:-n_val]), torch.from_numpy(y[:-n_val])
    Xv, yv = torch.from_numpy(X[-n_val:]), torch.from_numpy(y[-n_val:])
    model = _build_model(X.shape[2], cfg)
    opt = torch.optim.Adam(model.parameters(), lr=cfg.learning_rate)
    loss_fn = torch.nn.MSELoss()
    gen = torch.Generator().manual_seed(cfg.seed)
    best_val, best_state, wait, history = np.inf, None, 0, []
    for epoch in range(cfg.epochs):
        model.train()
        perm = torch.randperm(len(Xt), generator=gen)
        total = 0.0
        for k in range(0, len(Xt), cfg.lstm_batch_size):
            b = perm[k:k + cfg.lstm_batch_size]
            opt.zero_grad()
            loss = loss_fn(model(Xt[b]), yt[b])
            loss.backward()
            opt.step()
            total += float(loss.detach()) * len(b)
        model.eval()
        with torch.no_grad():
            val = float(loss_fn(_predict_batches(model, Xv), yv))
        history.append({"epoch": epoch + 1, "train_mse": total / len(Xt), "val_mse": val})
        if val < best_val - cfg.min_delta:
            best_val, wait = val, 0
            best_state = {k: v.detach().clone() for k, v in model.state_dict().items()}
        else:
            wait += 1
            if wait >= cfg.patience:
                break
    if best_state is not None:
        model.load_state_dict(best_state)
    model.eval()
    return model, {"epochs_run": len(history), "best_val_mse": best_val, "n_train_windows": len(Xt),
                   "n_val_windows": len(Xv), "history": history}


def _predict_batches(model, X, batch: int = 4096):
    import torch

    with torch.no_grad():
        return torch.cat([model(X[k:k + batch]) for k in range(0, len(X), batch)]) if len(X) else torch.empty(0)


def predict_lstm(model, data: np.ndarray, cfg: TelemanomConfig, target_col: int = 0) -> tuple[np.ndarray, np.ndarray]:
    """One-step-ahead predictions for ``data[l_s:]``; returns (y_true, y_hat)."""
    import torch

    X, y = make_windows(data, cfg.l_s, target_col)
    y_hat = _predict_batches(model, torch.from_numpy(X)).numpy() if len(X) else np.empty(0, np.float32)
    return y.astype(float), y_hat.astype(float)
