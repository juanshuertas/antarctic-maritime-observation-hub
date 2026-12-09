#!/usr/bin/env python3
"""Validate OLEA's LSTM anomaly detector on NASA SMAP and MSL (Curiosity) telemetry.

    python scripts/benchmark_telemanom.py --cache .cache/telemanom --out research/telemanom_benchmark
    python scripts/benchmark_telemanom.py --channels P-1,S-1 --out /tmp/telemanom   # quick look
    python scripts/benchmark_telemanom.py --shard 3/16 --out shard3                    # CI matrix job
    python scripts/benchmark_telemanom.py --merge shard*/channels.jsonl --out research/telemanom_benchmark

Data: the expert-labeled SMAP/MSL set of Hundman et al. (2018). The authors' S3 bucket now
answers HTTP 403, so the per-channel .npy files are taken from a pinned Hugging Face mirror
(``appleparan/telemanom`` @ ``MIRROR_REVISION``). Every file is checked against the SHA-256 that
the mirror's Git LFS pointer declares, and every test array against the number of values that
the authors' ``labeled_anomalies.csv`` (pinned GitHub commit ``LABELS_COMMIT``) declares for that
channel. Any mismatch stops the run: nothing is substituted.

Scoring follows the paper (Section 4.1): a labeled anomalous sequence is a true positive if any
predicted sequence overlaps it; predicted sequences overlapping no label are false positives.
The paper's results (Table 2, non-parametric thresholds with pruning, p = 0.13) are written next
to ours for comparison: SMAP 85.5 % precision / 85.5 % recall, MSL 92.6 % / 69.4 %.
"""
from __future__ import annotations

import argparse
import ast
import csv
import hashlib
import io
import json
import sys
import time
from pathlib import Path

import numpy as np

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "services" / "backend"))

from app.ocean import anomaly  # noqa: E402
from app.ocean.common import http_get, iso, utc_now, write_json  # noqa: E402

MIRROR = "appleparan/telemanom"
MIRROR_REVISION = "2d22e1061be83a88b7b9e48df35163d5147adc9d"
MIRROR_FILE = f"https://huggingface.co/datasets/{MIRROR}/resolve/{MIRROR_REVISION}/data/data/{{split}}/{{chan}}.npy"
MIRROR_TREE = f"https://huggingface.co/api/datasets/{MIRROR}/tree/{MIRROR_REVISION}/data/data/{{split}}"
LABELS_COMMIT = "2e6c5b6c3558e7835601519b7bdef37c649bdbdc"
LABELS_URL = f"https://raw.githubusercontent.com/khundman/telemanom/{LABELS_COMMIT}/labeled_anomalies.csv"
LABELS_SHA256 = "057ce2d6c8875982bf4e5404aefea14efdcbce413d80826d2b737c95b59b7539"
PAPER_TABLE2 = {
    "SMAP": {"precision": 0.855, "recall": 0.855},
    "MSL": {"precision": 0.926, "recall": 0.694},
    "Total": {"precision": 0.875, "recall": 0.800},
}


def fetch(url: str, cache: Path | None, name: str, timeout: int = 120) -> bytes:
    if cache is not None and (cache / name).is_file():
        return (cache / name).read_bytes()
    data = http_get(url, timeout=timeout)
    if cache is not None:
        (cache / name).parent.mkdir(parents=True, exist_ok=True)
        (cache / name).write_bytes(data)
    return data


def load_labels(cache: Path | None) -> list[dict]:
    raw = fetch(LABELS_URL, cache, "labeled_anomalies.csv")
    digest = hashlib.sha256(raw).hexdigest()
    if digest != LABELS_SHA256:
        raise SystemExit(f"labeled_anomalies.csv SHA-256 {digest} != pinned {LABELS_SHA256}")
    rows = []
    for row in csv.DictReader(io.StringIO(raw.decode("utf-8"))):
        rows.append({"chan_id": row["chan_id"], "spacecraft": row["spacecraft"],
                     "anomaly_sequences": ast.literal_eval(row["anomaly_sequences"]),
                     "num_values": int(row["num_values"])})
    return rows


def lfs_hashes(split: str, cache: Path | None) -> dict[str, str]:
    listing = json.loads(fetch(MIRROR_TREE.format(split=split), cache, f"tree_{split}.json", timeout=60))
    return {Path(item["path"]).stem: item["lfs"]["oid"] for item in listing if item.get("lfs")}


def load_channel(chan: str, split: str, expected_sha: str, cache: Path | None) -> np.ndarray:
    raw = fetch(MIRROR_FILE.format(split=split, chan=chan), cache, f"{split}/{chan}.npy")
    digest = hashlib.sha256(raw).hexdigest()
    if digest != expected_sha:
        raise SystemExit(f"{split}/{chan}.npy SHA-256 {digest} != LFS pointer {expected_sha}")
    return np.load(io.BytesIO(raw), allow_pickle=False)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--cache", type=Path, default=None)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--channels", default="", help="comma-separated subset, e.g. P-1,S-1 (default: all 82)")
    ap.add_argument("--threads", type=int, default=0, help="torch CPU threads (0 = torch default)")
    ap.add_argument("--shard", default="", help="i/n: run only channels whose position modulo n equals i")
    ap.add_argument("--merge", nargs="*", type=Path, default=None,
                    help="channels.jsonl files from shard runs: only summarise, train nothing")
    args = ap.parse_args()
    cfg = anomaly.TelemanomConfig()
    labels = load_labels(args.cache)
    if args.merge is not None:
        done = {}
        for path in args.merge:
            for line in path.read_text(encoding="utf-8").splitlines():
                rec = json.loads(line)
                done[rec["chan_id"]] = rec
        missing = sorted({r["chan_id"] for r in labels} - set(done))
        args.out.mkdir(parents=True, exist_ok=True)
        with (args.out / "channels.jsonl").open("w", encoding="utf-8") as fh:
            for row in labels:
                if row["chan_id"] in done:
                    fh.write(json.dumps(done[row["chan_id"]]) + "\n")
        return write_report(args.out, cfg, done, labels, complete=not missing, missing=missing, runtime_s=None,
                            torch_version=None)

    import torch

    if args.threads:
        torch.set_num_threads(args.threads)
    wanted = {c.strip() for c in args.channels.split(",") if c.strip()}
    if wanted:
        labels = [r for r in labels if r["chan_id"] in wanted]
        missing = wanted - {r["chan_id"] for r in labels}
        if missing:
            ap.error(f"unknown channels: {sorted(missing)}")
    if args.shard:
        i, n = (int(x) for x in args.shard.split("/"))
        labels = [r for k, r in enumerate(labels) if k % n == i]
    hashes = {split: lfs_hashes(split, args.cache) for split in ("train", "test")}
    args.out.mkdir(parents=True, exist_ok=True)
    partial = args.out / "channels.jsonl"
    done = {}
    if partial.is_file():
        for line in partial.read_text(encoding="utf-8").splitlines():
            rec = json.loads(line)
            done[rec["chan_id"]] = rec

    started = time.time()
    for k, row in enumerate(labels, 1):
        chan = row["chan_id"]
        if chan in done:
            continue
        t0 = time.time()
        train = load_channel(chan, "train", hashes["train"][chan], args.cache)
        test = load_channel(chan, "test", hashes["test"][chan], args.cache)
        if len(test) != row["num_values"]:
            raise SystemExit(f"{chan}: test has {len(test)} values, labeled_anomalies.csv says {row['num_values']}")
        model, log = anomaly.train_lstm(train, cfg)
        y_true, y_hat = anomaly.predict_lstm(model, test, cfg)
        result = anomaly.detect(y_true, y_hat, cfg)
        # Predictions start at index l_s of the test array; labels are indices of the test array.
        predicted = [(a + cfg.l_s, b + cfg.l_s) for a, b in result["sequences"]]
        counts = anomaly.score_against_labels(predicted, row["anomaly_sequences"])
        value_range = float(np.ptp(test[:, 0])) or 1.0
        rec = {"chan_id": chan, "spacecraft": row["spacecraft"], **counts,
               "predicted_sequences": predicted, "labeled_sequences": row["anomaly_sequences"],
               "scores": result["scores"], "epochs_run": log["epochs_run"],
               "normalized_mae": round(float(np.mean(np.abs(y_true - y_hat))) / value_range, 5),
               "n_train": int(len(train)), "n_test": int(len(test)), "seconds": round(time.time() - t0, 1)}
        with partial.open("a", encoding="utf-8") as fh:
            fh.write(json.dumps(rec) + "\n")
        done[chan] = rec
        print(f"[{k}/{len(labels)}] {chan} {row['spacecraft']} TP={counts['true_positives']} "
              f"FP={counts['false_positives']} FN={counts['false_negatives']} ({rec['seconds']} s)", flush=True)

    return write_report(args.out, cfg, done, labels, complete=False, missing=None,
                        runtime_s=round(time.time() - started, 1), torch_version=torch.__version__)


def write_report(out: Path, cfg, done: dict, labels: list[dict], complete: bool, missing, runtime_s,
                 torch_version) -> int:
    """Score every row of labeled_anomalies.csv against the predictions of its channel.

    The official file lists P-2 twice (two overlapping labels for the same telemetry, 82 rows for
    81 channels); the paper counts both rows (69 SMAP + 36 MSL = 105 labeled sequences), so each
    row is scored here with the same predictions instead of keeping one per channel.
    """
    rows = []
    for row in labels:
        rec = done.get(row["chan_id"])
        if rec is None:
            continue
        counts = anomaly.score_against_labels([tuple(x) for x in rec["predicted_sequences"]], row["anomaly_sequences"])
        rows.append({"chan_id": row["chan_id"], "spacecraft": row["spacecraft"], **counts,
                     "normalized_mae": rec["normalized_mae"]})
    summary = {}
    for group in ("SMAP", "MSL", "Total"):
        recs = [r for r in rows if group == "Total" or r["spacecraft"] == group]
        if not recs:
            continue
        tp = sum(r["true_positives"] for r in recs)
        fp = sum(r["false_positives"] for r in recs)
        fn = sum(r["false_negatives"] for r in recs)
        pr = anomaly.precision_recall(tp, fp, fn)
        summary[group] = {"label_rows": len(recs), "channels": len({r["chan_id"] for r in recs}),
                          "true_positives": tp, "false_positives": fp, "false_negatives": fn,
                          **{k: (round(v, 4) if v is not None else None) for k, v in pr.items()},
                          "mean_normalized_mae": round(float(np.mean([r["normalized_mae"] for r in recs])), 5),
                          "paper_table2": PAPER_TABLE2.get(group)}
    report = {
        "product": "olea_telemanom_benchmark",
        "generated_utc": iso(utc_now()),
        "reference": anomaly.REFERENCE,
        "data": {"mirror": f"https://huggingface.co/datasets/{MIRROR}", "mirror_revision": MIRROR_REVISION,
                 "labels": LABELS_URL, "labels_sha256": LABELS_SHA256,
                 "integrity": "each .npy matched its Git LFS SHA-256; each test length matched labeled_anomalies.csv"},
        "config": cfg.as_dict(),
        "complete": complete,
        "missing_channels": missing,
        "summary": summary,
        "runtime_s": runtime_s,
        "torch": torch_version,
    }
    digest = write_json(out / "results.json", report)
    print(json.dumps(summary, indent=1))
    print(f"results.json sha256 {digest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
