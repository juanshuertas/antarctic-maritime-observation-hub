"""Offline tests for the telemanom detector (anomaly.py) and its sea-level application.

Series are constructed inside each test (test-only, never published). The LSTM test is skipped
when torch is not installed (the CI backend job does not install it; the workflows do).
"""
from __future__ import annotations

from dataclasses import replace

import numpy as np
import pytest

from app.ocean import anomaly, sea_level_anomaly


def test_ewma_matches_pandas_adjusted_definition():
    pd = pytest.importorskip("pandas")
    x = np.abs(np.random.default_rng(1).normal(size=500))
    np.testing.assert_allclose(anomaly.ewma(x, 105), pd.Series(x).ewm(span=105).mean().to_numpy(), rtol=1e-12)


def test_group_sequences():
    assert anomaly.group_sequences([5, 1, 2, 3, 9, 10]) == [(1, 3), (5, 5), (9, 10)]
    assert anomaly.group_sequences([]) == []


def test_prune_reproduces_paper_figure_2():
    # Paper Fig. 2: e_max = [0.01396, 0.01072] and largest normal smoothed error 0.00994, p = 0.1.
    # 0.01396 -> 0.01072 decreases 23 % (> p, stays anomalous); 0.01072 -> 0.00994 only 7 %
    # (< p): the second sequence is reclassified as nominal.
    e_s = np.full(100, 0.002)
    e_s[10:13] = [0.005, 0.01396, 0.004]
    e_s[50:53] = [0.004, 0.01072, 0.004]
    e_s[80] = 0.00994
    seqs = [(10, 12), (50, 52)]
    i_anom = np.r_[10:13, 50:53]
    assert anomaly.prune(e_s, seqs, i_anom, p=0.1) == [(10, 12)]
    assert anomaly.prune(e_s, seqs, i_anom, p=0.05) == [(10, 12), (50, 52)]


def test_score_against_labels_follows_paper_rules():
    labeled = [[100, 200], [500, 600], [900, 950]]
    predicted = [(150, 160), (190, 260), (700, 710), (940, 945)]
    counts = anomaly.score_against_labels(predicted, labeled)
    # two predictions inside the first label count as ONE true positive
    assert counts == {"true_positives": 2, "false_positives": 1, "false_negatives": 1}
    pr = anomaly.precision_recall(counts["true_positives"], counts["false_positives"], counts["false_negatives"])
    assert pr["precision"] == pytest.approx(2 / 3) and pr["recall"] == pytest.approx(2 / 3)


def test_detect_finds_a_burst_of_errors_and_ignores_noise():
    rng = np.random.default_rng(7)
    n = 6000
    y_true = np.sin(np.arange(n) / 40.0)
    y_hat = y_true + rng.normal(0, 0.02, n)       # a good model: small, noisy errors
    y_hat[4200:4260] += 0.9                        # the model is badly wrong for 60 steps
    cfg = anomaly.TelemanomConfig()
    out = anomaly.detect(y_true, y_hat, cfg)
    assert out["sequences"], "the burst must be flagged"
    assert all(a <= 4260 + cfg.error_buffer + 200 and b >= 4200 for a, b in out["sequences"])
    quiet = anomaly.detect(y_true, y_true + rng.normal(0, 0.02, n), cfg)
    assert quiet["sequences"] == []


def test_make_windows_shapes():
    data = np.arange(30, dtype=float).reshape(15, 2)
    X, y = anomaly.make_windows(data, 4)
    assert X.shape == (11, 4, 2) and y.shape == (11,)
    np.testing.assert_array_equal(X[0, :, 0], [0, 2, 4, 6])
    assert y[0] == 8


def test_windows_with_mask_excludes_gaps():
    data = np.ones((20, 2))
    data[7, 1] = np.nan          # a missing driver value
    data[15, 0] = np.nan         # a missing target value
    X, y, valid = sea_level_anomaly.windows_with_mask(data, 3)
    assert np.isfinite(X).all()
    target_rows = np.arange(3, 20)
    for k, row in enumerate(target_rows):
        touches_gap = (row - 3 <= 7 < row) or row == 15 or (row - 3 <= 15 < row)
        assert valid[k] == (not touches_gap)


def test_lstm_learns_a_smooth_signal():
    pytest.importorskip("torch")
    t = np.arange(1200, dtype=float)
    data = np.column_stack([np.sin(t / 15.0), np.cos(t / 15.0)])
    cfg = replace(anomaly.TelemanomConfig(), l_s=30, layers=(16, 16), epochs=8, patience=3)
    model, log = anomaly.train_lstm(data[:900], cfg)
    y_true, y_hat = anomaly.predict_lstm(model, data[900:], cfg)
    assert log["epochs_run"] >= 1 and len(y_hat) == 300 - cfg.l_s
    assert np.mean(np.abs(y_true - y_hat)) < np.mean(np.abs(y_true))   # better than predicting zero


def test_make_windows_multi_step_targets_match_reference_shape():
    data = np.arange(30, dtype=float).reshape(15, 2)
    X, y = anomaly.make_windows(data, 4, n_predictions=3)
    # reference channel.py: len - l_s - n_predictions windows, y[:, 0] is still the value at i + l_s
    assert X.shape == (8, 4, 2) and y.shape == (8, 3)
    np.testing.assert_array_equal(y[0], [8, 10, 12])
    np.testing.assert_array_equal(y[:, 0], anomaly.make_windows(data, 4)[1][:8])


def test_reference_threshold_mode_finds_burst_and_ignores_noise():
    rng = np.random.default_rng(7)
    n = 6000
    y_true = np.sin(np.arange(n) / 40.0)
    y_hat = y_true + rng.normal(0, 0.02, n)
    y_hat[4200:4260] += 0.9
    cfg = replace(anomaly.TelemanomConfig(), threshold_mode="reference")
    out = anomaly.detect(y_true, y_hat, cfg)
    assert out["sequences"] and all(a <= 4260 + 200 and b >= 4200 for a, b in out["sequences"])
    assert all(b > a for a, b in out["sequences"]), "single-point sequences are dropped"
    assert anomaly.detect(y_true, y_true + rng.normal(0, 0.02, n), cfg)["sequences"] == []


def test_reference_mode_keeps_a_second_anomaly_inside_the_same_window():
    # Two equal bursts 600 steps apart: in the window that first sees the second one, the first
    # (already flagged) burst is excluded from the "largest normal error" used for pruning.
    rng = np.random.default_rng(3)
    n = 5000
    y_true = np.sin(np.arange(n) / 30.0)
    y_hat = y_true + rng.normal(0, 0.01, n)
    y_hat[2600:2660] += 0.5
    y_hat[3200:3260] += 0.5
    out = anomaly.detect(y_true, y_hat, replace(anomaly.TelemanomConfig(), threshold_mode="reference"))
    hits = [any(a <= hi and b >= lo for a, b in out["sequences"]) for lo, hi in ((2600, 2660), (3200, 3260))]
    assert hits == [True, True]


def test_unknown_threshold_mode_is_refused():
    cfg = replace(anomaly.TelemanomConfig(), threshold_mode="other")
    with pytest.raises(ValueError):
        anomaly.detect(np.zeros(3000), np.zeros(3000), cfg)


def test_reference_training_options_run():
    pytest.importorskip("torch")
    t = np.arange(900, dtype=float)
    data = np.column_stack([np.sin(t / 15.0), np.cos(t / 15.0)])
    cfg = replace(anomaly.TelemanomConfig(), l_s=30, layers=(16, 16), epochs=3, patience=3, n_predictions=10,
                  shuffle_before_split=True, keras_init=True, restore_best=False)
    model, log = anomaly.train_lstm(data[:700], cfg)
    y_true, y_hat = anomaly.predict_lstm(model, data[700:], cfg)
    assert len(y_true) == len(y_hat) == 200 - cfg.l_s - cfg.n_predictions
    lstm = model.lstm1
    np.testing.assert_allclose(lstm.bias_ih_l0.detach().numpy()[16:32], 1.0)
