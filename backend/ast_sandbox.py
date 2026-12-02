# -*- coding: utf-8 -*-
"""AST 静态安全门禁（E-301）与多层纵深隔离子进程沙箱（20s / 512MB RSS / AuditHook / 清洗环境变量）。"""

from __future__ import annotations

import ast
import json
import os
import platform
import resource
import signal
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

import psutil

from backend.storage import PROJECT_ROOT

ALLOWED_IMPORTS = frozenset(
    {
        "json",
        "math",
        "statistics",
        "collections",
        "itertools",
        "decimal",
        "tunnel_sdk",
        "__future__",
    }
)

FORBIDDEN_IMPORTS = frozenset(
    {
        "os",
        "sys",
        "pathlib",
        "io",
        "subprocess",
        "socket",
        "urllib",
        "http",
        "requests",
        "httpx",
        "shutil",
        "ctypes",
        "importlib",
        "pickle",
        "marshal",
        "builtins",
        "pty",
        "fcntl",
        "signal",
        "multiprocessing",
        "threading",
        "webbrowser",
        "tempfile",
        "glob",
        "fnmatch",
        "inspect",
        "code",
        "runpy",
    }
)

FORBIDDEN_CALLS = frozenset(
    {
        "eval",
        "exec",
        "compile",
        "__import__",
        "getattr",
        "setattr",
        "delattr",
        "globals",
        "locals",
        "vars",
        "breakpoint",
        "input",
        "dir",
        "memoryview",
    }
)

FORBIDDEN_ATTRS = frozenset(
    {
        "__subclasses__",
        "__globals__",
        "__builtins__",
        "__code__",
        "__class__",
        "__bases__",
        "__mro__",
        "__import__",
        "__dict__",
        "__loader__",
        "__spec__",
        "__reduce__",
        "__reduce_ex__",
        "__getattribute__",
        "os",
        "sys",
        "_sys",
        "posix",
        "nt",
        "subprocess",
        "builtins",
        "importlib",
        "io",
        "system",
        "popen",
        "spawn",
        "Path",
        "iterdir",
        "unlink",
        "rmdir",
        "rename",
        "replace",
        "chmod",
        "chown",
        "read_text",
        "write_text",
        "read_bytes",
        "write_bytes",
    }
)

ALLOWED_OPEN_FILENAMES = frozenset({"input.json", "rules.json", "result.json"})

SANDBOX_TIMEOUT_S = 20.0
SANDBOX_MEMORY_BYTES = 512 * 1024 * 1024  # 512 MB
MAX_STDERR_BYTES = 4096


def _is_safe_relative_path(raw_path: str) -> bool:
    if not raw_path or raw_path.startswith("/") or raw_path.startswith("\\"):
        return False
    if ".." in Path(raw_path).parts:
        return False
    if ":" in raw_path:
        return False
    return raw_path in ALLOWED_OPEN_FILENAMES


def sanitize_sandbox_text(text: str, work_dir: Path | None = None) -> str:
    """脱敏沙箱输出中的本机绝对路径，防止宿主机目录结构泄露至前端或日志。"""
    s = text or ""
    if work_dir is not None:
        s = s.replace(str(work_dir.resolve()), "<sandbox>")
        s = s.replace(str(work_dir), "<sandbox>")
    s = s.replace(str(PROJECT_ROOT.resolve()), "<workspace>")
    s = s.replace(str(PROJECT_ROOT), "<workspace>")
    return s


def check_ast_safety(code_text: str) -> dict[str, Any]:
    """AST 白名单静态安全门禁：返回 {passed, error_code, errors: [{line, kind, message}]}。"""
    errors: list[dict[str, Any]] = []
    if not code_text or not code_text.strip():
        return {
            "passed": False,
            "error_code": "E-301",
            "errors": [{"line": 1, "kind": "empty", "message": "生成脚本为空"}],
        }

    try:
        tree = ast.parse(code_text)
    except SyntaxError as exc:
        return {
            "passed": False,
            "error_code": "E-301",
            "errors": [
                {
                    "line": int(exc.lineno or 1),
                    "kind": "syntax_error",
                    "message": f"第 {exc.lineno or 1} 行语法错误：{exc.msg}",
                }
            ],
        }

    for node in ast.walk(tree):
        lineno = getattr(node, "lineno", 1)

        if isinstance(node, ast.Import):
            for alias in node.names:
                root_mod = alias.name.split(".")[0]
                if root_mod in FORBIDDEN_IMPORTS or root_mod not in ALLOWED_IMPORTS:
                    errors.append(
                        {
                            "line": lineno,
                            "kind": "forbidden_import",
                            "message": f"第 {lineno} 行禁止导入模块 `{alias.name}`（仅允许白名单计算模块与 tunnel_sdk）",
                        }
                    )

        elif isinstance(node, ast.ImportFrom):
            mod = (node.module or "").strip()
            root_mod = mod.split(".")[0]
            if mod == "backend" and all(a.name == "tunnel_sdk" for a in node.names):
                continue
            if root_mod in FORBIDDEN_IMPORTS or root_mod not in ALLOWED_IMPORTS:
                errors.append(
                    {
                        "line": lineno,
                        "kind": "forbidden_import",
                        "message": f"第 {lineno} 行禁止从模块 `{mod}` 导入（违反白名单安全门禁）",
                    }
                )

        elif isinstance(node, ast.Call):
            fn_name = None
            if isinstance(node.func, ast.Name):
                fn_name = node.func.id
            elif isinstance(node.func, ast.Attribute):
                fn_name = node.func.attr

            if fn_name in FORBIDDEN_CALLS:
                errors.append(
                    {
                        "line": lineno,
                        "kind": "forbidden_call",
                        "message": f"第 {lineno} 行禁止动态逃逸调用 `{fn_name}()`",
                    }
                )

            # 严格校验 open()：仅允许字面量文件名 input.json / rules.json / result.json
            if isinstance(node.func, ast.Name) and node.func.id == "open":
                if not node.args:
                    errors.append(
                        {
                            "line": lineno,
                            "kind": "unsafe_open",
                            "message": f"第 {lineno} 行 open() 缺少显式白名单文件名参数",
                        }
                    )
                else:
                    arg0 = node.args[0]
                    if isinstance(arg0, ast.Constant) and isinstance(arg0.value, str):
                        if not _is_safe_relative_path(arg0.value):
                            errors.append(
                                {
                                    "line": lineno,
                                    "kind": "unsafe_open",
                                    "message": f"第 {lineno} 行 open({arg0.value!r}) 试图越界访问工作目录外路径",
                                }
                            )
                    else:
                        errors.append(
                            {
                                "line": lineno,
                                "kind": "unsafe_open",
                                "message": f"第 {lineno} 行 open() 仅允许字面量白名单文件名（input.json/rules.json/result.json）",
                            }
                        )

        elif isinstance(node, ast.Attribute):
            if node.attr in FORBIDDEN_ATTRS or (node.attr.startswith("__") and node.attr.endswith("__")):
                errors.append(
                    {
                        "line": lineno,
                        "kind": "forbidden_attr",
                        "message": f"第 {lineno} 行禁止访问反射或底层敏感属性 `{node.attr}`",
                    }
                )

    return {
        "passed": len(errors) == 0,
        "error_code": None if not errors else "E-301",
        "errors": errors,
    }


def _make_preexec_limiter(mem_bytes: int) -> tuple[Any, str]:
    """构造子进程资源限额回调（独立进程组 + RLIMIT 兜底 + 父进程 psutil RSS 强限额）。"""
    sys_name = platform.system().lower()
    method = "PSUTIL_RSS+RLIMIT_DATA" if sys_name == "darwin" else "PSUTIL_RSS+RLIMIT_AS"

    def _preexec() -> None:
        os.setsid()
        targets = (
            [resource.RLIMIT_DATA]
            if sys_name == "darwin"
            else [resource.RLIMIT_AS, resource.RLIMIT_DATA]
        )
        for rlim in targets:
            try:
                soft, hard = resource.getrlimit(rlim)
                new_hard = hard if (hard == resource.RLIM_INFINITY or hard >= mem_bytes) else hard
                new_soft = min(mem_bytes, new_hard) if new_hard != resource.RLIM_INFINITY else mem_bytes
                resource.setrlimit(rlim, (new_soft, new_hard))
                break
            except (ValueError, OSError):
                continue

    return _preexec, method


def build_clean_sandbox_env() -> dict[str, str]:
    """彻底清洗环境变量，剥离所有 API Key 与宿主机凭据。"""
    backend_dir = str((PROJECT_ROOT / "backend").resolve())
    return {
        "PATH": "/usr/bin:/bin:/usr/local/bin",
        "PYTHONUTF8": "1",
        "PYTHONIOENCODING": "utf-8",
        "PYTHONPATH": backend_dir,
    }


def _build_audited_runner_code(backend_dir: str, work_dir: Path) -> str:
    """构造带 Python sys.addaudithook 运行时纵深防护的启动器代码。"""
    wd_str = str(work_dir.resolve())
    return (
        "import os, sys, runpy, json, math, statistics, collections, itertools, decimal, pathlib, pkgutil, tokenize, linecache, encodings\n"
        f"sys.path.insert(0, {backend_dir!r})\n"
        "import tunnel_sdk\n"
        f"_WD = os.path.realpath({wd_str!r})\n"
        "_READ_OK = {os.path.join(_WD, 'input.json'), os.path.join(_WD, 'rules.json'), os.path.join(_WD, 'calc_agent.py')}\n"
        "_WRITE_OK = {os.path.join(_WD, 'result.json')}\n"
        "_SYS_ROOTS = tuple({os.path.realpath(p) for p in (sys.prefix, sys.base_prefix, os.path.dirname(os.__file__)) if p})\n"
        "def _guard(event, args):\n"
        "    if event in ('os.system', 'os.popen', 'subprocess.Popen', 'os.posix_spawn', 'os.exec', 'os.fork', 'socket.connect', 'socket.bind', 'socket.getaddrinfo', 'ctypes.dlopen', 'os.listdir', 'os.scandir', 'os.remove', 'os.unlink', 'os.rename', 'os.rmdir', 'os.mkdir', 'os.makedirs', 'os.chmod', 'os.chown', 'shutil.rmtree', 'glob.glob'):\n"
        "        raise PermissionError(f'沙箱运行时拦截敏感系统调用: {event}')\n"
        "    if event == 'open':\n"
        "        path, mode = args[0], (args[1] if len(args) > 1 else 'r')\n"
        "        if isinstance(path, (str, bytes)):\n"
        "            p_str = path.decode('utf-8', 'ignore') if isinstance(path, bytes) else path\n"
        "            rp = os.path.realpath(p_str)\n"
        "            is_write = any(ch in str(mode) for ch in ('w', 'a', 'x', '+'))\n"
        "            if is_write:\n"
        "                if rp not in _WRITE_OK:\n"
        "                    raise PermissionError('沙箱运行时禁止向工作目录 result.json 以外写入文件')\n"
        "            else:\n"
        "                if rp not in _READ_OK and not any(rp.startswith(sr) for sr in _SYS_ROOTS):\n"
        "                    raise PermissionError('沙箱运行时禁止越界读取宿主机文件')\n"
        "sys.addaudithook(_guard)\n"
        "runpy.run_path('calc_agent.py', run_name='__main__')\n"
    )


def _get_tree_rss_bytes(pid: int) -> int:
    try:
        proc = psutil.Process(pid)
        total = proc.memory_info().rss
        for ch in proc.children(recursive=True):
            try:
                total += ch.memory_info().rss
            except psutil.Error:
                continue
        return int(total)
    except psutil.Error:
        return 0


def run_in_sandbox(
    code_text: str,
    work_dir: Path,
    input_payload: dict[str, Any],
    rules_dict: dict[str, Any],
    *,
    timeout_s: float = SANDBOX_TIMEOUT_S,
    memory_bytes: int = SANDBOX_MEMORY_BYTES,
    cancel_event: Any | None = None,
) -> dict[str, Any]:
    """在隔离目录执行 python3 -I calc_agent.py，具备 AST+AuditHook+RSS 三重纵深防护。"""
    work_dir.mkdir(parents=True, exist_ok=True)
    script_path = work_dir / "calc_agent.py"
    input_path = work_dir / "input.json"
    rules_path = work_dir / "rules.json"
    result_path = work_dir / "result.json"

    script_path.write_text(code_text, encoding="utf-8")
    input_path.write_text(json.dumps(input_payload, ensure_ascii=False), encoding="utf-8")
    rules_path.write_text(json.dumps(rules_dict, ensure_ascii=False), encoding="utf-8")
    if result_path.exists():
        result_path.unlink()

    env = build_clean_sandbox_env()
    preexec_fn, mem_method = _make_preexec_limiter(memory_bytes)
    t0 = time.monotonic()

    backend_dir = str((PROJECT_ROOT / "backend").resolve())
    cmd = [
        sys.executable,
        "-I",
        "-c",
        _build_audited_runner_code(backend_dir, work_dir),
    ]

    proc = subprocess.Popen(
        cmd,
        cwd=str(work_dir),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        preexec_fn=preexec_fn,
    )

    timed_out = False
    oom_killed = False
    cancelled = False
    stdout = ""
    stderr = ""

    deadline = t0 + timeout_s
    while True:
        if cancel_event is not None and cancel_event.is_set():
            cancelled = True
            _kill_proc_group(proc)
            break
        if _get_tree_rss_bytes(proc.pid) > memory_bytes:
            oom_killed = True
            _kill_proc_group(proc)
            break
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            timed_out = True
            _kill_proc_group(proc)
            break
        try:
            stdout, stderr = proc.communicate(timeout=min(0.05, remaining))
            break
        except subprocess.TimeoutExpired:
            continue

    if timed_out or cancelled or oom_killed:
        try:
            stdout, stderr = proc.communicate(timeout=1.0)
        except Exception:
            pass

    exec_ms = int((time.monotonic() - t0) * 1000)
    stderr_clean = sanitize_sandbox_text(stderr or "", work_dir)
    stdout_clean = sanitize_sandbox_text(stdout or "", work_dir)
    stderr_trimmed = stderr_clean.encode("utf-8", errors="replace")[:MAX_STDERR_BYTES].decode("utf-8", errors="replace")
    stdout_trimmed = stdout_clean.encode("utf-8", errors="replace")[:MAX_STDERR_BYTES].decode("utf-8", errors="replace")

    if cancelled:
        return {
            "ok": False,
            "outcome": "cancelled",
            "exit_code": -15,
            "exec_ms": exec_ms,
            "stdout": stdout_trimmed,
            "stderr": "任务已被用户主动终止",
            "result": None,
            "memory_limit_method": mem_method,
            "error_code": "E-CANCELLED",
        }

    if oom_killed:
        return {
            "ok": False,
            "outcome": "oom",
            "exit_code": -9,
            "exec_ms": exec_ms,
            "stdout": stdout_trimmed,
            "stderr": f"沙箱执行内存超过 {memory_bytes // (1024 * 1024)} MB 限额，已强制终止子进程组",
            "result": None,
            "memory_limit_method": mem_method,
            "error_code": "E-301",
        }

    if timed_out:
        return {
            "ok": False,
            "outcome": "timeout",
            "exit_code": -9,
            "exec_ms": exec_ms,
            "stdout": stdout_trimmed,
            "stderr": f"沙箱执行超时（超过 {timeout_s:g} 秒），已强制终止子进程组",
            "result": None,
            "memory_limit_method": mem_method,
            "error_code": "E-301",
        }

    exit_code = int(proc.returncode if proc.returncode is not None else -1)
    parsed_result = None
    if exit_code == 0 and result_path.is_file():
        try:
            parsed_result = json.loads(result_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            return {
                "ok": False,
                "outcome": "failed",
                "exit_code": exit_code,
                "exec_ms": exec_ms,
                "stdout": stdout_trimmed,
                "stderr": f"result.json 解析失败：{exc}",
                "result": None,
                "memory_limit_method": mem_method,
                "error_code": "E-301",
            }

    ok = exit_code == 0 and isinstance(parsed_result, dict)
    return {
        "ok": ok,
        "outcome": "succeeded" if ok else "failed",
        "exit_code": exit_code,
        "exec_ms": exec_ms,
        "stdout": stdout_trimmed,
        "stderr": stderr_trimmed if not ok else "",
        "result": parsed_result,
        "memory_limit_method": mem_method,
        "error_code": None if ok else "E-301",
    }


def _kill_proc_group(proc: subprocess.Popen[str]) -> None:
    try:
        os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
    except Exception:
        try:
            proc.kill()
        except Exception:
            pass
