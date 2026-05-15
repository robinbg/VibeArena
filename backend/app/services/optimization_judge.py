"""Optimization-style judge — drone delivery (capacitated VRP).

Pure score-based: there is no "correct" answer, only better ones. Each
*instance* is generated deterministically from a seed. The judge

  1. builds the stdin describing the instance,
  2. runs the contestant's code in :mod:`sandbox`,
  3. parses M routes from stdout,
  4. *strictly* validates the routes (covers all customers exactly once,
     respects per-drone capacity, ids in range),
  5. computes the total Euclidean distance (depot → c1 → … → cK → depot),
  6. compares against a pre-computed baseline (greedy NN + 2-opt) and awards
     ``score = round(min(cap × max_pts, max_pts × baseline / dist))``.

Per-instance scores sum into the submission's final score. The leaderboard
already does best-of-per-problem with delta accumulation, so each new attempt
can only *raise* the player's contest score.

Stdin format (the contestant reads exactly this):

  N M CAPACITY              # ints
  DX DY                     # depot coordinates (floats)
  X1 Y1 W1                  # customer 1 (floats / int weight)
  ...
  XN YN WN

Stdout format (the contestant prints exactly M lines):

  K c1 c2 ... cK            # K customers, 1-indexed, in visit order
  K c1 c2 ... cK
  ...                       # one line per drone (use "0" for an idle drone)
"""
from __future__ import annotations

import json
import logging
import math
import random
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

from . import sandbox

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Public types
# ---------------------------------------------------------------------------

@dataclass
class InstanceResult:
    name: str
    n: int
    m: int
    capacity: int
    seed: int
    max_points: int
    baseline_distance: float
    contestant_distance: Optional[float]
    score: int
    status: str            # OK | INVALID | RTE | TLE | CE
    error: Optional[str] = None
    time_ms: int = 0
    stderr_tail: str = ""
    drone_loads: List[float] = field(default_factory=list)
    drone_distances: List[float] = field(default_factory=list)


@dataclass
class OptimizationReport:
    status: str           # AC | WA | RTE | TLE | CE
    score: int
    passed: int           # instances with score > 0
    total: int            # instances total
    time_ms: int
    memory_kb: int
    error: Optional[str] = None
    metrics: Dict = field(default_factory=dict)


# ---------------------------------------------------------------------------
# Instance generator + baseline
# ---------------------------------------------------------------------------

Customer = Tuple[float, float, int]  # (x, y, weight)
Instance = Dict[str, object]


def _generate_instance(*, n: int, m: int, capacity: int, seed: int,
                       map_size: float = 100.0,
                       weight_min: int = 1, weight_max: int = 5) -> Instance:
    rng = random.Random(seed)
    depot = (round(map_size / 2, 3), round(map_size / 2, 3))
    customers: List[Customer] = [
        (
            round(rng.uniform(0, map_size), 3),
            round(rng.uniform(0, map_size), 3),
            rng.randint(weight_min, weight_max),
        )
        for _ in range(n)
    ]
    # Sanity: total demand must be ≤ M × capacity, otherwise the instance
    # is infeasible. The seed parameters in the seeder make sure of that.
    return {
        "n": n,
        "m": m,
        "capacity": capacity,
        "depot": depot,
        "customers": customers,
    }


def _stdin_for(instance: Instance) -> str:
    n = instance["n"]; m = instance["m"]; cap = instance["capacity"]
    dx, dy = instance["depot"]  # type: ignore[misc]
    lines = [f"{n} {m} {cap}", f"{dx} {dy}"]
    for x, y, w in instance["customers"]:  # type: ignore[union-attr]
        lines.append(f"{x} {y} {w}")
    return "\n".join(lines) + "\n"


def _euclid(a: Tuple[float, float], b: Tuple[float, float]) -> float:
    return math.hypot(a[0] - b[0], a[1] - b[1])


def _route_distance(route: List[int], depot: Tuple[float, float],
                    customers: List[Customer]) -> float:
    if not route:
        return 0.0
    d = _euclid(depot, customers[route[0] - 1][:2])
    for i in range(1, len(route)):
        d += _euclid(customers[route[i - 1] - 1][:2], customers[route[i] - 1][:2])
    d += _euclid(customers[route[-1] - 1][:2], depot)
    return d


def _two_opt(route: List[int], depot: Tuple[float, float],
             customers: List[Customer], max_passes: int = 4) -> List[int]:
    """In-place 2-opt improvement on a single route."""
    if len(route) < 4:
        return route
    improved = True
    passes = 0
    best_d = _route_distance(route, depot, customers)
    while improved and passes < max_passes:
        improved = False
        passes += 1
        for i in range(len(route) - 1):
            for k in range(i + 1, len(route)):
                new_route = route[:i] + list(reversed(route[i:k + 1])) + route[k + 1:]
                new_d = _route_distance(new_route, depot, customers)
                if new_d + 1e-9 < best_d:
                    route = new_route
                    best_d = new_d
                    improved = True
    return route


def _greedy_baseline(instance: Instance) -> Tuple[float, List[List[int]]]:
    """Nearest-neighbour with capacity, then 2-opt per route. Returns
    (total_distance, routes). Used to compute each instance's baseline."""
    n: int = instance["n"]            # type: ignore[assignment]
    m: int = instance["m"]            # type: ignore[assignment]
    cap: int = instance["capacity"]   # type: ignore[assignment]
    depot = instance["depot"]         # type: ignore[assignment]
    customers: List[Customer] = instance["customers"]  # type: ignore[assignment]

    unvisited = set(range(1, n + 1))
    routes: List[List[int]] = []
    for _ in range(m):
        if not unvisited:
            routes.append([])
            continue
        route: List[int] = []
        load = 0
        cur = depot
        while True:
            best, best_d = None, math.inf
            for cid in unvisited:
                w = customers[cid - 1][2]
                if load + w > cap:
                    continue
                d = _euclid(cur, customers[cid - 1][:2])
                if d < best_d:
                    best, best_d = cid, d
            if best is None:
                break
            route.append(best)
            load += customers[best - 1][2]
            cur = customers[best - 1][:2]
            unvisited.discard(best)
        route = _two_opt(route, depot, customers)
        routes.append(route)

    if unvisited:  # fallback: dump leftover into last drone (will likely overload)
        routes[-1].extend(sorted(unvisited))

    total = sum(_route_distance(r, depot, customers) for r in routes)
    return total, routes


# ---------------------------------------------------------------------------
# Output parsing + validation
# ---------------------------------------------------------------------------

def _parse_routes(stdout: str, m: int) -> Tuple[Optional[List[List[int]]], Optional[str]]:
    lines = [line.strip() for line in stdout.strip().splitlines() if line.strip()]
    if len(lines) < m:
        return None, f"expected {m} route lines, got {len(lines)}"
    routes: List[List[int]] = []
    for idx, line in enumerate(lines[:m]):
        try:
            tokens = [int(t) for t in line.split()]
        except ValueError:
            return None, f"line {idx + 1}: non-integer token in {line!r}"
        if not tokens:
            return None, f"line {idx + 1}: empty"
        k, rest = tokens[0], tokens[1:]
        if k < 0:
            return None, f"line {idx + 1}: K must be ≥ 0, got {k}"
        if len(rest) != k:
            return None, f"line {idx + 1}: declared K={k} but {len(rest)} ids follow"
        routes.append(rest)
    return routes, None


def _validate(routes: List[List[int]], instance: Instance) -> Optional[str]:
    n: int = instance["n"]            # type: ignore[assignment]
    cap: int = instance["capacity"]   # type: ignore[assignment]
    customers: List[Customer] = instance["customers"]  # type: ignore[assignment]

    seen: Dict[int, int] = {}
    for d_idx, route in enumerate(routes, start=1):
        load = 0
        for cid in route:
            if cid < 1 or cid > n:
                return f"drone {d_idx}: customer id {cid} out of range [1,{n}]"
            if cid in seen:
                return f"customer {cid} visited by drone {d_idx} and {seen[cid]}"
            seen[cid] = d_idx
            load += customers[cid - 1][2]
        if load > cap:
            return f"drone {d_idx}: load {load} > capacity {cap}"
    missing = sorted(set(range(1, n + 1)) - set(seen))
    if missing:
        head = missing[:5]
        more = "..." if len(missing) > 5 else ""
        return f"missed {len(missing)} customers (first: {head}{more})"
    return None


# ---------------------------------------------------------------------------
# Per-instance scoring
# ---------------------------------------------------------------------------

DEFAULT_BONUS_CAP = 1.5  # full marks at baseline; up to 1.5× for crushing it


def _score_instance(instance_spec: Dict, code: str, language: str,
                    bonus_cap: float = DEFAULT_BONUS_CAP) -> InstanceResult:
    name = str(instance_spec.get("name", f"n{instance_spec.get('n')}-m{instance_spec.get('m')}"))
    n = int(instance_spec["n"])
    m = int(instance_spec["m"])
    capacity = int(instance_spec["capacity"])
    seed = int(instance_spec["seed"])
    max_points = int(instance_spec.get("max_points", 100))
    time_limit_ms = int(instance_spec.get("time_limit_ms", 10_000))

    instance = _generate_instance(n=n, m=m, capacity=capacity, seed=seed)
    depot = instance["depot"]; customers = instance["customers"]  # type: ignore[assignment]
    baseline, _baseline_routes = _greedy_baseline(instance)

    stdin = _stdin_for(instance)
    timeout_s = max(2, math.ceil(time_limit_ms / 1000) + 2)
    res = sandbox.run_program(
        code=code, language=language, stdin=stdin, timeout_seconds=timeout_s,
    )

    base = InstanceResult(
        name=name, n=n, m=m, capacity=capacity, seed=seed,
        max_points=max_points, baseline_distance=round(baseline, 3),
        contestant_distance=None, score=0, status="OK",
        time_ms=res.time_ms, stderr_tail=(res.stderr or "")[-300:],
    )

    if res.status == "TLE":
        base.status = "TLE"; base.error = "time limit exceeded"
        return base
    if res.status == "RTE":
        base.status = "RTE"; base.error = "runtime error"
        return base
    if res.status == "CE":
        base.status = "CE"; base.error = res.stderr
        return base

    routes, parse_err = _parse_routes(res.stdout, m)
    if routes is None:
        base.status = "INVALID"; base.error = f"parse error: {parse_err}"
        return base

    invalid = _validate(routes, instance)
    if invalid is not None:
        base.status = "INVALID"; base.error = invalid
        return base

    distance = sum(_route_distance(r, depot, customers) for r in routes)
    loads = [sum(customers[c - 1][2] for c in r) for r in routes]
    per_route_d = [round(_route_distance(r, depot, customers), 3) for r in routes]

    if distance <= 0 or baseline <= 0:
        ratio = 0.0
    else:
        ratio = baseline / distance

    raw = max_points * ratio
    capped = min(max_points * bonus_cap, raw)
    base.contestant_distance = round(distance, 3)
    base.drone_loads = [float(x) for x in loads]
    base.drone_distances = per_route_d
    base.score = int(round(capped))
    base.status = "OK"
    return base


# ---------------------------------------------------------------------------
# Top-level judge
# ---------------------------------------------------------------------------

def judge(*, code: str, language: str, judge_config: Dict) -> OptimizationReport:
    cfg = judge_config or {}
    instances = cfg.get("instances") or []
    bonus_cap = float(cfg.get("bonus_cap", DEFAULT_BONUS_CAP))
    if not instances:
        return OptimizationReport(
            status="CE", score=0, passed=0, total=0, time_ms=0, memory_kb=0,
            error="no instances configured", metrics={"config": cfg},
        )

    results: List[InstanceResult] = []
    total_time = 0
    for spec in instances:
        try:
            r = _score_instance(spec, code, language, bonus_cap=bonus_cap)
        except Exception as exc:  # noqa: BLE001 -- defensive
            logger.exception("optimization instance crashed")
            r = InstanceResult(
                name=str(spec.get("name", "?")),
                n=int(spec.get("n", 0)), m=int(spec.get("m", 0)),
                capacity=int(spec.get("capacity", 0)), seed=int(spec.get("seed", 0)),
                max_points=int(spec.get("max_points", 0)),
                baseline_distance=0.0, contestant_distance=None,
                score=0, status="CE", error=f"runner crashed: {exc}",
            )
        total_time += r.time_ms
        results.append(r)

    score_total = sum(r.score for r in results)
    max_total = sum(r.max_points for r in results)
    passed = sum(1 for r in results if r.score > 0)

    if all(r.status == "OK" and r.score >= r.max_points for r in results):
        status = "AC"
    elif passed == 0:
        # Pick the most-common failure mode for a friendlier headline.
        modes = [r.status for r in results if r.status != "OK"]
        status = modes[0] if modes else "WA"
    else:
        status = "WA"

    return OptimizationReport(
        status=status, score=score_total, passed=passed, total=len(results),
        time_ms=total_time, memory_kb=0, error=None,
        metrics={
            "max_total": max_total,
            "score_total": score_total,
            "bonus_cap": bonus_cap,
            "instances": [
                {
                    "name": r.name,
                    "n": r.n, "m": r.m, "capacity": r.capacity, "seed": r.seed,
                    "max_points": r.max_points,
                    "baseline_distance": r.baseline_distance,
                    "contestant_distance": r.contestant_distance,
                    "improvement_pct": (
                        round((r.baseline_distance - r.contestant_distance) /
                              r.baseline_distance * 100, 2)
                        if r.contestant_distance and r.baseline_distance else None
                    ),
                    "score": r.score,
                    "status": r.status,
                    "error": r.error,
                    "time_ms": r.time_ms,
                    "drone_loads": r.drone_loads,
                    "drone_distances": r.drone_distances,
                    "stderr_tail": r.stderr_tail,
                }
                for r in results
            ],
        },
    )


def report_to_dict(rep: OptimizationReport) -> dict:
    return {
        "status": rep.status, "score": rep.score,
        "passed": rep.passed, "total": rep.total,
        "time_ms": rep.time_ms, "memory_kb": rep.memory_kb,
        "error": rep.error, "metrics": rep.metrics,
    }


def report_to_json(rep: OptimizationReport) -> str:
    return json.dumps(report_to_dict(rep), ensure_ascii=False)
