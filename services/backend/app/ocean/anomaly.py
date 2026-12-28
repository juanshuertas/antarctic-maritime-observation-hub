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
    # Options that reproduce details of the authors' reference code. The defaults keep OLEA's
    # behaviour until the ablation in scripts/benchmark_telemanom.py shows which ones to adopt.
    n_predictions: int = 1         # reference config.yaml: 10 outputs, only the first is scored
    shuffle_before_split: bool = False  # reference channel.py shuffles windows before Keras' split
    keras_init: bool = False       # Keras initialisers: glorot / orthogonal, forget-gate bias 1
    restore_best: bool = True      # Keras EarlyStopping without restore_best_weights keeps the last
    threshold_mode: str = "window"  # "window" (OLEA) or "reference" (errors.py, batch by batch)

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
    if cfg.threshold_mode == "reference":
        return detect_reference(y_true, y_hat, cfg)
    if cfg.threshold_mode != "window":
        raise ValueError(f"unknown threshold_mode {cfg.threshold_mode!r}")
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


# ----------------------------------------------------------------------------- reference thresholds

def _ref_buffer(i_anom: np.ndarray, buffer: int, n: int) -> np.ndarray:
    """``i ± 1 .. ±buffer`` around every index, clipped, sorted and unique (errors.py)."""
    if i_anom.size == 0:
        return i_anom.astype(int)
    offsets = np.concatenate([[0], np.arange(1, buffer + 1), -np.arange(1, buffer + 1)])
    out = (i_anom[:, None] + offsets[None, :]).ravel()
    return np.unique(out[(out >= 0) & (out < n)]).astype(int)


def _ref_groups(idx: np.ndarray) -> list[tuple[int, int]]:
    """Consecutive runs, dropping single-point runs as ``errors.py`` does."""
    return [(a, b) for a, b in group_sequences(idx) if a != b]


def _ref_epsilon(series: np.ndarray, mean: float, sd: float, cfg: TelemanomConfig, sd_lim: float) -> float:
    """``ErrorWindow.find_epsilon``: same score and guards; default mean + 12 sd."""
    best_score, eps_best = -10000000.0, mean + sd_lim * sd
    if sd == 0 or mean == 0:
        return eps_best
    for z in np.arange(2.5, sd_lim, 0.5):
        eps = mean + sd * z
        below = series[series < eps]
        i_anom = _ref_buffer(np.flatnonzero(series >= eps), cfg.error_buffer - 1, len(series))
        if i_anom.size == 0 or below.size == 0:
            continue
        n_seq = len(_ref_groups(i_anom))
        score = ((mean - float(np.mean(below))) / mean + (sd - float(np.std(below))) / sd) \
            / (n_seq ** 2 + i_anom.size)
        if score >= best_score and n_seq <= 5 and i_anom.size < len(series) * 0.5:
            best_score, eps_best = score, mean + z * sd
    return eps_best


def _ref_prune(series: np.ndarray, i_anom: np.ndarray, non_anom_max: float, p: float) -> np.ndarray:
    """``ErrorWindow.prune_anoms`` on the newest-batch candidates of one window."""
    seqs = _ref_groups(i_anom)
    if not seqs:
        return i_anom
    seq_max = np.array([float(np.max(series[a:b + 1])) for a, b in seqs])
    srt = np.append(np.sort(seq_max)[::-1], non_anom_max)
    remove: list[int] = []
    for i in range(len(srt) - 1):
        if (srt[i] - srt[i + 1]) / srt[i] < p:
            remove.extend(np.flatnonzero(seq_max == srt[i]).tolist())
        else:
            remove = []
    kept = [s for k, s in enumerate(seqs) if k not in set(remove)]
    if not kept:
        return np.array([], int)
    keep = np.concatenate([np.arange(a, b + 1) for a, b in kept])
    return i_anom[np.isin(i_anom, keep)]


def detect_reference(y_true: np.ndarray, y_hat: np.ndarray, cfg: TelemanomConfig) -> dict[str, Any]:
    """Port of the reference ``errors.py`` (Errors / ErrorWindow), kept apart from ``detect``.

    Differences from the OLEA window mode: the first ``l_s`` smoothed errors are replaced by the
    mean of the first ``2 l_s`` (the reference skips this for channel C-2 only, a label-aware
    exception that is not reproduced); each window keeps only candidates of its newest batch
    *before* pruning; the largest "normal" error excludes every index already flagged in earlier
    windows; single-point sequences are dropped; the threshold defaults to mean + 12 sd.
    """
    y_true = np.asarray(y_true, float)
    e_s = smooth_errors(y_true, y_hat, cfg)
    n = len(e_s)
    if n > cfg.l_s:
        e_s[:cfg.l_s] = float(np.mean(e_s[:cfg.l_s * 2]))
    bs = cfg.batch_size
    window_size = cfg.window_size
    n_windows = int((n - bs * window_size) / bs)  # int() truncates toward zero, as in Python 3
    while n_windows < 0:
        window_size -= 1
        n_windows = int((n - bs * window_size) / bs)
        if window_size == 1 and n_windows < 0:
            raise ValueError(f"batch_size ({bs}) larger than the series ({n})")
    num_to_ignore = 0 if n < 1800 else (cfg.l_s if n < 2500 else 2 * cfg.l_s)
    sd_lim = 12.0
    flagged = np.array([], int)
    seq_scores: dict[int, float] = {}
    for i in range(n_windows + 1):
        lo = i * bs
        # The reference uses the configured window_size here even after adjusting it.
        hi = n if i == n_windows else cfg.window_size * bs + i * bs
        win = e_s[lo:hi]
        if win.size < 2:
            continue
        vals = y_true[lo:hi]
        mean, sd = float(np.mean(win)), float(np.std(win))
        inv = mean + (mean - win)
        sd_values = float(np.std(vals))
        p95, p5 = np.percentile(vals, [95, 5])
        inter_range = float(p95 - p5)
        eps = {False: _ref_epsilon(win, mean, sd, cfg, sd_lim), True: _ref_epsilon(inv, mean, sd, cfg, sd_lim)}
        found = {}
        for inverse in (False, True):
            series = inv if inverse else win
            found[inverse] = np.array([], int)
            if not (sd > 0.05 * sd_values or float(np.max(win)) > 0.05 * inter_range) \
                    or not float(np.max(win)) > 0.05:
                continue
            i_anom = np.flatnonzero((series >= eps[inverse]) & (series > 0.05 * inter_range))
            if i_anom.size == 0:
                continue
            i_anom = _ref_buffer(i_anom, cfg.error_buffer, len(series))
            i_anom = i_anom[i_anom >= (num_to_ignore if i == 0 else len(series) - bs)]
            others = np.setdiff1d(np.arange(len(series)) + lo, np.append(flagged, i_anom + lo)) - lo
            non_anom_max = float(np.max(series[others])) if others.size else -1000000.0
            found[inverse] = _ref_prune(series, i_anom, non_anom_max, cfg.p)
        i_anom = np.unique(np.append(found[False], found[True])).astype(int)
        if i_anom.size == 0:
            continue
        denom = max(mean + sd, 1e-12)
        for a, b in group_sequences(i_anom):
            s = max(float(np.max(np.abs(win[a:b + 1] - eps[False]))),
                    float(np.max(np.abs(inv[a:b + 1] - eps[True])))) / denom
            for k in range(a + lo, b + lo + 1):
                seq_scores[k] = max(seq_scores.get(k, 0.0), s)
        flagged = np.append(flagged, i_anom + lo)
    merged = _ref_groups(np.unique(flagged))
    scores = [round(max(seq_scores[k] for k in range(a, b + 1)), 4) for a, b in merged]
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

def make_windows(data: np.ndarray, l_s: int, target_col: int = 0,
                 n_predictions: int = 1) -> tuple[np.ndarray, np.ndarray]:
    """X[i] = data[i : i + l_s, :], y[i] = data[i + l_s, target_col] (one step ahead).

    With ``n_predictions > 1`` y[i] holds the next ``n_predictions`` values and, as in the reference
    ``channel.py``, ``len(data) - l_s - n_predictions`` windows are built (y[:, 0] is still the value
    at ``i + l_s``, so predicted indices keep the ``+ l_s`` offset).
    """
    data = np.asarray(data, dtype=np.float32)
    if data.ndim == 1:
        data = data[:, None]
    n = len(data) - l_s if n_predictions <= 1 else len(data) - l_s - n_predictions
    if n <= 0:
        shape_y = (0,) if n_predictions <= 1 else (0, n_predictions)
        return np.empty((0, l_s, data.shape[1]), np.float32), np.empty(shape_y, np.float32)
    from numpy.lib.stride_tricks import sliding_window_view

    X = sliding_window_view(data, (l_s, data.shape[1]))[:n, 0]
    if n_predictions <= 1:
        return np.ascontiguousarray(X), data[l_s:, target_col].copy()
    y = sliding_window_view(data[l_s:, target_col], n_predictions)[:n]
    return np.ascontiguousarray(X), np.ascontiguousarray(y)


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
            self.out = nn.Linear(cfg.layers[1], max(1, cfg.n_predictions))

        def forward(self, x: "torch.Tensor") -> "torch.Tensor":
            h, _ = self.lstm1(x)
            h, _ = self.lstm2(self.drop1(h))
            out = self.out(self.drop2(h[:, -1, :]))
            return out.squeeze(-1) if out.shape[-1] == 1 else out

    model = LSTMForecaster()
    if cfg.keras_init:
        _keras_init(model)
    return model


def _keras_init(model) -> None:
    """Keras 2.3 defaults: glorot_uniform kernels, orthogonal recurrent kernels, zero biases with
    the forget-gate bias at 1 (``unit_forget_bias=True``). PyTorch gate order is i, f, g, o."""
    from torch import nn

    for module in model.modules():
        if isinstance(module, nn.LSTM):
            h = module.hidden_size
            for name, param in module.named_parameters():
                if name.startswith("weight_ih"):
                    nn.init.xavier_uniform_(param)
                elif name.startswith("weight_hh"):
                    nn.init.orthogonal_(param)
                elif name.startswith("bias_ih"):
                    nn.init.zeros_(param)
                    with __import__("torch").no_grad():
                        param[h:2 * h] = 1.0
                elif name.startswith("bias_hh"):
                    nn.init.zeros_(param)
        elif isinstance(module, nn.Linear):
            nn.init.xavier_uniform_(module.weight)
            nn.init.zeros_(module.bias)


def train_lstm(train: np.ndarray, cfg: TelemanomConfig, target_col: int = 0) -> tuple[Any, dict[str, Any]]:
    """Fit the channel model on ``train`` (time x columns). Returns (model, training log)."""
    import torch

    torch.manual_seed(cfg.seed)
    np.random.seed(cfg.seed)
    X, y = make_windows(train, cfg.l_s, target_col, cfg.n_predictions)
    if len(X) < 10:
        raise ValueError(f"too few training windows ({len(X)}) for l_s={cfg.l_s}")
    if cfg.shuffle_before_split:
        order = np.random.RandomState(cfg.seed).permutation(len(X))
        X, y = X[order], y[order]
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
    if best_state is not None and cfg.restore_best:
        model.load_state_dict(best_state)
    model.eval()
    return model, {"epochs_run": len(history), "best_val_mse": best_val, "n_train_windows": len(Xt),
                   "n_val_windows": len(Xv), "history": history}


def _predict_batches(model, X, batch: int = 4096):
    import torch

    with torch.no_grad():
        return torch.cat([model(X[k:k + batch]) for k in range(0, len(X), batch)]) if len(X) else torch.empty(0)


def predict_lstm(model, data: np.ndarray, cfg: TelemanomConfig, target_col: int = 0) -> tuple[np.ndarray, np.ndarray]:
    """One-step-ahead predictions for ``data[l_s:]`` (``data[l_s:-n_predictions]`` when
    ``n_predictions > 1``); returns (y_true, y_hat)."""
    import torch

    X, y = make_windows(data, cfg.l_s, target_col, cfg.n_predictions)
    y_hat = _predict_batches(model, torch.from_numpy(X)).numpy() if len(X) else np.empty(y.shape, np.float32)
    if cfg.n_predictions > 1:
        # Reference aggregate_predictions(method="first"): the one-step-ahead output of window t.
        y, y_hat = y[:, 0], y_hat[:, 0]
    return y.astype(float), y_hat.astype(float)
