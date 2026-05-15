"""Docker-based multi-language code sandbox.

Hard isolation per run:
  * memory cap   (--memory)
  * cpu cap      (--cpus)
  * no network   (--network none)
  * read-only fs (--read-only) with a small writable /tmp
  * non-root     (--user 65534:65534)
  * no new privs (--security-opt no-new-privileges)
  * pids limited (--pids-limit)
  * timeout      (host-side wall clock)

For compiled languages we run the compiler once on a writable copy of the
work directory (still --network none, still uid 65534), capture stderr if
it fails (-> CE), then run each test case against the produced binary
with the directory mounted read-only.

Per language we declare a ``LangSpec`` describing the canonical source
filename, optional compile argv, run argv, and an optional image override
(used by the ML sandbox).
"""
from __future__ import annotations

import json
import logging
import os
import re
import shutil
import subprocess
import tempfile
import time
import uuid
from dataclasses import dataclass, field
from threading import Lock
from typing import Dict, List, Optional, Tuple

from ..config import get_settings

logger = logging.getLogger(__name__)
_settings = get_settings()


# ---------------------------------------------------------------------------
# Public types
# ---------------------------------------------------------------------------

@dataclass
class TestResult:
    passed: bool
    status: str  # AC | WA | TLE | RTE
    time_ms: int
    memory_kb: int
    stdout: str
    stderr: str


@dataclass
class JudgeReport:
    status: str  # AC | WA | TLE | RTE | CE
    score: int
    passed: int
    total: int
    time_ms: int
    memory_kb: int
    error: str | None
    cases: List[TestResult]


# ---------------------------------------------------------------------------
# Language registry
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class LangSpec:
    canonical: str                       # e.g. "cpp", "python"
    aliases: Tuple[str, ...]             # alternative names accepted on the wire
    main_filename: str                   # how we write the user's source
    run_argv: Tuple[str, ...]            # argv used to run the program
    compile_argv: Optional[Tuple[str, ...]] = None  # argv used once before run
    compile_timeout_seconds: int = 30    # wallclock budget for compile
    image: Optional[str] = None          # override settings.sandbox_image
    extra_env: Dict[str, str] = field(default_factory=dict)
    # Optional pre-write hook: gets the user's code + workdir, returns the
    # path written. Used e.g. for Moonbit which needs a tiny module skeleton,
    # or Java where we sniff the public class name.
    prepare: Optional[str] = None        # name of helper in this module


_LANGS: Tuple[LangSpec, ...] = (
    # ----- interpreted -----------------------------------------------------
    LangSpec(
        canonical="python",
        aliases=("py", "python3", "python3.11"),
        main_filename="main.py",
        run_argv=("python3", "main.py"),
    ),
    LangSpec(
        canonical="pypy",
        aliases=("pypy3",),
        main_filename="main.py",
        run_argv=("pypy3", "main.py"),
    ),
    LangSpec(
        canonical="javascript",
        aliases=("js", "node", "nodejs"),
        main_filename="main.js",
        run_argv=("node", "main.js"),
    ),
    LangSpec(
        canonical="typescript",
        aliases=("ts",),
        main_filename="main.ts",
        run_argv=("tsx", "main.ts"),
    ),
    # ----- compile + run ---------------------------------------------------
    LangSpec(
        canonical="cpp",
        aliases=("c++", "cxx", "g++", "gpp"),
        main_filename="main.cpp",
        compile_argv=("g++", "-O2", "-std=c++17", "-pipe", "main.cpp", "-o", "main"),
        run_argv=("./main",),
    ),
    LangSpec(
        canonical="c",
        aliases=("gcc",),
        main_filename="main.c",
        compile_argv=("gcc", "-O2", "-std=c11", "-pipe", "main.c", "-o", "main", "-lm"),
        run_argv=("./main",),
    ),
    LangSpec(
        canonical="java",
        aliases=("java17",),
        main_filename="Main.java",
        compile_argv=("javac", "Main.java"),
        run_argv=("java", "-Xss64m", "Main"),
        prepare="prepare_java",
    ),
    LangSpec(
        canonical="rust",
        aliases=("rs",),
        main_filename="main.rs",
        compile_argv=("rustc", "-O", "main.rs", "-o", "main"),
        run_argv=("./main",),
    ),
    LangSpec(
        canonical="go",
        aliases=("golang",),
        main_filename="main.go",
        # `go build` is faster than `go run` because it doesn't re-link per case.
        compile_argv=("go", "build", "-o", "main", "main.go"),
        run_argv=("./main",),
    ),
    LangSpec(
        canonical="pascal",
        aliases=("pas", "fpc"),
        main_filename="main.pas",
        compile_argv=("fpc", "-O2", "-omain", "main.pas"),
        run_argv=("./main",),
    ),
    LangSpec(
        canonical="moonbit",
        aliases=("mbt", "moon"),
        main_filename="main/main.mbt",
        # `moon build` emits a native executable at the path below; we invoke it
        # directly at run-time so the mount can stay read-only (`moon run` would
        # try to grab .moon-lock and fail on a RO fs).
        compile_argv=("moon", "build", "--target", "native"),
        run_argv=("./_build/native/debug/build/main/main.exe",),
        compile_timeout_seconds=45,
        prepare="prepare_moonbit",
    ),
    LangSpec(
        canonical="cangjie",
        aliases=("cj",),
        main_filename="main.cj",
        compile_argv=("cjc", "main.cj", "-o", "main"),
        run_argv=("./main",),
    ),
)


_LANG_BY_ALIAS: Dict[str, LangSpec] = {}
for _spec in _LANGS:
    for _alias in (_spec.canonical, *_spec.aliases):
        _LANG_BY_ALIAS[_alias.lower()] = _spec


def supported_languages() -> list[str]:
    """Canonical names only — what the API surfaces to the frontend."""
    return [s.canonical for s in _LANGS]


def language_aliases() -> dict[str, str]:
    """Map from accepted alias -> canonical name (useful for debugging)."""
    return {alias: spec.canonical for alias, spec in _LANG_BY_ALIAS.items()}


# Cache: ``(monotonic_ts, mapping canonical -> True if binary exists in image)``.
_IMAGE_PROBE_CACHE: Optional[Tuple[float, Dict[str, bool]]] = None
_IMAGE_PROBE_LOCK = Lock()


def probe_image_tool_availability(*, ttl_seconds: float = 120.0) -> Optional[Dict[str, bool]]:
    """Detect which language toolchains exist inside ``settings.sandbox_image``.

    Runs a single ``docker run`` with ``command -v`` for each compiler /
    interpreter. Returns a dict with a key for every :func:`supported_languages`
    entry (``True`` / ``False``). Returns ``None`` when Docker is unusable or
    the probe errors — UIs should then assume all catalogued languages work.
    """
    global _IMAGE_PROBE_CACHE
    now = time.monotonic()
    with _IMAGE_PROBE_LOCK:
        if _IMAGE_PROBE_CACHE is not None:
            ts, data = _IMAGE_PROBE_CACHE
            if now - ts < ttl_seconds:
                return dict(data)

    checks = (
        ("python", "python3"),
        ("pypy", "pypy3"),
        ("javascript", "node"),
        ("typescript", "tsx"),
        ("cpp", "g++"),
        ("c", "gcc"),
        ("java", "javac"),
        ("rust", "rustc"),
        ("go", "go"),
        ("pascal", "fpc"),
        ("moonbit", "moon"),
        ("cangjie", "cjc"),
    )
    script = "; ".join(
        f'command -v {exe} >/dev/null 2>&1 && echo {canon}' for canon, exe in checks
    )
    image = _settings.sandbox_image

    try:
        proc = subprocess.run(
            [
                "docker",
                "run",
                "--rm",
                "--network",
                "none",
                "--entrypoint",
                "sh",
                image,
                "-c",
                script,
            ],
            capture_output=True,
            text=True,
            timeout=45,
            check=False,
        )
    except (FileNotFoundError, subprocess.TimeoutExpired, OSError) as exc:
        logger.warning("Sandbox image probe: docker error (%s)", exc)
        return None

    found = {line.strip() for line in proc.stdout.splitlines() if line.strip()}
    out: Dict[str, bool] = {}
    for canon, _ in checks:
        out[canon] = canon in found

    with _IMAGE_PROBE_LOCK:
        _IMAGE_PROBE_CACHE = (now, out)
    if proc.returncode != 0 and not found:
        logger.debug(
            "Sandbox image probe: rc=%s stderr=%s",
            proc.returncode,
            (proc.stderr or "")[:300],
        )
    return dict(out)


def _resolve_lang(language: str | None) -> Optional[LangSpec]:
    if not language:
        return _LANG_BY_ALIAS.get("python")
    return _LANG_BY_ALIAS.get(language.lower())


# ---------------------------------------------------------------------------
# Per-language prep hooks
# ---------------------------------------------------------------------------

_JAVA_CLASS_RE = re.compile(r"\bpublic\s+(?:final\s+|abstract\s+)?class\s+([A-Za-z_][\w$]*)")


def prepare_java(workdir: str, code: str, spec: LangSpec) -> Tuple[str, Tuple[str, ...], Tuple[str, ...]]:
    """Java's filename and class name must match.

    If the user wrote ``public class Solution``, we rename to ``Solution.java``
    and update the run argv to ``java Solution`` so the user's own naming
    keeps working. Falls back to ``Main`` when no public class is found.
    """
    match = _JAVA_CLASS_RE.search(code)
    cls = match.group(1) if match else "Main"
    filename = f"{cls}.java"
    compile_argv = ("javac", filename)
    run_argv = ("java", "-Xss64m", cls)
    return filename, compile_argv, run_argv


def prepare_moonbit(workdir: str, code: str, spec: LangSpec) -> Tuple[str, Tuple[str, ...], Tuple[str, ...]]:
    """Moonbit needs a tiny module structure rather than a single file.

    Layout we generate:
        moon.mod.json
        main/moon.pkg.json
        main/main.mbt   <- user code
    """
    main_dir = os.path.join(workdir, "main")
    os.makedirs(main_dir, exist_ok=True)
    with open(os.path.join(workdir, "moon.mod.json"), "w", encoding="utf-8") as fh:
        fh.write('{"name": "vibearena/sol", "version": "0.1.0"}\n')
    with open(os.path.join(main_dir, "moon.pkg.json"), "w", encoding="utf-8") as fh:
        fh.write('{"is-main": true}\n')
    return spec.main_filename, spec.compile_argv or (), spec.run_argv


_PREPARE_HOOKS = {
    "prepare_java": prepare_java,
    "prepare_moonbit": prepare_moonbit,
}


# ---------------------------------------------------------------------------
# Runner
# ---------------------------------------------------------------------------

def _docker_cli_available() -> bool:
    return shutil.which("docker") is not None


def _run_one_case_cli(
    code_dir: str,
    run_argv: List[str],
    stdin_data: str,
    timeout: int,
    *,
    image: str | None = None,
    memory: str | None = None,
    cpus: str | None = None,
    pids_limit: int = 64,
    tmpfs_size: str = "64m",
    data_dir: str | None = None,
    extra_env: Optional[Dict[str, str]] = None,
    workdir_subpath: str = "/code",
    code_mode: str = "ro",
) -> TestResult:
    """Run a single test case via the docker CLI."""
    name = f"vibe-{uuid.uuid4().hex[:12]}"
    cmd = [
        "docker",
        "run",
        "--rm",
        "--name",
        name,
        "-i",
        "--network",
        "none",
        "--memory",
        memory or _settings.sandbox_memory,
        "--memory-swap",
        memory or _settings.sandbox_memory,  # disable swap
        "--cpus",
        str(cpus or _settings.sandbox_cpus),
        "--pids-limit",
        str(pids_limit),
        "--tmpfs",
        f"/tmp:rw,size={tmpfs_size},noexec,nosuid",
        "--security-opt",
        "no-new-privileges",
        "--user",
        "65534:65534",
        "-v",
        f"{code_dir}:/code:{code_mode}",
        "-w",
        workdir_subpath,
        "-e",
        "PYTHONUNBUFFERED=1",
    ]
    if code_mode == "ro":
        cmd.insert(cmd.index("--tmpfs"), "--read-only")
    for k, v in (extra_env or {}).items():
        cmd.extend(["-e", f"{k}={v}"])
    if data_dir:
        cmd.extend(["-v", f"{data_dir}:/data:ro"])
    cmd.append(image or _settings.sandbox_image)
    cmd.extend(run_argv)

    started = time.monotonic()
    try:
        proc = subprocess.run(
            cmd,
            input=stdin_data.encode(),
            capture_output=True,
            timeout=timeout,
            check=False,
        )
        elapsed_ms = int((time.monotonic() - started) * 1000)
        stdout = proc.stdout.decode("utf-8", "replace")
        stderr = proc.stderr.decode("utf-8", "replace")
        if proc.returncode != 0:
            return TestResult(
                passed=False,
                status="RTE",
                time_ms=elapsed_ms,
                memory_kb=0,
                stdout=stdout,
                stderr=stderr,
            )
        return TestResult(
            passed=True,
            status="OK",
            time_ms=elapsed_ms,
            memory_kb=0,
            stdout=stdout,
            stderr=stderr,
        )
    except subprocess.TimeoutExpired:
        # Try to clean up the dangling container.
        subprocess.run(
            ["docker", "kill", name],
            capture_output=True,
            check=False,
            timeout=5,
        )
        elapsed_ms = int((time.monotonic() - started) * 1000)
        return TestResult(
            passed=False,
            status="TLE",
            time_ms=elapsed_ms,
            memory_kb=0,
            stdout="",
            stderr="time limit exceeded",
        )


def _run_one_case_sdk(
    docker_client,
    code_dir: str,
    run_argv: List[str],
    stdin_data: str,
    timeout: int,
    *,
    image: str | None = None,
    memory: str | None = None,
    cpus: str | None = None,
    pids_limit: int = 64,
    tmpfs_size: str = "64m",
    data_dir: str | None = None,
    extra_env: Optional[Dict[str, str]] = None,
    workdir_subpath: str = "/code",
    code_mode: str = "ro",
) -> TestResult:
    """Run a single test case using the docker Python SDK."""
    import docker
    from docker.errors import ContainerError, APIError

    started = time.monotonic()
    container = None
    try:
        volumes = {code_dir: {"bind": "/code", "mode": code_mode}}
        if data_dir:
            volumes[data_dir] = {"bind": "/data", "mode": "ro"}
        mem = memory or _settings.sandbox_memory
        env: Dict[str, str] = {"PYTHONUNBUFFERED": "1"}
        env.update(extra_env or {})
        container = docker_client.containers.create(
            image=image or _settings.sandbox_image,
            command=run_argv,
            stdin_open=True,
            network_disabled=True,
            mem_limit=mem,
            memswap_limit=mem,
            nano_cpus=int(float(cpus or _settings.sandbox_cpus) * 1_000_000_000),
            pids_limit=pids_limit,
            read_only=(code_mode == "ro"),
            user="65534:65534",
            security_opt=["no-new-privileges"],
            tmpfs={"/tmp": f"rw,size={tmpfs_size},noexec,nosuid"},
            volumes=volumes,
            working_dir=workdir_subpath,
            environment=env,
        )
        sock = container.attach_socket(
            params={"stdin": 1, "stream": 1, "stdout": 1, "stderr": 1}
        )
        container.start()

        # Pipe in stdin
        try:
            sock._sock.sendall(stdin_data.encode())  # type: ignore[attr-defined]
            sock._sock.shutdown(1)  # type: ignore[attr-defined]
        except Exception:  # noqa: BLE001
            pass

        try:
            res = container.wait(timeout=timeout)
            exit_code = int(res.get("StatusCode", 0))
        except Exception:  # noqa: BLE001 -- timeout
            try:
                container.kill()
            except Exception:  # noqa: BLE001
                pass
            elapsed_ms = int((time.monotonic() - started) * 1000)
            return TestResult(
                passed=False,
                status="TLE",
                time_ms=elapsed_ms,
                memory_kb=0,
                stdout="",
                stderr="time limit exceeded",
            )

        elapsed_ms = int((time.monotonic() - started) * 1000)
        stdout = container.logs(stdout=True, stderr=False).decode("utf-8", "replace")
        stderr = container.logs(stdout=False, stderr=True).decode("utf-8", "replace")
        if exit_code != 0:
            return TestResult(
                passed=False,
                status="RTE",
                time_ms=elapsed_ms,
                memory_kb=0,
                stdout=stdout,
                stderr=stderr,
            )
        return TestResult(
            passed=True,
            status="OK",
            time_ms=elapsed_ms,
            memory_kb=0,
            stdout=stdout,
            stderr=stderr,
        )
    except (ContainerError, APIError) as exc:
        elapsed_ms = int((time.monotonic() - started) * 1000)
        return TestResult(
            passed=False,
            status="RTE",
            time_ms=elapsed_ms,
            memory_kb=0,
            stdout="",
            stderr=str(exc),
        )
    finally:
        if container is not None:
            try:
                container.remove(force=True)
            except Exception:  # noqa: BLE001
                pass


# ---------------------------------------------------------------------------
# High-level judge
# ---------------------------------------------------------------------------

def _normalize(s: str) -> str:
    return "\n".join(line.rstrip() for line in s.replace("\r\n", "\n").split("\n")).strip()


def _outputs_match(actual: str, expected: str) -> bool:
    return _normalize(actual) == _normalize(expected)


def _get_docker_client():
    """Return a docker SDK client, or None if unavailable / disabled."""
    if _settings.sandbox_use_cli:
        return None
    try:
        import docker
        client = docker.from_env()
        client.ping()
        return client
    except Exception as exc:  # noqa: BLE001
        logger.warning("Docker SDK unavailable (%s); falling back to CLI.", exc)
        return None


# ---------------------------------------------------------------------------
# Compile + workdir prep
# ---------------------------------------------------------------------------

@dataclass
class _PreparedWorkdir:
    workdir: str                     # host path (rm-rf'd by caller)
    run_argv: Tuple[str, ...]        # final run argv (after prepare hooks)
    workdir_subpath: str = "/code"   # where to chdir inside the container
    extra_env: Dict[str, str] = field(default_factory=dict)


def _materialize_source(spec: LangSpec, code: str, workdir: str) -> Tuple[str, Tuple[str, ...], Tuple[str, ...]]:
    """Run the spec's prepare hook (if any), then write the source file.

    Returns ``(filename, compile_argv, run_argv)`` after any per-language
    rewriting. ``filename`` is relative to ``workdir``.
    """
    compile_argv = spec.compile_argv or ()
    run_argv = spec.run_argv
    if spec.prepare and spec.prepare in _PREPARE_HOOKS:
        filename, compile_argv, run_argv = _PREPARE_HOOKS[spec.prepare](workdir, code, spec)
    else:
        filename = spec.main_filename

    abs_path = os.path.join(workdir, filename)
    os.makedirs(os.path.dirname(abs_path) or workdir, exist_ok=True)
    with open(abs_path, "w", encoding="utf-8") as fh:
        fh.write(code)
    os.chmod(abs_path, 0o644)
    return filename, compile_argv, run_argv


def _compile_in_workdir(
    workdir: str,
    compile_argv: Tuple[str, ...],
    *,
    image: str | None,
    extra_env: Dict[str, str],
    timeout: int,
    pids_limit: int = 256,
    memory: str = "1g",
    cpus: str | None = None,
    tmpfs_size: str = "256m",
) -> TestResult:
    """Run the compiler inside the sandbox with ``/code`` mounted RW.

    Returns a ``TestResult`` whose ``status`` is "OK" on success, or "CE"
    (with stderr populated) on failure / TLE.
    """
    if not compile_argv:
        return TestResult(passed=True, status="OK", time_ms=0, memory_kb=0, stdout="", stderr="")

    # The unprivileged uid inside the container needs write access.
    try:
        os.chmod(workdir, 0o777)
    except OSError:
        pass

    client = _get_docker_client()
    if client is None and not _docker_cli_available():
        return TestResult(
            passed=False, status="CE", time_ms=0, memory_kb=0,
            stdout="", stderr="No Docker runtime available on this host.",
        )

    if client is not None:
        res = _run_one_case_sdk(
            client, workdir, list(compile_argv), "", timeout,
            image=image, memory=memory, cpus=cpus,
            pids_limit=pids_limit, tmpfs_size=tmpfs_size,
            extra_env=extra_env, code_mode="rw",
        )
    else:
        res = _run_one_case_cli(
            workdir, list(compile_argv), "", timeout,
            image=image, memory=memory, cpus=cpus,
            pids_limit=pids_limit, tmpfs_size=tmpfs_size,
            extra_env=extra_env, code_mode="rw",
        )

    # Re-tighten host-side perms so the run-phase mount can stay locked down.
    try:
        os.chmod(workdir, 0o755)
    except OSError:
        pass

    if res.status != "OK":
        # Surface compiler diagnostics under the CE umbrella.
        res.status = "CE"
        res.passed = False
    return res


def _make_workdir() -> str:
    workdir = tempfile.mkdtemp(prefix="vibearena-")
    # mkdtemp() defaults to 0o700, but inside the container we run as
    # uid 65534 (nobody), which then can't even traverse the bind-mount.
    os.chmod(workdir, 0o755)
    return workdir


# ---------------------------------------------------------------------------
# High-level entry points
# ---------------------------------------------------------------------------

def judge(
    code: str,
    language: str,
    test_cases: List[dict],
    *,
    points: int = 100,
    time_limit_ms: int | None = None,
) -> JudgeReport:
    """Run ``code`` against ``test_cases`` and return a report.

    test_cases: list of {"input": str, "expected": str}.
    """
    spec = _resolve_lang(language)
    if spec is None:
        return JudgeReport(
            status="CE", score=0, passed=0, total=len(test_cases),
            time_ms=0, memory_kb=0,
            error=f"Unsupported language: {language}", cases=[],
        )

    timeout = max(1, int((time_limit_ms or _settings.sandbox_timeout_seconds * 1000) / 1000) + 2)

    client = _get_docker_client()
    if client is None and not _docker_cli_available():
        return JudgeReport(
            status="CE", score=0, passed=0, total=len(test_cases),
            time_ms=0, memory_kb=0,
            error="No Docker runtime available on this host.", cases=[],
        )

    workdir = _make_workdir()
    try:
        _, compile_argv, run_argv = _materialize_source(spec, code, workdir)

        # 1) Compile once (if applicable). Failure → return CE up front.
        if compile_argv:
            comp = _compile_in_workdir(
                workdir, compile_argv,
                image=spec.image,
                extra_env=dict(spec.extra_env),
                timeout=spec.compile_timeout_seconds,
            )
            if comp.status == "CE":
                return JudgeReport(
                    status="CE", score=0, passed=0, total=len(test_cases),
                    time_ms=comp.time_ms, memory_kb=0,
                    error=(comp.stderr or "compile failed")[:4000],
                    cases=[],
                )

        # 2) Run each case against the resulting workdir (read-only mount).
        cases: List[TestResult] = []
        passed = 0
        total_time = 0
        max_mem = 0
        global_status = "AC"

        for tc in test_cases:
            stdin_data = str(tc.get("input", ""))
            expected = str(tc.get("expected", tc.get("expected_output", "")))

            if client is not None:
                res = _run_one_case_sdk(
                    client, workdir, list(run_argv), stdin_data, timeout,
                    image=spec.image, extra_env=dict(spec.extra_env),
                )
            else:
                res = _run_one_case_cli(
                    workdir, list(run_argv), stdin_data, timeout,
                    image=spec.image, extra_env=dict(spec.extra_env),
                )

            total_time += res.time_ms
            max_mem = max(max_mem, res.memory_kb)

            if res.status == "TLE":
                cases.append(res)
                global_status = "TLE"
                continue
            if res.status == "RTE":
                cases.append(res)
                if global_status == "AC":
                    global_status = "RTE"
                continue
            if res.status == "OK" and _outputs_match(res.stdout, expected):
                res.passed = True
                cases.append(res)
                passed += 1
            else:
                res.passed = False
                res.status = "WA"
                cases.append(res)
                if global_status == "AC":
                    global_status = "WA"

        total = len(test_cases)
        if total > 0 and passed == total:
            global_status = "AC"
            score = points
        else:
            score = int(round(points * passed / total)) if total else 0

        return JudgeReport(
            status=global_status, score=score, passed=passed, total=total,
            time_ms=total_time, memory_kb=max_mem, error=None, cases=cases,
        )
    finally:
        shutil.rmtree(workdir, ignore_errors=True)


def run_program(
    *,
    code: str,
    language: str,
    stdin: str,
    timeout_seconds: int,
    image: str | None = None,
    memory: str | None = None,
    cpus: str | None = None,
    pids_limit: int = 64,
    tmpfs_size: str = "64m",
    data_dir: str | None = None,
) -> TestResult:
    """Run ``code`` once with the given stdin under the hardened sandbox.

    Public primitive used by judges that don't want stdin-stdout exact-match
    semantics (e.g. ``optimization_judge``, ``ml_judge``) and by the IDE
    "scratch run" endpoint.

    Per-call overrides let an ML judge swap to a heavier image (sklearn etc.)
    and bigger CPU / memory caps. ``data_dir``, when set, is bind-mounted at
    ``/data:ro``.
    """
    spec = _resolve_lang(language)
    if spec is None:
        return TestResult(
            passed=False, status="CE", time_ms=0, memory_kb=0,
            stdout="", stderr=f"Unsupported language: {language}",
        )

    client = _get_docker_client()
    if client is None and not _docker_cli_available():
        return TestResult(
            passed=False, status="CE", time_ms=0, memory_kb=0,
            stdout="", stderr="No Docker runtime available on this host.",
        )

    effective_image = image or spec.image
    workdir = _make_workdir()
    try:
        _, compile_argv, run_argv = _materialize_source(spec, code, workdir)

        if compile_argv:
            comp = _compile_in_workdir(
                workdir, compile_argv,
                image=effective_image,
                extra_env=dict(spec.extra_env),
                timeout=spec.compile_timeout_seconds,
            )
            if comp.status == "CE":
                return TestResult(
                    passed=False, status="CE", time_ms=comp.time_ms, memory_kb=0,
                    stdout="", stderr=comp.stderr[:4000],
                )

        kwargs = dict(
            image=effective_image, memory=memory, cpus=cpus,
            pids_limit=pids_limit, tmpfs_size=tmpfs_size, data_dir=data_dir,
            extra_env=dict(spec.extra_env),
        )
        if client is not None:
            return _run_one_case_sdk(
                client, workdir, list(run_argv), stdin, timeout_seconds, **kwargs,
            )
        return _run_one_case_cli(
            workdir, list(run_argv), stdin, timeout_seconds, **kwargs,
        )
    finally:
        shutil.rmtree(workdir, ignore_errors=True)


def report_to_dict(rep: JudgeReport) -> dict:
    return {
        "status": rep.status,
        "score": rep.score,
        "passed": rep.passed,
        "total": rep.total,
        "time_ms": rep.time_ms,
        "memory_kb": rep.memory_kb,
        "error": rep.error,
        "cases": [
            {
                "passed": c.passed,
                "status": c.status,
                "time_ms": c.time_ms,
                "stderr": c.stderr[:400],
            }
            for c in rep.cases
        ],
    }


def report_to_json(rep: JudgeReport) -> str:
    return json.dumps(report_to_dict(rep), ensure_ascii=False)
