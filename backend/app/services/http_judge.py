"""HTTP-service judge for multi-task engineering challenges.

Targeted at maintenance-style problems (e.g. "TicketFlow"): contestant ships
an HTTP API in a Dockerfile; the judge boots it, then runs a list of *tasks*
where each task is graded independently and the final score is the sum.

Pipeline:

  1. materialise files into a build context dir (must contain Dockerfile)
  2. ``docker build -t <tag> <dir>``                     (timeout: build_seconds)
  3. ``docker run -d --rm -p 127.0.0.1::<port> ...``     (resource caps)
  4. wait until ``GET <ready_path>`` returns < 500       (timeout: ready_seconds)
  5. for each task in cfg["tasks"]:
       run task-type strategy → produce {score, max, details}
  6. always ``docker rm -f`` and ``docker image rm -f``

Task types
----------

* **http_assertions** — list of HTTP requests with status / JSON-path
  assertions. Score is points × (passed_weight / total_weight).
* **latency_tier** — N requests against one endpoint. Correctness check
  earns ``correctness_points``; the latency tier (P95 ms) earns up to
  ``latency_points``.
* **accuracy** — list of cases; per-field accuracy is averaged across cases
  and weighted by ``scoring.fields``. Used for AI tasks like /triage.
* **idempotency** — POST same body twice; pass when both return the same id.

Each task supports an optional ``setup`` list of HTTP requests run first.
A failing setup zeroes the task.
"""
from __future__ import annotations

import json
import logging
import math
import os
import re
import secrets
import shutil
import subprocess
import tempfile
import time
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Tuple

import httpx

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Defaults
# ---------------------------------------------------------------------------

DEFAULT_CONFIG: Dict[str, Any] = {
    "port": 8080,
    "memory_limit": "1g",
    "cpus": "1.0",
    "pids_limit": 256,
    "build_seconds": 300,
    "ready_seconds": 60,
    "ready_path": "/healthz",
    "ready_method": "GET",
    "ready_status_max": 499,
    "request_timeout_seconds": 15.0,
    "tasks": [],
}


# ---------------------------------------------------------------------------
# Public types
# ---------------------------------------------------------------------------

@dataclass
class TaskResult:
    id: str
    name: str
    type: str
    points: int
    score: int
    details: Dict[str, Any] = field(default_factory=dict)


@dataclass
class HttpJudgeReport:
    status: str          # AC | WA | RTE | CE | TLE
    score: int
    passed: int
    total: int
    time_ms: int
    memory_kb: int
    error: Optional[str] = None
    metrics: Dict[str, Any] = field(default_factory=dict)


def report_to_dict(r: HttpJudgeReport) -> dict:
    return {
        "status": r.status,
        "score": r.score,
        "passed": r.passed,
        "total": r.total,
        "time_ms": r.time_ms,
        "memory_kb": r.memory_kb,
        "error": r.error,
        "metrics": r.metrics,
    }


# ---------------------------------------------------------------------------
# Docker shell helpers (mirrors service_judge.py)
# ---------------------------------------------------------------------------

def _run(cmd: List[str], *, timeout: float, input_bytes: Optional[bytes] = None) -> Tuple[int, str, str]:
    try:
        proc = subprocess.run(
            cmd,
            input=input_bytes,
            capture_output=True,
            timeout=timeout,
            check=False,
        )
        return (
            proc.returncode,
            proc.stdout.decode("utf-8", "replace"),
            proc.stderr.decode("utf-8", "replace"),
        )
    except subprocess.TimeoutExpired:
        return (124, "", f"timeout after {timeout}s")
    except FileNotFoundError as exc:
        return (127, "", str(exc))


def _docker_available() -> bool:
    return shutil.which("docker") is not None


def _materialise_files(workdir: str, files: Dict[str, str]) -> None:
    for relpath, content in files.items():
        rel = os.path.normpath(relpath).lstrip(os.sep)
        if rel.startswith("..") or os.path.isabs(rel):
            raise ValueError(f"unsafe submission path: {relpath}")
        full = os.path.join(workdir, rel)
        os.makedirs(os.path.dirname(full) or workdir, exist_ok=True)
        with open(full, "w", encoding="utf-8") as fh:
            fh.write(content if isinstance(content, str) else str(content))


def _read_assigned_port(name: str, container_port: int) -> Optional[int]:
    rc, out, _ = _run(["docker", "port", name, str(container_port)], timeout=5)
    if rc != 0:
        return None
    for line in out.strip().splitlines():
        line = line.strip()
        if not line:
            continue
        parts = line.rsplit(":", 1)
        if len(parts) == 2 and parts[1].isdigit():
            return int(parts[1])
    return None


def _wait_http_ready(client: httpx.Client, base: str, cfg: Dict[str, Any]) -> Tuple[bool, str]:
    deadline = time.monotonic() + float(cfg["ready_seconds"])
    method = cfg["ready_method"]
    path = cfg["ready_path"]
    status_max = int(cfg["ready_status_max"])
    last_err = "no attempt made"
    while time.monotonic() < deadline:
        try:
            resp = client.request(method, base + path, timeout=2.5)
            if resp.status_code <= status_max:
                return True, f"ready ({resp.status_code})"
            last_err = f"HTTP {resp.status_code}"
        except (httpx.HTTPError, OSError) as exc:
            last_err = type(exc).__name__ + ": " + str(exc)[:120]
        time.sleep(0.5)
    return False, last_err


# ---------------------------------------------------------------------------
# Dotted-path JSON access + assertions
# ---------------------------------------------------------------------------

def _get_path(obj: Any, path: str) -> Tuple[bool, Any]:
    """Resolve a dotted path with optional [idx] segments. Returns (ok, value)."""
    if not path or path in ("$", "."):
        return True, obj
    cur: Any = obj
    parts = re.findall(r"[^.\[\]]+|\[\d+\]", path.lstrip("$.").lstrip("."))
    try:
        for p in parts:
            if p.startswith("["):
                idx = int(p[1:-1])
                cur = cur[idx]
            else:
                if not isinstance(cur, dict):
                    return False, None
                cur = cur[p]
    except (KeyError, IndexError, TypeError, ValueError):
        return False, None
    return True, cur


_TYPE_MAP = {
    "string": str,
    "integer": int,
    "number": (int, float),
    "boolean": bool,
    "array": list,
    "object": dict,
    "null": type(None),
}


def _check_assertion(value_present: bool, value: Any, spec: Dict[str, Any]) -> Tuple[bool, str]:
    """Each assertion returns (passed, reason). Reason is empty on success."""
    if spec.get("present") is True and not value_present:
        return False, "path missing"
    if spec.get("present") is False and value_present:
        return False, "path unexpectedly present"
    if not value_present:
        # If we asked for any other check, the missing path must fail.
        for k in ("equals", "type", "min", "max", "matches", "in", "length_min", "length_max", "contains"):
            if k in spec:
                return False, f"path missing for '{k}' check"
        return True, ""

    if "equals" in spec and value != spec["equals"]:
        return False, f"expected {spec['equals']!r}, got {value!r}"

    if "in" in spec and value not in spec["in"]:
        return False, f"value {value!r} not in {spec['in']!r}"

    if "type" in spec:
        py_t = _TYPE_MAP.get(spec["type"])
        if py_t is None:
            return False, f"unknown type {spec['type']!r}"
        if spec["type"] == "integer" and isinstance(value, bool):
            # bool is a subclass of int — explicitly disallow when integer asked.
            return False, f"expected integer, got bool"
        if not isinstance(value, py_t):
            return False, f"expected type {spec['type']}, got {type(value).__name__}"

    if "min" in spec:
        try:
            if value < spec["min"]:
                return False, f"value {value} < min {spec['min']}"
        except TypeError:
            return False, "non-comparable for min"
    if "max" in spec:
        try:
            if value > spec["max"]:
                return False, f"value {value} > max {spec['max']}"
        except TypeError:
            return False, "non-comparable for max"

    if "matches" in spec:
        if not isinstance(value, str) or not re.search(spec["matches"], value):
            return False, f"value {value!r} does not match /{spec['matches']}/"

    if "length_min" in spec:
        try:
            if len(value) < int(spec["length_min"]):
                return False, f"length {len(value)} < {spec['length_min']}"
        except TypeError:
            return False, "value has no length"
    if "length_max" in spec:
        try:
            if len(value) > int(spec["length_max"]):
                return False, f"length {len(value)} > {spec['length_max']}"
        except TypeError:
            return False, "value has no length"

    if "contains" in spec:
        if value is None or spec["contains"] not in value:
            return False, f"value does not contain {spec['contains']!r}"

    return True, ""


# ---------------------------------------------------------------------------
# HTTP request execution
# ---------------------------------------------------------------------------

def _do_request(
    client: httpx.Client, base_url: str, spec: Dict[str, Any]
) -> Tuple[Optional[httpx.Response], float, Optional[str]]:
    method = (spec.get("method") or "GET").upper()
    path = spec.get("path") or "/"
    url = base_url + path
    body = spec.get("body")
    params = spec.get("query") or spec.get("params")
    headers = spec.get("headers") or {}
    timeout = float(spec.get("timeout") or 15.0)

    started = time.monotonic()
    try:
        if body is None:
            resp = client.request(method, url, params=params, headers=headers, timeout=timeout)
        elif isinstance(body, (dict, list)):
            resp = client.request(
                method, url, params=params, json=body, headers=headers, timeout=timeout
            )
        else:
            resp = client.request(
                method,
                url,
                params=params,
                content=body,
                headers={**headers, "content-type": headers.get("content-type", "text/plain")},
                timeout=timeout,
            )
        return resp, (time.monotonic() - started) * 1000.0, None
    except httpx.HTTPError as exc:
        return None, (time.monotonic() - started) * 1000.0, f"{type(exc).__name__}: {exc}"


def _evaluate(resp: Optional[httpx.Response], expect: Dict[str, Any]) -> Tuple[bool, List[str]]:
    """Returns (all_ok, list_of_reasons)."""
    reasons: List[str] = []
    if resp is None:
        reasons.append("no response (network error)")
        return False, reasons

    # Status check (single int or list).
    if "status" in expect:
        wanted = expect["status"]
        wanted_set = set(wanted) if isinstance(wanted, list) else {wanted}
        if resp.status_code not in wanted_set:
            reasons.append(f"status {resp.status_code} not in {sorted(wanted_set)}")

    # JSON path checks.
    if "json_path" in expect or "json" in expect:
        try:
            obj = resp.json()
        except (ValueError, json.JSONDecodeError):
            reasons.append(f"response is not JSON: {resp.text[:120]!r}")
            return False, reasons

        for assertion in expect.get("json_path", []):
            path = assertion.get("path", "")
            present, value = _get_path(obj, path)
            ok, why = _check_assertion(present, value, assertion)
            if not ok:
                reasons.append(f"json_path {path!r}: {why}")

        if "json" in expect:  # exact equality
            if obj != expect["json"]:
                reasons.append(f"json mismatch: got {str(obj)[:120]} expected {str(expect['json'])[:120]}")

    return (len(reasons) == 0), reasons


# ---------------------------------------------------------------------------
# Task strategies
# ---------------------------------------------------------------------------

def _run_setup(client: httpx.Client, base_url: str, setup: List[Dict[str, Any]]) -> Tuple[bool, List[Dict[str, Any]]]:
    log: List[Dict[str, Any]] = []
    for step in setup or []:
        resp, ms, err = _do_request(client, base_url, step)
        ok = err is None and resp is not None and 200 <= resp.status_code < 400
        log.append(
            {
                "name": step.get("name") or step.get("path"),
                "method": (step.get("method") or "GET").upper(),
                "path": step.get("path"),
                "status": resp.status_code if resp is not None else None,
                "latency_ms": round(ms, 1),
                "ok": ok,
                "error": err,
            }
        )
        if not ok:
            return False, log
    return True, log


def _task_http_assertions(client: httpx.Client, base_url: str, task: Dict[str, Any]) -> TaskResult:
    points = int(task.get("points", 0))
    setup_ok, setup_log = _run_setup(client, base_url, task.get("setup") or [])
    details: Dict[str, Any] = {"setup": setup_log}
    if not setup_ok:
        return TaskResult(
            id=task["id"],
            name=task["name"],
            type=task["type"],
            points=points,
            score=0,
            details={**details, "error": "setup failed"},
        )

    tests: List[Dict[str, Any]] = task.get("tests") or []
    if not tests:
        return TaskResult(id=task["id"], name=task["name"], type=task["type"], points=points, score=0, details=details)

    total_weight = sum(float(t.get("weight", 1.0)) for t in tests)
    earned = 0.0
    test_log: List[Dict[str, Any]] = []
    for test in tests:
        resp, ms, err = _do_request(client, base_url, test)
        ok, reasons = _evaluate(resp, test.get("expect") or {})
        if err:
            ok, reasons = False, [err]
        if ok:
            earned += float(test.get("weight", 1.0))
        test_log.append(
            {
                "name": test.get("name"),
                "method": (test.get("method") or "GET").upper(),
                "path": test.get("path"),
                "status": resp.status_code if resp is not None else None,
                "latency_ms": round(ms, 1),
                "passed": ok,
                "weight": float(test.get("weight", 1.0)),
                "reasons": reasons[:3],
            }
        )

    score = round(points * (earned / total_weight)) if total_weight > 0 else 0
    return TaskResult(
        id=task["id"],
        name=task["name"],
        type=task["type"],
        points=points,
        score=int(score),
        details={
            **details,
            "tests": test_log,
            "earned": round(earned, 3),
            "total_weight": round(total_weight, 3),
        },
    )


def _percentile(sorted_vals: List[float], p: float) -> float:
    if not sorted_vals:
        return 0.0
    if len(sorted_vals) == 1:
        return sorted_vals[0]
    k = (len(sorted_vals) - 1) * p / 100.0
    lo = int(math.floor(k))
    hi = int(math.ceil(k))
    if lo == hi:
        return sorted_vals[lo]
    return sorted_vals[lo] + (sorted_vals[hi] - sorted_vals[lo]) * (k - lo)


def _task_latency_tier(client: httpx.Client, base_url: str, task: Dict[str, Any]) -> TaskResult:
    points = int(task.get("points", 0))
    setup_ok, setup_log = _run_setup(client, base_url, task.get("setup") or [])
    details: Dict[str, Any] = {"setup": setup_log}
    if not setup_ok:
        return TaskResult(id=task["id"], name=task["name"], type=task["type"], points=points, score=0,
                          details={**details, "error": "setup failed"})

    request = task["request"]
    iterations = int(task.get("iterations", 20))
    correctness_points = int(task.get("correctness_points", 0))
    latency_points = int(task.get("latency_points", points - correctness_points))

    # First call: validate correctness.
    first_resp, first_ms, first_err = _do_request(client, base_url, request)
    correctness_ok, reasons = _evaluate(first_resp, task.get("correctness_expect") or {})
    if first_err:
        correctness_ok, reasons = False, [first_err]

    # Remaining iterations: just measure latency.
    latencies: List[float] = [first_ms]
    errors = 0 if first_resp and first_err is None else 1
    for _ in range(iterations - 1):
        resp, ms, err = _do_request(client, base_url, request)
        if err is not None or resp is None or resp.status_code >= 500:
            errors += 1
            continue
        latencies.append(ms)

    latencies.sort()
    p50 = _percentile(latencies, 50)
    p95 = _percentile(latencies, 95)
    p99 = _percentile(latencies, 99)

    correctness_score = correctness_points if correctness_ok else 0

    # Tier: each tier {"max_p95_ms": ..., "points": ...}.
    tiers = task.get("tiers") or []
    latency_score = 0
    matched_tier = None
    if correctness_ok and latencies:
        for tier in sorted(tiers, key=lambda t: t.get("max_p95_ms", float("inf"))):
            if p95 <= float(tier["max_p95_ms"]):
                latency_score = int(tier.get("points", 0))
                matched_tier = tier
                break

    score = correctness_score + latency_score
    return TaskResult(
        id=task["id"],
        name=task["name"],
        type=task["type"],
        points=points,
        score=int(score),
        details={
            **details,
            "iterations": iterations,
            "errors": errors,
            "p50_ms": round(p50, 1),
            "p95_ms": round(p95, 1),
            "p99_ms": round(p99, 1),
            "correctness_ok": correctness_ok,
            "correctness_reasons": reasons[:3],
            "matched_tier": matched_tier,
            "correctness_score": correctness_score,
            "latency_score": latency_score,
        },
    )


def _task_accuracy(client: httpx.Client, base_url: str, task: Dict[str, Any]) -> TaskResult:
    """For each case, send the request, evaluate per-field correctness.

    Score = sum_over_fields( field_points × correct_count(field) / valid_cases )
          + valid_schema_points × valid_cases / total_cases
          + latency_tier_points (optional)
    """
    points = int(task.get("points", 0))
    request_template = task["request"]
    cases: List[Dict[str, Any]] = task.get("cases") or []
    scoring = task.get("scoring") or {}
    field_points: Dict[str, int] = scoring.get("fields") or {}
    valid_schema_points = int(scoring.get("valid_schema", 0))
    schema_required: List[str] = scoring.get("schema_required") or []
    schema_field_specs: Dict[str, Dict[str, Any]] = scoring.get("schema_fields") or {}

    setup_ok, setup_log = _run_setup(client, base_url, task.get("setup") or [])
    details: Dict[str, Any] = {"setup": setup_log}
    if not setup_ok:
        return TaskResult(id=task["id"], name=task["name"], type=task["type"], points=points, score=0,
                          details={**details, "error": "setup failed"})

    case_results: List[Dict[str, Any]] = []
    field_correct: Dict[str, int] = {f: 0 for f in field_points}
    valid_count = 0
    latencies: List[float] = []
    errors = 0

    for case in cases:
        req = dict(request_template)
        req["body"] = case.get("input")
        resp, ms, err = _do_request(client, base_url, req)
        if err is not None or resp is None:
            errors += 1
            case_results.append({
                "case_id": case.get("case_id"),
                "ok": False,
                "error": err,
                "status": resp.status_code if resp is not None else None,
                "latency_ms": round(ms, 1),
            })
            continue
        latencies.append(ms)

        # Try parse JSON.
        try:
            obj = resp.json()
        except (ValueError, json.JSONDecodeError):
            case_results.append({
                "case_id": case.get("case_id"),
                "ok": False,
                "error": "response not JSON",
                "status": resp.status_code,
                "latency_ms": round(ms, 1),
            })
            continue

        # Validate schema: all required fields present + types match.
        schema_ok = (resp.status_code == 200)
        for f in schema_required:
            present, _ = _get_path(obj, f)
            if not present:
                schema_ok = False
                break
        if schema_ok:
            for f, spec in schema_field_specs.items():
                present, val = _get_path(obj, f)
                ok, _ = _check_assertion(present, val, spec)
                if not ok:
                    schema_ok = False
                    break

        per_field: Dict[str, bool] = {}
        if schema_ok:
            valid_count += 1
            expected = case.get("expected") or {}
            for f in field_points:
                present, val = _get_path(obj, f)
                exp_val = expected.get(f)
                ok = False
                if present:
                    if isinstance(exp_val, list):
                        ok = val in exp_val
                    elif isinstance(exp_val, dict) and "in" in exp_val:
                        ok = val in exp_val["in"]
                    elif isinstance(exp_val, dict) and "length_max" in exp_val:
                        try:
                            ok = isinstance(val, str) and len(val) <= int(exp_val["length_max"])
                        except (TypeError, ValueError):
                            ok = False
                    else:
                        ok = val == exp_val
                per_field[f] = ok
                if ok:
                    field_correct[f] += 1
        case_results.append({
            "case_id": case.get("case_id"),
            "schema_ok": schema_ok,
            "fields": per_field,
            "status": resp.status_code,
            "latency_ms": round(ms, 1),
        })

    total = max(1, len(cases))
    schema_score = round(valid_schema_points * valid_count / total)
    field_score = 0
    for f, pts in field_points.items():
        denom = max(1, valid_count)
        field_score += round(pts * field_correct[f] / denom)

    # Optional latency tier.
    latency_score = 0
    matched_tier = None
    tiers = task.get("latency_tiers") or []
    if latencies:
        latencies_sorted = sorted(latencies)
        p95 = _percentile(latencies_sorted, 95)
        for tier in sorted(tiers, key=lambda t: t.get("max_p95_ms", float("inf"))):
            if p95 <= float(tier["max_p95_ms"]):
                latency_score = int(tier.get("points", 0))
                matched_tier = tier
                break

    score = schema_score + field_score + latency_score
    return TaskResult(
        id=task["id"],
        name=task["name"],
        type=task["type"],
        points=points,
        score=int(min(score, points)),  # cap at problem-defined max
        details={
            **details,
            "cases": case_results,
            "valid_count": valid_count,
            "schema_score": schema_score,
            "field_correct": field_correct,
            "field_score": field_score,
            "latency_score": latency_score,
            "matched_tier": matched_tier,
            "errors": errors,
            "p50_ms": round(_percentile(sorted(latencies), 50), 1) if latencies else None,
            "p95_ms": round(_percentile(sorted(latencies), 95), 1) if latencies else None,
        },
    )


def _task_idempotency(client: httpx.Client, base_url: str, task: Dict[str, Any]) -> TaskResult:
    points = int(task.get("points", 0))
    setup_ok, setup_log = _run_setup(client, base_url, task.get("setup") or [])
    details: Dict[str, Any] = {"setup": setup_log}
    if not setup_ok:
        return TaskResult(id=task["id"], name=task["name"], type=task["type"], points=points, score=0,
                          details={**details, "error": "setup failed"})

    req = task["request"]
    id_path = task.get("id_path", "id")
    r1, ms1, e1 = _do_request(client, base_url, req)
    r2, ms2, e2 = _do_request(client, base_url, req)
    if e1 or e2 or r1 is None or r2 is None or r1.status_code >= 400 or r2.status_code >= 400:
        return TaskResult(id=task["id"], name=task["name"], type=task["type"], points=points, score=0,
                          details={**details, "error": "request failure", "status": [getattr(r1, "status_code", None), getattr(r2, "status_code", None)]})
    try:
        j1, j2 = r1.json(), r2.json()
        _, id1 = _get_path(j1, id_path)
        _, id2 = _get_path(j2, id_path)
        ok = id1 is not None and id1 == id2
    except (ValueError, json.JSONDecodeError):
        ok = False
        id1 = id2 = None
    return TaskResult(
        id=task["id"], name=task["name"], type=task["type"], points=points,
        score=points if ok else 0,
        details={**details, "first_id": id1, "second_id": id2, "latency_ms": [round(ms1, 1), round(ms2, 1)]},
    )


_RUNNERS = {
    "http_assertions": _task_http_assertions,
    "latency_tier": _task_latency_tier,
    "accuracy": _task_accuracy,
    "idempotency": _task_idempotency,
}


# ---------------------------------------------------------------------------
# Top-level judge
# ---------------------------------------------------------------------------

def _merge_config(user_cfg: Dict[str, Any]) -> Dict[str, Any]:
    cfg = dict(DEFAULT_CONFIG)
    for k, v in (user_cfg or {}).items():
        cfg[k] = v
    return cfg


def judge(
    *,
    submission_id: int,
    files: Dict[str, str],
    judge_config: Optional[Dict[str, Any]] = None,
) -> HttpJudgeReport:
    started = time.monotonic()
    cfg = _merge_config(judge_config or {})
    metrics: Dict[str, Any] = {"config": {k: v for k, v in cfg.items() if k != "tasks"}}

    if not _docker_available():
        return HttpJudgeReport(
            status="CE", score=0, passed=0, total=0,
            time_ms=int((time.monotonic() - started) * 1000),
            memory_kb=0, error="No docker CLI available on the judge host.",
            metrics=metrics,
        )
    if "Dockerfile" not in files:
        return HttpJudgeReport(
            status="CE", score=0, passed=0, total=0,
            time_ms=int((time.monotonic() - started) * 1000),
            memory_kb=0, error="Submission must contain a Dockerfile at the root.",
            metrics=metrics,
        )

    tasks: List[Dict[str, Any]] = cfg.get("tasks") or []
    max_total = sum(int(t.get("points", 0)) for t in tasks)

    workdir = tempfile.mkdtemp(prefix="vibe-http-")
    tag = f"vibearena/http:{submission_id}-{secrets.token_hex(3)}"
    name = f"vibe-http-{submission_id}-{secrets.token_hex(3)}"

    try:
        try:
            os.chmod(workdir, 0o755)
            _materialise_files(workdir, files)
        except (ValueError, OSError) as exc:
            return HttpJudgeReport(
                status="CE", score=0, passed=0, total=len(tasks),
                time_ms=int((time.monotonic() - started) * 1000),
                memory_kb=0, error=str(exc), metrics=metrics,
            )

        # --- BUILD ---
        b0 = time.monotonic()
        rc, out, err = _run(["docker", "build", "-q", "-t", tag, workdir],
                            timeout=cfg["build_seconds"])
        metrics["build_seconds"] = round(time.monotonic() - b0, 2)
        if rc != 0:
            return HttpJudgeReport(
                status="CE", score=0, passed=0, total=len(tasks),
                time_ms=int((time.monotonic() - started) * 1000),
                memory_kb=0,
                error=f"docker build failed: {(out + err).strip()[-1500:]}",
                metrics=metrics,
            )

        # --- RUN ---
        port = int(cfg["port"])
        run_cmd = [
            "docker", "run", "-d",
            "--name", name,
            "-p", f"127.0.0.1::{port}",
            "--memory", str(cfg["memory_limit"]),
            "--memory-swap", str(cfg["memory_limit"]),
            "--cpus", str(cfg["cpus"]),
            "--pids-limit", str(cfg["pids_limit"]),
            "--security-opt", "no-new-privileges",
            tag,
        ]
        rc, out, err = _run(run_cmd, timeout=20)
        if rc != 0:
            return HttpJudgeReport(
                status="RTE", score=0, passed=0, total=len(tasks),
                time_ms=int((time.monotonic() - started) * 1000),
                memory_kb=0, error=f"docker run failed: {err.strip()[-800:]}",
                metrics=metrics,
            )

        try:
            host_port = _read_assigned_port(name, port)
            if host_port is None:
                return HttpJudgeReport(
                    status="RTE", score=0, passed=0, total=len(tasks),
                    time_ms=int((time.monotonic() - started) * 1000),
                    memory_kb=0, error="Could not determine the container's host port.",
                    metrics=metrics,
                )
            base_url = f"http://127.0.0.1:{host_port}"
            metrics["host_port"] = host_port

            # --- READY ---
            with httpx.Client(timeout=cfg["request_timeout_seconds"]) as client:
                ready_ok, ready_reason = _wait_http_ready(client, base_url, cfg)
                metrics["ready"] = {"ok": ready_ok, "info": ready_reason}
                if not ready_ok:
                    logs_rc, logs_out, logs_err = _run(
                        ["docker", "logs", "--tail", "60", name], timeout=5
                    )
                    tail = (logs_out + logs_err).strip()[-800:]
                    return HttpJudgeReport(
                        status="RTE", score=0, passed=0, total=len(tasks),
                        time_ms=int((time.monotonic() - started) * 1000),
                        memory_kb=0,
                        error=f"service did not become ready ({ready_reason}). logs:\n{tail}",
                        metrics=metrics,
                    )

                # --- TASKS ---
                results: List[TaskResult] = []
                for task in tasks:
                    runner = _RUNNERS.get(task.get("type", ""))
                    if runner is None:
                        results.append(TaskResult(
                            id=task.get("id", "?"), name=task.get("name", "?"),
                            type=str(task.get("type")), points=int(task.get("points", 0)),
                            score=0, details={"error": f"unknown task type {task.get('type')!r}"},
                        ))
                        continue
                    try:
                        r = runner(client, base_url, task)
                    except Exception as exc:  # noqa: BLE001 -- defensive
                        logger.exception("task %s crashed", task.get("id"))
                        r = TaskResult(
                            id=task.get("id", "?"), name=task.get("name", "?"),
                            type=str(task.get("type")), points=int(task.get("points", 0)),
                            score=0, details={"error": f"runner crashed: {exc}"},
                        )
                    results.append(r)

            total_score = sum(r.score for r in results)
            full_marks = sum(1 for r in results if r.score == r.points and r.points > 0)
            metrics["tasks"] = [
                {
                    "id": r.id,
                    "name": r.name,
                    "type": r.type,
                    "points": r.points,
                    "score": r.score,
                    "details": r.details,
                }
                for r in results
            ]
            metrics["max_total"] = max_total
            metrics["score_total"] = int(total_score)

            if total_score >= max_total > 0:
                status = "AC"
            elif total_score > 0:
                status = "WA"
            else:
                status = "WA"

            return HttpJudgeReport(
                status=status, score=int(total_score),
                passed=full_marks, total=len(results),
                time_ms=int((time.monotonic() - started) * 1000),
                memory_kb=0, error=None, metrics=metrics,
            )
        finally:
            _run(["docker", "rm", "-f", name], timeout=10)
    finally:
        _run(["docker", "image", "rm", "-f", tag], timeout=15)
        shutil.rmtree(workdir, ignore_errors=True)
