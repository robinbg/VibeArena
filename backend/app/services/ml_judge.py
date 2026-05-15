"""Lightweight black-box ML judge — telecom churn-style binary classification.

Pipeline:

  1. Generate a synthetic but realistic-looking dataset deterministically
     from a per-problem seed (no internet, no labelled data shipped to disk).
  2. Hash all customer IDs with a problem-specific salt — contestants never
     see raw IDs and cannot reverse-engineer the public/private split.
  3. Materialise the visible files under a temp dir:
        train.csv             (with ``churned`` label)
        test.csv              (public + private features merged, no label)
  4. Run the contestant's Python in the heavyweight ML sandbox
     (``vibearena/ml-sandbox`` — numpy / pandas / scikit-learn pre-baked,
     no network, 16 GB / 2 vCPU caps configurable per problem).
  5. The contestant prints ``customer_id,probability`` lines on stdout for
     **every** test row. The judge:
        * parses & validates the predictions (one number per id, range
          [0,1], ids match the test set exactly),
        * computes AUC and F1 separately on the public and private splits,
        * scores ``round(max_pts * max(0, 2 × private_auc - 1))`` —
          AUC=0.5 → 0 pts, AUC=1.0 → max_pts.

The leaderboard takes the resulting ``score`` through the existing
best-of-per-problem delta logic. Public AUC is also surfaced in
``metrics`` so contestants get feedback during the contest, while the
private set is the *real* signal.

Anti-cheat: the customer-id hashing salt lives in ``judge_config.id_salt``;
the public/private split is decided at judge time by the same salt + seed
so a contestant who fingerprints rows still cannot tell which split they
land in.
"""
from __future__ import annotations

import csv
import hashlib
import io
import json
import logging
import math
import os
import random
import shutil
import tempfile
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

from . import sandbox

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Public types
# ---------------------------------------------------------------------------

@dataclass
class MLReport:
    status: str           # AC | WA | RTE | TLE | CE
    score: int
    passed: int           # 1 if produced a valid prediction file else 0
    total: int            # always 1
    time_ms: int
    memory_kb: int
    error: Optional[str] = None
    metrics: Dict = field(default_factory=dict)


# ---------------------------------------------------------------------------
# Synthetic churn dataset (deterministic from seed + salt)
# ---------------------------------------------------------------------------

CONTRACT_TYPES = ("month_to_month", "one_year", "two_year")
INTERNET_TYPES = ("none", "dsl", "fiber")
PAYMENT_METHODS = ("credit_card", "bank_transfer", "mailed_check", "electronic_check")


def _hash_id(raw_id: str, salt: str) -> str:
    """Two-pass salted SHA-256 → first 16 hex chars. Stable across runs."""
    h1 = hashlib.sha256(f"{salt}|{raw_id}".encode()).hexdigest()
    h2 = hashlib.sha256(f"{salt}|{h1}".encode()).hexdigest()
    return h2[:16]


def _logit(x: float) -> float:
    return 1.0 / (1.0 + math.exp(-x))


def _generate_dataset(
    *, seed: int, salt: str,
    n_total: int = 1000,
    train_frac: float = 0.7,
    public_frac: float = 0.1,
) -> Dict:
    """Return a dict with hashed_id → row + true label, plus split assignments.

    ``rows`` is the master list (list of dicts).
    ``splits`` maps hashed_id → "train" | "public" | "private".
    ``labels`` maps hashed_id → 0 | 1.
    """
    rng = random.Random(seed)
    rows: List[dict] = []
    for raw_idx in range(n_total):
        cid_raw = f"CUST-{seed}-{raw_idx:06d}"
        cid = _hash_id(cid_raw, salt)
        tenure = rng.randint(1, 72)
        contract = rng.choices(CONTRACT_TYPES, weights=[5, 2, 2])[0]
        internet = rng.choices(INTERNET_TYPES, weights=[2, 4, 4])[0]
        payment = rng.choices(PAYMENT_METHODS, weights=[3, 3, 1, 4])[0]
        senior = int(rng.random() < 0.18)
        partner = int(rng.random() < 0.50)
        dependents = int(rng.random() < 0.30)
        has_phone = int(rng.random() < 0.92)
        addons = rng.randint(0, 5) if internet != "none" else 0
        monthly = round(
            (15 if internet == "none" else 30 if internet == "dsl" else 55)
            + (10 if has_phone else 0) + addons * 8 + rng.uniform(-5, 8),
            2,
        )
        total = round(tenure * monthly + rng.uniform(-50, 50), 2)
        # Hand-rolled scoring function: short tenure + month-to-month + electronic
        # check + senior + low addons → high churn risk. Coefficients tuned so
        # an AUC of ~0.85 is achievable with a competent model.
        z = (
            -1.4
            + (1.6 if contract == "month_to_month" else 0.0)
            + (-1.0 if contract == "two_year" else 0.0)
            + (0.9 if payment == "electronic_check" else -0.2)
            - 0.045 * tenure
            + (0.7 if senior else -0.05)
            + (-0.4 if partner else 0.0)
            + (-0.3 if dependents else 0.0)
            + (0.4 if internet == "fiber" else -0.1 if internet == "dsl" else -0.6)
            - 0.08 * addons
            + 0.005 * monthly
        )
        # Add irreducible noise so AUC < 1.0 even for the best model.
        z += rng.gauss(0.0, 0.6)
        prob = _logit(z)
        churned = int(rng.random() < prob)

        rows.append({
            "customer_id": cid,
            "tenure_months": tenure,
            "monthly_charges": monthly,
            "total_charges": total,
            "contract_type": contract,
            "internet_type": internet,
            "payment_method": payment,
            "has_phone": has_phone,
            "num_addons": addons,
            "senior_citizen": senior,
            "has_partner": partner,
            "has_dependents": dependents,
            "churned": churned,
        })

    # Split deterministically: shuffle a fresh RNG seeded by salt+seed.
    order = list(range(len(rows)))
    rng_split = random.Random(f"{salt}|{seed}|split".encode().hex())
    rng_split.shuffle(order)
    n_train = int(n_total * train_frac)
    n_public = int(n_total * public_frac)
    splits: Dict[str, str] = {}
    labels: Dict[str, int] = {}
    for pos, idx in enumerate(order):
        cid = rows[idx]["customer_id"]
        labels[cid] = rows[idx]["churned"]
        if pos < n_train:
            splits[cid] = "train"
        elif pos < n_train + n_public:
            splits[cid] = "public"
        else:
            splits[cid] = "private"

    return {"rows": rows, "splits": splits, "labels": labels}


def _write_csv(path: str, headers: List[str], rows: List[dict]) -> None:
    with open(path, "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=headers)
        w.writeheader()
        for r in rows:
            w.writerow({k: r[k] for k in headers})


# ---------------------------------------------------------------------------
# Metrics — pure-python AUC + F1, no numpy needed at this level
# ---------------------------------------------------------------------------

def _auc(y_true: List[int], y_score: List[float]) -> float:
    """Mann-Whitney-U formulation: handles ties cleanly. O(N log N)."""
    pairs = sorted(zip(y_score, y_true))
    n_pos = sum(1 for _, y in pairs if y == 1)
    n_neg = len(pairs) - n_pos
    if n_pos == 0 or n_neg == 0:
        return float("nan")
    # Average ranks for ties.
    ranks: List[float] = [0.0] * len(pairs)
    i = 0
    while i < len(pairs):
        j = i
        while j + 1 < len(pairs) and pairs[j + 1][0] == pairs[i][0]:
            j += 1
        avg_rank = (i + j) / 2.0 + 1.0  # ranks are 1-indexed
        for k in range(i, j + 1):
            ranks[k] = avg_rank
        i = j + 1
    sum_ranks_pos = sum(rk for rk, (_, y) in zip(ranks, pairs) if y == 1)
    u = sum_ranks_pos - n_pos * (n_pos + 1) / 2.0
    return u / (n_pos * n_neg)


def _f1_at(threshold: float, y_true: List[int], y_score: List[float]) -> float:
    tp = fp = fn = 0
    for y, s in zip(y_true, y_score):
        pred = 1 if s >= threshold else 0
        if pred == 1 and y == 1: tp += 1
        elif pred == 1 and y == 0: fp += 1
        elif pred == 0 and y == 1: fn += 1
    if tp == 0:
        return 0.0
    precision = tp / (tp + fp) if (tp + fp) else 0.0
    recall = tp / (tp + fn) if (tp + fn) else 0.0
    if precision + recall == 0:
        return 0.0
    return 2 * precision * recall / (precision + recall)


# ---------------------------------------------------------------------------
# Prediction parser
# ---------------------------------------------------------------------------

def _parse_predictions(text: str) -> Tuple[Optional[Dict[str, float]], Optional[str]]:
    """Accept either ``customer_id,probability`` CSV (header optional)
    or whitespace-separated ``id prob`` per line.
    """
    if not text.strip():
        return None, "empty stdout"
    preds: Dict[str, float] = {}
    reader_text = text.replace("\r\n", "\n").strip()

    # Try CSV first.
    looks_csv = "," in reader_text.splitlines()[0]
    if looks_csv:
        reader = csv.reader(io.StringIO(reader_text))
        rows = list(reader)
        if rows and rows[0][0].lower() in ("customer_id", "id", "cust", "cust_id"):
            rows = rows[1:]
        for ln, row in enumerate(rows, start=2):
            if not row:
                continue
            if len(row) < 2:
                return None, f"line {ln}: expected at least 2 cols"
            try:
                p = float(row[1])
            except ValueError:
                return None, f"line {ln}: probability {row[1]!r} not a float"
            if not (0.0 <= p <= 1.0):
                return None, f"line {ln}: probability {p} out of [0,1]"
            preds[row[0].strip()] = p
        if not preds:
            return None, "no prediction rows parsed"
        return preds, None

    # Whitespace fallback.
    for ln, line in enumerate(reader_text.splitlines(), start=1):
        line = line.strip()
        if not line:
            continue
        parts = line.split()
        if len(parts) < 2:
            return None, f"line {ln}: expected 2 tokens"
        try:
            p = float(parts[1])
        except ValueError:
            return None, f"line {ln}: probability {parts[1]!r} not a float"
        if not (0.0 <= p <= 1.0):
            return None, f"line {ln}: probability {p} out of [0,1]"
        preds[parts[0]] = p
    if not preds:
        return None, "no prediction rows parsed"
    return preds, None


# ---------------------------------------------------------------------------
# Top-level judge
# ---------------------------------------------------------------------------

DEFAULT_CFG = {
    "seed": 20260429,
    "id_salt": "vibearena-ml-default-salt",
    "n_total": 1000,
    "train_frac": 0.7,
    "public_frac": 0.1,
    # Sandbox controls — task spec calls for 2 vCPU, 16 GB.
    "image": "vibearena/ml-sandbox:latest",
    "memory": "1g",          # demo box doesn't have 16G free; bumpable per-env
    "cpus": "2.0",
    "pids_limit": 256,
    "tmpfs_size": "256m",
    "time_limit_seconds": 90,
    "max_points": 200,
    # Score = max_pts × max(0, 2 × auc - 1). 0.50 AUC → 0; 1.0 AUC → max.
    "score_anchor_auc": 0.5,
}


def _score_from_auc(auc: float, max_pts: int, anchor: float = 0.5) -> int:
    if math.isnan(auc):
        return 0
    return max(0, int(round(max_pts * max(0.0, (auc - anchor) / (1.0 - anchor)))))


def judge(*, code: str, language: str, judge_config: Optional[Dict] = None) -> MLReport:
    cfg = dict(DEFAULT_CFG)
    cfg.update(judge_config or {})
    metrics: Dict = {"config": {k: v for k, v in cfg.items() if k != "id_salt"}}

    # 1. Build dataset.
    try:
        ds = _generate_dataset(
            seed=int(cfg["seed"]), salt=str(cfg["id_salt"]),
            n_total=int(cfg["n_total"]),
            train_frac=float(cfg["train_frac"]),
            public_frac=float(cfg["public_frac"]),
        )
    except Exception as exc:  # noqa: BLE001 -- defensive
        logger.exception("dataset generation failed")
        return MLReport(status="CE", score=0, passed=0, total=1, time_ms=0,
                        memory_kb=0, error=f"dataset gen: {exc}", metrics=metrics)

    rows = ds["rows"]
    splits = ds["splits"]
    labels = ds["labels"]
    by_id = {r["customer_id"]: r for r in rows}

    # 2. Materialise CSV files in a temp data dir.
    data_dir = tempfile.mkdtemp(prefix="vibearena-mldata-")
    try:
        os.chmod(data_dir, 0o755)
        feature_cols = [
            "customer_id", "tenure_months", "monthly_charges", "total_charges",
            "contract_type", "internet_type", "payment_method", "has_phone",
            "num_addons", "senior_citizen", "has_partner", "has_dependents",
        ]
        train_rows = [by_id[cid] for cid, sp in splits.items() if sp == "train"]
        test_rows = [by_id[cid] for cid, sp in splits.items() if sp != "train"]
        train_path = os.path.join(data_dir, "train.csv")
        test_path = os.path.join(data_dir, "test.csv")
        _write_csv(train_path, feature_cols + ["churned"], train_rows)
        _write_csv(test_path, feature_cols, test_rows)
        os.chmod(train_path, 0o644)
        os.chmod(test_path, 0o644)
        metrics["dataset"] = {
            "train_rows": len(train_rows),
            "public_rows": sum(1 for s in splits.values() if s == "public"),
            "private_rows": sum(1 for s in splits.values() if s == "private"),
            "feature_count": len(feature_cols) - 1,  # excluding customer_id
            "positive_rate_train": round(
                sum(r["churned"] for r in train_rows) / max(1, len(train_rows)), 4),
        }

        # 3. Run contestant code.
        run = sandbox.run_program(
            code=code, language=language, stdin="",
            timeout_seconds=int(cfg["time_limit_seconds"]),
            image=str(cfg["image"]),
            memory=str(cfg["memory"]),
            cpus=str(cfg["cpus"]),
            pids_limit=int(cfg["pids_limit"]),
            tmpfs_size=str(cfg["tmpfs_size"]),
            data_dir=data_dir,
        )
        metrics["run"] = {
            "status": run.status, "time_ms": run.time_ms,
            "stderr_tail": (run.stderr or "")[-400:],
        }
        if run.status == "TLE":
            return MLReport(status="TLE", score=0, passed=0, total=1,
                            time_ms=run.time_ms, memory_kb=0,
                            error="time limit exceeded", metrics=metrics)
        if run.status in ("RTE", "CE"):
            return MLReport(status=run.status, score=0, passed=0, total=1,
                            time_ms=run.time_ms, memory_kb=0,
                            error=run.stderr[:300], metrics=metrics)

        # 4. Parse predictions.
        preds, err = _parse_predictions(run.stdout)
        if preds is None:
            return MLReport(status="WA", score=0, passed=0, total=1,
                            time_ms=run.time_ms, memory_kb=0,
                            error=f"prediction parse: {err}", metrics=metrics)

        expected_ids = {cid for cid, sp in splits.items() if sp != "train"}
        missing = expected_ids - set(preds.keys())
        extras = set(preds.keys()) - expected_ids
        if missing or extras:
            return MLReport(
                status="WA", score=0, passed=0, total=1,
                time_ms=run.time_ms, memory_kb=0,
                error=f"id mismatch: missing={len(missing)}, extra={len(extras)}",
                metrics={**metrics, "id_diff": {
                    "missing_sample": sorted(missing)[:5],
                    "extra_sample": sorted(extras)[:5],
                }},
            )

        # 5. Score per split.
        per_split: Dict[str, dict] = {}
        for split in ("public", "private"):
            ids = [cid for cid, sp in splits.items() if sp == split]
            y_true = [labels[cid] for cid in ids]
            y_score = [preds[cid] for cid in ids]
            auc = _auc(y_true, y_score)
            f1 = _f1_at(0.5, y_true, y_score)
            per_split[split] = {
                "n": len(ids),
                "positives": sum(y_true),
                "auc": round(auc, 4) if not math.isnan(auc) else None,
                "f1@0.5": round(f1, 4),
            }

        max_pts = int(cfg["max_points"])
        anchor = float(cfg["score_anchor_auc"])
        public_auc = per_split["public"]["auc"] or 0.0
        private_auc = per_split["private"]["auc"] or 0.0
        score = _score_from_auc(private_auc, max_pts, anchor)
        # Tag a separate "public" component so the IDE can show it; the
        # contest score IS the private one.
        metrics["splits"] = per_split
        metrics["score_breakdown"] = {
            "private_auc": private_auc,
            "public_auc": public_auc,
            "anchor_auc": anchor,
            "max_points": max_pts,
            "private_score": score,
        }

        if private_auc >= 0.99:
            status = "AC"
        elif private_auc > anchor:
            status = "WA"   # partial credit; not "AC" since AUC<1.0
        else:
            status = "WA"

        return MLReport(status=status, score=score, passed=1, total=1,
                        time_ms=run.time_ms, memory_kb=0, error=None,
                        metrics=metrics)
    finally:
        shutil.rmtree(data_dir, ignore_errors=True)


def report_to_dict(r: MLReport) -> dict:
    return {
        "status": r.status, "score": r.score,
        "passed": r.passed, "total": r.total,
        "time_ms": r.time_ms, "memory_kb": r.memory_kb,
        "error": r.error, "metrics": r.metrics,
    }


def report_to_json(r: MLReport) -> str:
    return json.dumps(report_to_dict(r), ensure_ascii=False)
