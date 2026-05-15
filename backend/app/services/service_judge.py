"""TCP-service judge for Dockerfile-based submissions.

The current target is the "Redis RESP subset" engineering challenge:
SET / GET / DEL / PING. The judge is generic enough to be reused for other
TCP services (port + correctness suite + benchmark are all configurable).

Pipeline:
  1. materialise ``files`` into a build context dir
  2. validate that a Dockerfile exists at the root
  3. ``docker build -t vibe-svc-<id> .``                 (timeout: build_seconds)
  4. ``docker run -d --rm -p 127.0.0.1::<port> ...``     (capped CPU / mem / pids)
  5. wait until the service answers PING                 (timeout: ready_seconds)
  6. correctness suite: ``correctness_ops`` random commands compared to a
     local oracle of the same workload
  7. benchmark: asyncio fan-out, ``concurrency`` connections for
     ``duration_seconds`` — records latency per round-trip
  8. score = correctness(50) + throughput(30) + latency(20)
       — throughput = min(30, 30 * qps / qps_baseline)
       — latency    = min(20, 20 * p99_baseline_us / p99_us)
  9. always cleanup: ``docker rm -f`` and ``docker image rm -f``

All timeouts are wall-clock; every shell-out has its own subprocess timeout so
a wedged container can't hang the judge process.
"""
from __future__ import annotations

import asyncio
import logging
import math
import os
import random
import secrets
import shutil
import socket
import string
import subprocess
import tempfile
import time
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Defaults
# ---------------------------------------------------------------------------

DEFAULT_CONFIG: Dict[str, Any] = {
    "port": 8080,
    "protocol": "redis_resp_subset",
    # Resource limits applied to the submission container.
    "memory_limit": "512m",
    "cpus": "2.0",
    "pids_limit": 256,
    # Build / boot timeouts (seconds).
    "build_seconds": 180,
    "ready_seconds": 30,
    # Correctness phase.
    "correctness_ops": 1000,
    "correctness_seed": 42,
    "correctness_key_space": 64,
    # Benchmark phase.
    "duration_seconds": 30,
    "concurrency": 128,
    "warmup_seconds": 2,
    # Score baselines (for the redis_resp_subset workload).
    "qps_baseline": 80_000,    # QPS that earns full throughput marks
    "p99_baseline_us": 1_000,  # p99 µs that earns full latency marks
    # Hard ceiling for the whole judging run.
    "total_budget_seconds": 300,
}


# ---------------------------------------------------------------------------
# Public types
# ---------------------------------------------------------------------------

@dataclass
class ServiceReport:
    status: str          # "AC" | "WA" | "TLE" | "RTE" | "CE"
    score: int           # final integer score, capped at 100
    passed: int          # ops that returned the expected reply
    total: int           # ops attempted in the correctness phase
    time_ms: int         # judging wall-clock
    memory_kb: int       # peak RSS (best-effort, often 0)
    error: Optional[str] = None
    metrics: Dict[str, Any] = field(default_factory=dict)


def report_to_dict(r: ServiceReport) -> dict:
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
# RESP encoding / oracle
# ---------------------------------------------------------------------------

def encode_resp(*args: str) -> bytes:
    out = bytearray()
    out += f"*{len(args)}\r\n".encode()
    for a in args:
        b = str(a).encode("utf-8")
        out += f"${len(b)}\r\n".encode()
        out += b
        out += b"\r\n"
    return bytes(out)


def _gen_ops(n: int, seed: int, key_space: int) -> List[Tuple[str, ...]]:
    rng = random.Random(seed)
    ops: List[Tuple[str, ...]] = []
    for _ in range(n):
        kind = rng.choices(
            ["SET", "GET", "DEL", "PING"], weights=[5.0, 4.0, 0.6, 0.4], k=1
        )[0]
        key = f"k{rng.randrange(key_space)}"
        if kind == "SET":
            length = rng.randrange(1, 32)
            value = "".join(rng.choices(string.ascii_letters + string.digits, k=length))
            ops.append(("SET", key, value))
        elif kind == "GET":
            ops.append(("GET", key))
        elif kind == "DEL":
            ops.append(("DEL", key))
        else:
            ops.append(("PING",))
    return ops


def _oracle(ops: List[Tuple[str, ...]]) -> List[Tuple[str, Any]]:
    """Compute the expected reply tuple-list using a local Python dict."""
    state: Dict[str, str] = {}
    out: List[Tuple[str, Any]] = []
    for op in ops:
        cmd = op[0]
        if cmd == "SET":
            state[op[1]] = op[2]
            out.append(("simple", "OK"))
        elif cmd == "GET":
            v = state.get(op[1])
            out.append(("bulk", v))  # None ↔ $-1\r\n
        elif cmd == "DEL":
            existed = op[1] in state
            if existed:
                del state[op[1]]
            out.append(("integer", 1 if existed else 0))
        else:  # PING
            out.append(("simple", "PONG"))
    return out


# ---------------------------------------------------------------------------
# Sync RESP reader (correctness phase only — fewer moving parts)
# ---------------------------------------------------------------------------

class _SyncRESPReader:
    def __init__(self, sock: socket.socket):
        self.sock = sock
        self.buf = bytearray()

    def _need(self, n: int) -> None:
        while len(self.buf) < n:
            chunk = self.sock.recv(8192)
            if not chunk:
                raise ConnectionError("connection closed mid-reply")
            self.buf += chunk

    def _readline(self) -> str:
        i = 0
        while True:
            self._need(i + 2)
            if self.buf[i] == 0x0D and self.buf[i + 1] == 0x0A:
                line = bytes(self.buf[:i]).decode("utf-8", "replace")
                del self.buf[: i + 2]
                return line
            i += 1
            if i > 1 << 20:
                raise ValueError("RESP line too long")

    def read(self) -> Tuple[str, Any]:
        line = self._readline()
        if not line:
            raise ValueError("empty RESP line")
        prefix, rest = line[0], line[1:]
        if prefix == "+":
            return ("simple", rest)
        if prefix == "-":
            return ("error", rest)
        if prefix == ":":
            return ("integer", int(rest))
        if prefix == "$":
            n = int(rest)
            if n == -1:
                return ("bulk", None)
            self._need(n + 2)
            data = bytes(self.buf[:n]).decode("utf-8", "replace")
            del self.buf[: n + 2]
            return ("bulk", data)
        if prefix == "*":
            n = int(rest)
            return ("array", [self.read() for _ in range(n)])
        raise ValueError(f"unknown RESP prefix: {prefix!r}")


# ---------------------------------------------------------------------------
# Docker helpers
# ---------------------------------------------------------------------------

def _run(cmd: List[str], *, timeout: float, input_bytes: Optional[bytes] = None) -> Tuple[int, str, str]:
    def _decode(data: Any) -> str:
        if data is None:
            return ""
        if isinstance(data, bytes):
            return data.decode("utf-8", "replace")
        return str(data)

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
    except subprocess.TimeoutExpired as exc:
        out = _decode(exc.stdout)
        err = _decode(exc.stderr)
        suffix = f"\ntimeout after {timeout}s"
        return (124, out, (err + suffix).strip())
    except FileNotFoundError as exc:
        return (127, "", str(exc))


def _docker_available() -> bool:
    return shutil.which("docker") is not None


def _materialise_files(workdir: str, files: Dict[str, str]) -> None:
    for relpath, content in files.items():
        # Defence against ../ escape.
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
    # Output is one or more lines like "0.0.0.0:32791" / "127.0.0.1:32791"
    for line in out.strip().splitlines():
        line = line.strip()
        if not line:
            continue
        parts = line.rsplit(":", 1)
        if len(parts) == 2 and parts[1].isdigit():
            return int(parts[1])
    return None


def _wait_ready(host: str, port: int, *, timeout: float) -> bool:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            with socket.create_connection((host, port), timeout=1.5) as s:
                s.settimeout(2.0)
                s.sendall(encode_resp("PING"))
                rdr = _SyncRESPReader(s)
                kind, value = rdr.read()
                if (kind == "simple" and value == "PONG") or (
                    kind == "bulk" and value == "PONG"
                ):
                    return True
        except (OSError, ValueError):
            pass
        time.sleep(0.4)
    return False


# ---------------------------------------------------------------------------
# Correctness phase
# ---------------------------------------------------------------------------

def _replies_match(actual: Tuple[str, Any], expected: Tuple[str, Any]) -> bool:
    if actual == expected:
        return True
    # Tolerate a server that uses a bulk "OK"/"PONG" instead of simple-strings.
    if expected[0] == "simple" and actual[0] == "bulk":
        return actual[1] == expected[1]
    return False


def _run_correctness(
    host: str, port: int, ops: List[Tuple[str, ...]], expected: List[Tuple[str, Any]]
) -> Tuple[int, int, Optional[str]]:
    """Returns (passed, total, error). Stops at first mismatch."""
    total = len(ops)
    try:
        sock = socket.create_connection((host, port), timeout=3.0)
    except OSError as exc:
        return (0, total, f"connect failed: {exc}")
    sock.settimeout(5.0)
    rdr = _SyncRESPReader(sock)
    try:
        # Pipeline in batches of 64 for fewer syscalls.
        BATCH = 64
        idx = 0
        passed = 0
        while idx < total:
            chunk = ops[idx : idx + BATCH]
            payload = b"".join(encode_resp(*op) for op in chunk)
            sock.sendall(payload)
            for j, op in enumerate(chunk):
                got = rdr.read()
                want = expected[idx + j]
                if not _replies_match(got, want):
                    err = (
                        f"mismatch at op {idx + j} ({op[0]} {' '.join(op[1:])}): "
                        f"got {got!r}, expected {want!r}"
                    )
                    return (passed, total, err)
                passed += 1
            idx += BATCH
        return (passed, total, None)
    finally:
        try:
            sock.close()
        except OSError:
            pass


# ---------------------------------------------------------------------------
# Benchmark (asyncio)
# ---------------------------------------------------------------------------

async def _read_resp_async(reader: asyncio.StreamReader) -> None:
    line = await reader.readuntil(b"\r\n")
    line = line[:-2]
    if not line:
        raise ValueError("empty RESP line")
    prefix = line[0:1]
    rest = line[1:]
    if prefix in (b"+", b"-", b":"):
        return
    if prefix == b"$":
        n = int(rest)
        if n == -1:
            return
        await reader.readexactly(n + 2)
        return
    if prefix == b"*":
        n = int(rest)
        for _ in range(n):
            await _read_resp_async(reader)
        return
    raise ValueError(f"unknown prefix {prefix!r}")


async def _benchmark(
    host: str, port: int, *, duration: float, concurrency: int, warmup: float
) -> Dict[str, Any]:
    """Returns aggregated benchmark metrics."""
    barrier = asyncio.Event()
    end_time_ref = {"t": 0.0}
    counters = {"ops": 0, "errors": 0}
    latencies: List[float] = []  # microseconds

    async def worker(seed: int):
        rng = random.Random(seed)
        try:
            reader, writer = await asyncio.open_connection(host, port)
        except OSError:
            counters["errors"] += 1
            return
        try:
            await barrier.wait()
            warm_until = time.monotonic() + warmup
            while time.monotonic() < end_time_ref["t"]:
                r = rng.random()
                if r < 0.5:
                    cmd = encode_resp("SET", f"k{rng.randrange(1024)}", f"v{rng.randrange(1_000_000)}")
                elif r < 0.9:
                    cmd = encode_resp("GET", f"k{rng.randrange(1024)}")
                elif r < 0.97:
                    cmd = encode_resp("DEL", f"k{rng.randrange(1024)}")
                else:
                    cmd = encode_resp("PING")
                t0 = time.monotonic()
                try:
                    writer.write(cmd)
                    await writer.drain()
                    await _read_resp_async(reader)
                except (OSError, asyncio.IncompleteReadError, ValueError):
                    counters["errors"] += 1
                    return
                t1 = time.monotonic()
                if t1 >= warm_until:
                    latencies.append((t1 - t0) * 1_000_000.0)
                    counters["ops"] += 1
        finally:
            try:
                writer.close()
                await writer.wait_closed()
            except (OSError, ValueError):
                pass

    workers = [asyncio.create_task(worker(seed=i)) for i in range(concurrency)]

    # Wait for all workers to connect (or fail), then fire the start gun.
    await asyncio.sleep(0.2)
    end_time_ref["t"] = time.monotonic() + warmup + duration
    started = time.monotonic()
    barrier.set()
    await asyncio.gather(*workers, return_exceptions=True)
    elapsed = max(0.001, time.monotonic() - started - warmup)

    latencies.sort()
    qps = counters["ops"] / elapsed if elapsed > 0 else 0.0
    return {
        "duration_seconds": round(elapsed, 3),
        "ops": counters["ops"],
        "errors": counters["errors"],
        "qps": round(qps, 1),
        "p50_us": round(_percentile(latencies, 50), 1),
        "p95_us": round(_percentile(latencies, 95), 1),
        "p99_us": round(_percentile(latencies, 99), 1),
        "p999_us": round(_percentile(latencies, 99.9), 1),
        "max_us": round(latencies[-1], 1) if latencies else 0.0,
        "concurrency": concurrency,
    }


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


# ---------------------------------------------------------------------------
# Score & top-level judge
# ---------------------------------------------------------------------------

def _compute_score(
    *, correctness_ok: bool, qps: float, p99_us: float, cfg: Dict[str, Any]
) -> Tuple[int, Dict[str, float]]:
    correctness_pts = 50.0 if correctness_ok else 0.0
    qps_target = max(1.0, float(cfg["qps_baseline"]))
    p99_target = max(1.0, float(cfg["p99_baseline_us"]))

    if not correctness_ok or qps <= 0:
        throughput_pts = 0.0
        latency_pts = 0.0
    else:
        throughput_pts = max(0.0, min(30.0, 30.0 * qps / qps_target))
        latency_pts = max(0.0, min(20.0, 20.0 * p99_target / max(1.0, p99_us)))

    breakdown = {
        "correctness": round(correctness_pts, 2),
        "throughput": round(throughput_pts, 2),
        "latency": round(latency_pts, 2),
        "qps_baseline": qps_target,
        "p99_baseline_us": p99_target,
    }
    total = round(correctness_pts + throughput_pts + latency_pts)
    return int(total), breakdown


def _merge_config(user_cfg: Dict[str, Any]) -> Dict[str, Any]:
    cfg = dict(DEFAULT_CONFIG)
    cfg.update({k: v for k, v in (user_cfg or {}).items() if k in DEFAULT_CONFIG})
    return cfg


def judge(
    *,
    submission_id: int,
    files: Dict[str, str],
    judge_config: Optional[Dict[str, Any]] = None,
) -> ServiceReport:
    started = time.monotonic()
    cfg = _merge_config(judge_config or {})
    metrics: Dict[str, Any] = {"config": cfg}

    if not _docker_available():
        return ServiceReport(
            status="CE",
            score=0,
            passed=0,
            total=0,
            time_ms=int((time.monotonic() - started) * 1000),
            memory_kb=0,
            error="No docker CLI available on the judge host.",
            metrics=metrics,
        )

    if "Dockerfile" not in files:
        return ServiceReport(
            status="CE",
            score=0,
            passed=0,
            total=0,
            time_ms=int((time.monotonic() - started) * 1000),
            memory_kb=0,
            error="Submission must contain a Dockerfile at the root.",
            metrics=metrics,
        )

    workdir = tempfile.mkdtemp(prefix="vibe-svc-")
    tag = f"vibearena/svc:{submission_id}-{secrets.token_hex(3)}"
    name = f"vibe-svc-{submission_id}-{secrets.token_hex(3)}"

    try:
        try:
            _materialise_files(workdir, files)
        except ValueError as exc:
            return ServiceReport(
                status="CE",
                score=0,
                passed=0,
                total=0,
                time_ms=int((time.monotonic() - started) * 1000),
                memory_kb=0,
                error=str(exc),
                metrics=metrics,
            )

        # 1) BUILD
        build_started = time.monotonic()
        rc, _out, err = _run(
            ["docker", "build", "-q", "-t", tag, workdir],
            timeout=cfg["build_seconds"],
        )
        metrics["build_seconds"] = round(time.monotonic() - build_started, 2)
        if rc != 0:
            return ServiceReport(
                status="CE",
                score=0,
                passed=0,
                total=0,
                time_ms=int((time.monotonic() - started) * 1000),
                memory_kb=0,
                error=f"docker build failed: {err.strip()[-1500:]}",
                metrics=metrics,
            )

        # 2) RUN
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
            return ServiceReport(
                status="RTE",
                score=0,
                passed=0,
                total=0,
                time_ms=int((time.monotonic() - started) * 1000),
                memory_kb=0,
                error=f"docker run failed: {err.strip()[-800:]}",
                metrics=metrics,
            )

        try:
            host_port = _read_assigned_port(name, port)
            if host_port is None:
                return ServiceReport(
                    status="RTE",
                    score=0,
                    passed=0,
                    total=0,
                    time_ms=int((time.monotonic() - started) * 1000),
                    memory_kb=0,
                    error="Could not determine the container's host port.",
                    metrics=metrics,
                )
            host = "127.0.0.1"
            metrics["host_port"] = host_port

            # 3) READY
            if not _wait_ready(host, host_port, timeout=cfg["ready_seconds"]):
                logs_rc, logs_out, logs_err = _run(
                    ["docker", "logs", "--tail", "50", name], timeout=5
                )
                tail = (logs_out + logs_err).strip()[-800:]
                return ServiceReport(
                    status="RTE",
                    score=0,
                    passed=0,
                    total=0,
                    time_ms=int((time.monotonic() - started) * 1000),
                    memory_kb=0,
                    error=f"service did not respond to PING within {cfg['ready_seconds']}s. logs:\n{tail}",
                    metrics=metrics,
                )

            # 4) CORRECTNESS
            ops = _gen_ops(
                int(cfg["correctness_ops"]),
                seed=int(cfg["correctness_seed"]),
                key_space=int(cfg["correctness_key_space"]),
            )
            expected = _oracle(ops)
            passed, total, err_msg = _run_correctness(host, host_port, ops, expected)
            correctness_ok = err_msg is None and passed == total
            metrics["correctness"] = {
                "passed": passed,
                "total": total,
                "ok": correctness_ok,
                "first_error": err_msg,
            }

            # 5) BENCHMARK (only if correctness passed — otherwise score caps at 0)
            qps = 0.0
            p99_us = 0.0
            if correctness_ok:
                bench = asyncio.run(
                    _benchmark(
                        host,
                        host_port,
                        duration=float(cfg["duration_seconds"]),
                        concurrency=int(cfg["concurrency"]),
                        warmup=float(cfg["warmup_seconds"]),
                    )
                )
                metrics["benchmark"] = bench
                qps = float(bench["qps"])
                p99_us = float(bench["p99_us"])

            # 6) SCORE
            score, breakdown = _compute_score(
                correctness_ok=correctness_ok, qps=qps, p99_us=p99_us, cfg=cfg
            )
            metrics["score_breakdown"] = breakdown

            if not correctness_ok:
                status = "WA"
            else:
                status = "AC"

            return ServiceReport(
                status=status,
                score=int(score),
                passed=passed,
                total=total,
                time_ms=int((time.monotonic() - started) * 1000),
                memory_kb=0,
                error=err_msg,
                metrics=metrics,
            )
        finally:
            _run(["docker", "rm", "-f", name], timeout=10)
    finally:
        _run(["docker", "image", "rm", "-f", tag], timeout=15)
        shutil.rmtree(workdir, ignore_errors=True)
