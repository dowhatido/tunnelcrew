# -*- coding: utf-8 -*-
"""多供应商 OpenAI 兼容路由、凭据安全隔离与调用审计层。

凭据读取优先级：系统环境变量 > 项目根目录 .env > data/.provider_secrets.json (0600)。
对外严禁返回或记录任何明文 API Key。
"""

from __future__ import annotations

import hashlib
import json
import os
import threading
import time
import uuid
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx

from backend.storage import AuditStorage, PROJECT_ROOT, utc_now_iso

DATA_DIR = PROJECT_ROOT / "data"
PROVIDERS_CONFIG_PATH = DATA_DIR / "providers.json"
PROVIDER_SECRETS_PATH = DATA_DIR / ".provider_secrets.json"
DOTENV_PATH = PROJECT_ROOT / ".env"

AGENT_ROLES = ("vision", "planner", "coder", "reviewer", "reporter")

DEFAULT_PRESETS: dict[str, dict[str, Any]] = {
    "deepseek": {
        "provider_id": "deepseek",
        "name": "DeepSeek",
        "base_url": "https://api.deepseek.com/v1",
        "model": "deepseek-chat",
        "supports_vision": True,
        "requires_key": True,
        "env_key": "DEEPSEEK_API_KEY",
        "env_base_url": "DEEPSEEK_BASE_URL",
        "env_model": "DEEPSEEK_MODEL",
    },
    "bailian": {
        "provider_id": "bailian",
        "name": "阿里云百炼",
        "base_url": "https://dashscope.aliyuncs.com/compatible-mode/v1",
        "model": "qwen-plus",
        "supports_vision": True,
        "requires_key": True,
        "env_key": "DASHSCOPE_API_KEY",
        "env_base_url": "DASHSCOPE_BASE_URL",
        "env_model": "DASHSCOPE_MODEL",
    },
    "zhipu": {
        "provider_id": "zhipu",
        "name": "智谱 GLM",
        "base_url": "https://open.bigmodel.cn/api/paas/v4",
        "model": "glm-4-plus",
        "supports_vision": True,
        "requires_key": True,
        "env_key": "ZHIPU_API_KEY",
        "env_base_url": "ZHIPU_BASE_URL",
        "env_model": "ZHIPU_MODEL",
    },
    "custom": {
        "provider_id": "custom",
        "name": "自定义兼容端点",
        "base_url": "https://api.openai.com/v1",
        "model": "gpt-4o-mini",
        "supports_vision": True,
        "requires_key": True,
        "env_key": "CUSTOM_OPENAI_API_KEY",
        "env_base_url": "CUSTOM_OPENAI_BASE_URL",
        "env_model": "CUSTOM_OPENAI_MODEL",
    },
    "ollama": {
        "provider_id": "ollama",
        "name": "本地 Ollama",
        "base_url": "http://127.0.0.1:11434/v1",
        "model": "qwen2.5:14b",
        "supports_vision": True,
        "requires_key": False,
        "env_key": "OLLAMA_API_KEY",
        "env_base_url": "OLLAMA_BASE_URL",
        "env_model": "OLLAMA_MODEL",
    },
}

ERROR_ZH_MAP: dict[str, str] = {
    "no_key": "未配置有效模型凭据，请在模型配置中填写或切入离线回放",
    "auth_401": "模型服务鉴权失败（401），请核对凭据或重新配置",
    "rate_429": "模型服务请求限流（429），已重试仍受限，请稍后再试",
    "timeout": "模型服务响应超时，已终止等待",
    "network": "无法连接外部模型服务（网络中断或地址不可达），可一键切入离线回放",
    "server_5xx": "外部模型服务内部异常（5xx），已重试仍不可用",
    "bad_response": "模型返回内容无法解析为预期结构",
    "cancelled": "诊断任务已被用户主动终止，已中断活跃模型请求",
    "budget_exceeded": "本次运行模型令牌消耗已达安全预算上限，已自动停止以防失控费用",
    "circuit_open": "该模型供应商连续异常已进入熔断冷却，暂跳过调用",
}

CIRCUIT_FAILURE_THRESHOLD = 3
CIRCUIT_COOLDOWN_S = 60.0
DEFAULT_TOKEN_BUDGET_PER_RUN = 60000


class ProviderCallError(RuntimeError):
    """结构化模型调用异常。"""

    def __init__(self, error_code: str, message: str, latency_ms: int = 0) -> None:
        super().__init__(message)
        self.error_code = error_code
        self.message_zh = message
        self.latency_ms = latency_ms


def mask_api_key(key: str | None) -> str:
    """仅保留前 3 位与后 4 位脱敏掩码，绝不暴露明文。"""
    if not key:
        return ""
    s = key.strip()
    if len(s) <= 8:
        return "*" * max(len(s), 4)
    return f"{s[:3]}...{s[-4:]}"


def _digest_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8", errors="replace")).hexdigest()[:16]


def validate_base_url(url: str) -> str:
    cleaned = (url or "").strip().rstrip("/")
    parsed = urlparse(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError("供应商地址仅允许合法的 http:// 或 https:// 协议地址")
    return cleaned


def _parse_dotenv_file(path: Path) -> dict[str, str]:
    """安全解析根目录 .env 文件（仅内存读取，绝不打印或写日志）。"""
    out: dict[str, str] = {}
    if not path.is_file():
        return out
    try:
        raw_lines = path.read_text(encoding="utf-8").splitlines()
    except OSError:
        return out
    for line in raw_lines:
        s = line.strip()
        if not s or s.startswith("#") or "=" not in s:
            continue
        k, v = s.split("=", 1)
        k = k.strip()
        v = v.strip()
        if len(v) >= 2 and ((v[0] == v[-1] == '"') or (v[0] == v[-1] == "'")):
            v = v[1:-1]
        if k:
            out[k] = v
    return out


class ProviderManager:
    """管理 5 类 OpenAI 兼容供应商预设、分角色路由、凭据安全与模型调用。"""

    def __init__(
        self,
        storage: AuditStorage | None = None,
        config_path: Path | None = None,
        secrets_path: Path | None = None,
        dotenv_path: Path | None = None,
    ) -> None:
        self.storage = storage
        self.config_path = config_path or PROVIDERS_CONFIG_PATH
        self.secrets_path = secrets_path or PROVIDER_SECRETS_PATH
        self.dotenv_path = dotenv_path or DOTENV_PATH
        self.config_path.parent.mkdir(parents=True, exist_ok=True)
        self._dotenv_cache: dict[str, str] = _parse_dotenv_file(self.dotenv_path)
        self._revoked_providers: set[str] = set()
        self._gw_lock = threading.RLock()
        self._cb_state: dict[str, dict[str, Any]] = {}
        self._run_tokens: dict[str, int] = {}
        self._run_clients: dict[str, httpx.Client] = {}
        self._state = self._load_or_init_config()

    def _load_secrets(self) -> dict[str, str]:
        if not self.secrets_path.is_file():
            return {}
        try:
            data = json.loads(self.secrets_path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return {str(k): str(v) for k, v in data.items() if v}
        except (OSError, json.JSONDecodeError):
            pass
        return {}

    def _save_secrets(self, secrets: dict[str, str]) -> None:
        self.secrets_path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.secrets_path.with_suffix(".tmp")
        tmp.write_text(json.dumps(secrets, ensure_ascii=False, indent=2), encoding="utf-8")
        try:
            os.chmod(tmp, 0o600)
        except OSError:
            pass
        os.replace(tmp, self.secrets_path)
        try:
            os.chmod(self.secrets_path, 0o600)
        except OSError:
            pass

    def _resolve_env_override(self, env_name: str) -> tuple[str | None, str]:
        v_env = os.environ.get(env_name)
        if v_env and v_env.strip():
            return v_env.strip(), "env"
        v_dot = self._dotenv_cache.get(env_name)
        if v_dot and v_dot.strip():
            return v_dot.strip(), "dotenv"
        return None, "none"

    def _load_or_init_config(self) -> dict[str, Any]:
        providers: dict[str, dict[str, Any]] = {}
        for pid, preset in DEFAULT_PRESETS.items():
            entry = {
                "provider_id": pid,
                "name": preset["name"],
                "base_url": preset["base_url"],
                "model": preset["model"],
                "supports_vision": preset["supports_vision"],
                "requires_key": preset["requires_key"],
                "status": "UNCONFIGURED",
                "last_probe_at": None,
                "last_probe_msg": "",
                "base_url_changed": False,
            }
            # 启动自动应用 .env / 环境变量中的 base_url 与 model
            env_url, _ = self._resolve_env_override(preset["env_base_url"])
            if env_url:
                try:
                    entry["base_url"] = validate_base_url(env_url)
                except ValueError:
                    pass
            env_model, _ = self._resolve_env_override(preset["env_model"])
            if env_model:
                entry["model"] = env_model
            providers[pid] = entry

        role_overrides: dict[str, Any] = {r: None for r in AGENT_ROLES}
        vision_env_model, _ = self._resolve_env_override("VISION_MODEL")
        if vision_env_model:
            role_overrides["vision"] = {"provider_id": "deepseek", "model": vision_env_model}

        state: dict[str, Any] = {
            "default_provider_id": "deepseek",
            "providers": providers,
            "role_overrides": role_overrides,
            "fallback_order": [],
            "token_budget_per_run": DEFAULT_TOKEN_BUDGET_PER_RUN,
            "updated_at": utc_now_iso(),
        }

        if self.config_path.is_file():
            try:
                saved = json.loads(self.config_path.read_text(encoding="utf-8"))
                if isinstance(saved, dict):
                    if saved.get("default_provider_id") in providers:
                        state["default_provider_id"] = saved["default_provider_id"]
                    if isinstance(saved.get("fallback_order"), list):
                        state["fallback_order"] = [
                            str(x) for x in saved["fallback_order"] if str(x) in providers
                        ]
                    if isinstance(saved.get("token_budget_per_run"), (int, float)):
                        tb = int(saved["token_budget_per_run"])
                        if tb == 0 or tb >= 1000:
                            state["token_budget_per_run"] = tb
                    for pid, pval in (saved.get("providers") or {}).items():
                        if pid in providers and isinstance(pval, dict):
                            for k in ("base_url", "model", "status", "last_probe_at", "last_probe_msg", "base_url_changed", "user_key_override"):
                                if k in pval and pval[k] is not None:
                                    providers[pid][k] = pval[k]
                    for role in AGENT_ROLES:
                        ov = (saved.get("role_overrides") or {}).get(role)
                        if isinstance(ov, dict) and ov.get("provider_id") in providers:
                            role_overrides[role] = {
                                "provider_id": ov["provider_id"],
                                "model": str(ov.get("model") or providers[ov["provider_id"]]["model"]),
                            }
            except (OSError, json.JSONDecodeError):
                pass
        return state

    def _save_config(self) -> None:
        self._state["updated_at"] = utc_now_iso()
        tmp = self.config_path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self._state, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(tmp, self.config_path)

    def _get_effective_key(self, provider_id: str) -> tuple[str | None, str]:
        """按优先级解析凭据：系统环境变量 > 根目录 .env > 本地 0600 密钥文件。

        若用户显式撤销或修改 base_url 清空，则不再回退旧凭据，直到重新提交新 Key。
        若用户通过配置接口主动提交新 Key，则以本次提交的受保护密钥文件为准。
        """
        p = self._state["providers"].get(provider_id)
        if not p:
            return None, "none"
        if provider_id in self._revoked_providers or p.get("base_url_changed"):
            return None, "none"
        secrets = self._load_secrets()
        if p.get("user_key_override") and provider_id in secrets and secrets[provider_id]:
            return secrets[provider_id], "secrets_file"
        preset = DEFAULT_PRESETS[provider_id]
        val, src = self._resolve_env_override(preset["env_key"])
        if val:
            return val, src
        if provider_id in secrets and secrets[provider_id]:
            return secrets[provider_id], "secrets_file"
        return None, "none"

    def _is_circuit_open(self, provider_id: str) -> tuple[bool, int]:
        with self._gw_lock:
            st = self._cb_state.get(provider_id)
            if not st:
                return False, 0
            rem = float(st.get("open_until", 0.0)) - time.monotonic()
            if rem > 0:
                return True, int(rem + 0.999)
            return False, 0

    def _record_cb_success(self, provider_id: str) -> None:
        with self._gw_lock:
            self._cb_state[provider_id] = {"failures": 0, "open_until": 0.0}

    def _record_cb_failure(self, provider_id: str) -> bool:
        with self._gw_lock:
            st = self._cb_state.setdefault(provider_id, {"failures": 0, "open_until": 0.0})
            st["failures"] = int(st.get("failures", 0)) + 1
            if st["failures"] >= CIRCUIT_FAILURE_THRESHOLD:
                st["open_until"] = time.monotonic() + CIRCUIT_COOLDOWN_S
                return True
            return False

    def reset_circuit(self, provider_id: str | None = None) -> None:
        with self._gw_lock:
            if provider_id is None:
                self._cb_state.clear()
            else:
                self._cb_state[provider_id] = {"failures": 0, "open_until": 0.0}

    def get_run_token_usage(self, run_id: str | None) -> int:
        if not run_id:
            return 0
        with self._gw_lock:
            if run_id in self._run_tokens:
                return self._run_tokens[run_id]
        if self.storage:
            calls = self.storage.list_llm_calls(run_id)
            total = sum(int(c.get("prompt_tokens") or 0) + int(c.get("completion_tokens") or 0) for c in calls)
            with self._gw_lock:
                self._run_tokens[run_id] = total
            return total
        return 0

    def _add_run_tokens(self, run_id: str | None, delta: int) -> None:
        if not run_id or delta <= 0:
            return
        with self._gw_lock:
            self._run_tokens[run_id] = self._run_tokens.get(run_id, 0) + delta

    def _get_or_create_run_client(self, run_id: str | None, timeout_s: float) -> tuple[httpx.Client, bool]:
        """同一 run 内复用长连接池；无 run_id（如探活）返回一次性客户端。"""
        if not run_id:
            return httpx.Client(timeout=timeout_s), True
        with self._gw_lock:
            cli = self._run_clients.get(run_id)
            if cli is None or cli.is_closed:
                cli = httpx.Client(
                    timeout=timeout_s,
                    limits=httpx.Limits(
                        max_keepalive_connections=8,
                        max_connections=16,
                        keepalive_expiry=15.0,
                    ),
                )
                self._run_clients[run_id] = cli
            else:
                cli.timeout = httpx.Timeout(timeout_s)
            return cli, False

    def close_run_client(self, run_id: str | None) -> None:
        """终止或完成运行后立即关闭该 run 的长连接（可瞬断正在阻塞的 HTTP 请求）。"""
        if not run_id:
            return
        with self._gw_lock:
            cli = self._run_clients.pop(run_id, None)
        if cli is not None:
            try:
                cli.close()
            except Exception:
                pass

    def get_public_state(self) -> dict[str, Any]:
        """返回前端可安全消费的脱敏供应商列表（绝不含明文 Key）。"""
        items: list[dict[str, Any]] = []
        for pid in DEFAULT_PRESETS:
            p = self._state["providers"][pid]
            key, source = self._get_effective_key(pid)
            configured = bool(key) or (not p["requires_key"])
            status = p.get("status", "UNCONFIGURED")
            if pid in self._revoked_providers and not key:
                status = "REVOKED"
            elif not configured:
                status = "UNCONFIGURED"
            elif status in ("UNCONFIGURED", "REVOKED"):
                status = "CONFIGURED"
            cb_open, cb_rem = self._is_circuit_open(pid)
            with self._gw_lock:
                cb_fail = int((self._cb_state.get(pid) or {}).get("failures", 0))
            items.append(
                {
                    "provider_id": pid,
                    "name": p["name"],
                    "base_url": p["base_url"],
                    "model": p["model"],
                    "supports_vision": bool(p["supports_vision"]),
                    "requires_key": bool(p["requires_key"]),
                    "configured": configured,
                    "key_masked": mask_api_key(key) if key else ("本地免密钥" if not p["requires_key"] else ""),
                    "key_source": source if key else ("local_none" if not p["requires_key"] else "none"),
                    "status": status,
                    "last_probe_at": p.get("last_probe_at"),
                    "last_probe_msg": p.get("last_probe_msg", ""),
                    "circuit_open": cb_open,
                    "circuit_remaining_s": cb_rem,
                    "consecutive_failures": cb_fail,
                }
            )
        return {
            "default_provider_id": self._state["default_provider_id"],
            "providers": items,
            "role_overrides": dict(self._state["role_overrides"]),
            "fallback_order": list(self._state.get("fallback_order") or []),
            "token_budget_per_run": int(self._state.get("token_budget_per_run", DEFAULT_TOKEN_BUDGET_PER_RUN)),
            "updated_at": self._state["updated_at"],
        }

    def update_provider(self, payload: dict[str, Any]) -> dict[str, Any]:
        """更新供应商配置、分角色路由或撤销密钥；修改 base_url 强制清空旧 Key。"""
        pid = str(payload.get("provider_id") or self._state["default_provider_id"]).strip()
        if pid not in self._state["providers"]:
            raise ValueError(f"不支持的供应商标识：{pid}")
        p = self._state["providers"][pid]
        secrets = self._load_secrets()
        cleared_old_key = False
        msg = "配置已保存"

        if payload.get("default_provider_id"):
            dpid = str(payload["default_provider_id"]).strip()
            if dpid not in self._state["providers"]:
                raise ValueError(f"不支持的默认供应商：{dpid}")
            self._state["default_provider_id"] = dpid

        if payload.get("revoke_key"):
            secrets.pop(pid, None)
            self._save_secrets(secrets)
            self._revoked_providers.add(pid)
            p["user_key_override"] = False
            p["status"] = "REVOKED"
            p["last_probe_msg"] = "密钥已手动撤销清空"
            cleared_old_key = True
            msg = "已清空并撤销该供应商密钥"
            if self.storage:
                self.storage.append_llm_call(
                    {
                        "call_id": f"audit_{uuid.uuid4().hex[:12]}",
                        "run_id": None,
                        "round": 0,
                        "agent_role": "config_audit",
                        "provider": pid,
                        "model": p["model"],
                        "base_url": p["base_url"],
                        "status": "revoked",
                        "input_digest": "revoke_key",
                        "output_digest": "cleared",
                    }
                )
        else:
            new_url_raw = payload.get("base_url")
            new_key = (payload.get("api_key") or "").strip()
            if new_url_raw is not None and str(new_url_raw).strip():
                new_url = validate_base_url(str(new_url_raw))
                if new_url != p["base_url"]:
                    p["base_url"] = new_url
                    # 强制清空旧 Key（Ollama 本地免密除外）
                    if p["requires_key"] and not new_key:
                        secrets.pop(pid, None)
                        self._save_secrets(secrets)
                        self._revoked_providers.add(pid)
                        p["base_url_changed"] = True
                        p["user_key_override"] = False
                        p["status"] = "UNCONFIGURED"
                        p["last_probe_msg"] = "端点地址已变更，旧密钥已自动清空，请重新填写新密钥"
                        cleared_old_key = True
                        msg = "端点地址已变更，为防止凭据外泄已强制清空旧密钥，请重新输入新密钥"
                    else:
                        p["base_url_changed"] = False

            if payload.get("model") is not None and str(payload["model"]).strip():
                p["model"] = str(payload["model"]).strip()

            if new_key:
                secrets[pid] = new_key
                self._save_secrets(secrets)
                self._revoked_providers.discard(pid)
                p["base_url_changed"] = False
                p["user_key_override"] = True
                p["status"] = "CONFIGURED"
                p["last_probe_msg"] = "凭据已更新，待探活"

        if isinstance(payload.get("role_overrides"), dict):
            for role, ov in payload["role_overrides"].items():
                if role not in AGENT_ROLES:
                    continue
                if ov is None or ov == "":
                    self._state["role_overrides"][role] = None
                elif isinstance(ov, str):
                    ov_pid = ov.strip()
                    if not ov_pid:
                        self._state["role_overrides"][role] = None
                    elif ov_pid not in self._state["providers"]:
                        raise ValueError(f"角色 {role} 指定了未知供应商：{ov_pid}")
                    else:
                        ov_model = str(self._state["providers"][ov_pid]["model"]).strip()
                        self._state["role_overrides"][role] = {"provider_id": ov_pid, "model": ov_model}
                elif isinstance(ov, dict):
                    ov_pid = str(ov.get("provider_id") or "").strip()
                    if not ov_pid:
                        self._state["role_overrides"][role] = None
                    elif ov_pid not in self._state["providers"]:
                        raise ValueError(f"角色 {role} 指定了未知供应商：{ov_pid}")
                    else:
                        ov_model = str(ov.get("model") or self._state["providers"][ov_pid]["model"]).strip()
                        self._state["role_overrides"][role] = {"provider_id": ov_pid, "model": ov_model}
                else:
                    raise ValueError(f"角色 {role} 的路由配置格式无效")
        elif payload.get("role_overrides") is not None:
            raise ValueError("分角色路由配置必须为键值对象")

        if "fallback_order" in payload and payload["fallback_order"] is not None:
            fb_raw = payload["fallback_order"]
            if not isinstance(fb_raw, list):
                raise ValueError("主备故障转移链必须为供应商列表")
            deduped: list[str] = []
            for item in fb_raw:
                fb_pid = str(item).strip()
                if not fb_pid:
                    continue
                if fb_pid not in self._state["providers"]:
                    raise ValueError(f"备用链包含未知供应商：{fb_pid}")
                if fb_pid not in deduped:
                    deduped.append(fb_pid)
            self._state["fallback_order"] = deduped

        if "token_budget_per_run" in payload and payload["token_budget_per_run"] is not None:
            try:
                tb = int(payload["token_budget_per_run"])
            except (TypeError, ValueError):
                raise ValueError("单次运行令牌预算必须为非负整数")
            if tb < 0 or (0 < tb < 1000):
                raise ValueError("单次运行令牌预算须为 0（不限）或不低于 1000")
            self._state["token_budget_per_run"] = tb

        if payload.get("reset_circuit"):
            self.reset_circuit(pid)

        self._save_config()
        res = self.get_public_state()
        res["cleared_old_key"] = cleared_old_key
        res["message"] = msg
        return res

    def resolve_route(self, agent_role: str) -> dict[str, Any]:
        """解析指定 Agent 角色命中的供应商、模型、地址与凭据（仅服务端内部使用）。"""
        ov = self._state["role_overrides"].get(agent_role)
        if isinstance(ov, dict) and ov.get("provider_id") in self._state["providers"]:
            pid = ov["provider_id"]
            p = self._state["providers"][pid]
            model = ov.get("model") or p["model"]
        else:
            pid = self._state["default_provider_id"]
            p = self._state["providers"][pid]
            model = p["model"]
        key, source = self._get_effective_key(pid)
        return {
            "provider_id": pid,
            "name": p["name"],
            "base_url": p["base_url"],
            "model": model,
            "api_key": key,
            "key_source": source,
            "requires_key": bool(p["requires_key"]),
            "supports_vision": bool(p["supports_vision"]),
        }

    def has_configured_route(self, agent_role: str = "planner") -> bool:
        route = self.resolve_route(agent_role)
        return bool(route["api_key"]) or (not route["requires_key"])

    def _classify_http_error(self, exc: Exception | None, status_code: int | None = None) -> tuple[str, str]:
        if status_code is not None:
            if status_code in (401, 403):
                return "auth_401", ERROR_ZH_MAP["auth_401"]
            if status_code == 429:
                return "rate_429", ERROR_ZH_MAP["rate_429"]
            if status_code >= 500:
                return "server_5xx", ERROR_ZH_MAP["server_5xx"]
            return "bad_response", f"模型服务返回异常状态码 {status_code}"
        if isinstance(exc, httpx.TimeoutException):
            return "timeout", ERROR_ZH_MAP["timeout"]
        if isinstance(exc, httpx.HTTPError):
            return "network", ERROR_ZH_MAP["network"]
        return "bad_response", ERROR_ZH_MAP["bad_response"]

    def _build_route_for_provider(self, pid: str) -> dict[str, Any]:
        p = self._state["providers"][pid]
        key, source = self._get_effective_key(pid)
        return {
            "provider_id": pid,
            "name": p["name"],
            "base_url": p["base_url"],
            "model": p["model"],
            "api_key": key,
            "key_source": source,
            "requires_key": bool(p["requires_key"]),
            "supports_vision": bool(p["supports_vision"]),
        }

    def _build_candidate_routes(
        self,
        agent_role: str,
        route_override: dict[str, Any] | None,
    ) -> list[dict[str, Any]]:
        primary = route_override or self.resolve_route(agent_role)
        routes = [primary]
        if route_override is not None or agent_role == "probe":
            return routes
        seen = {primary["provider_id"]}
        for fb_pid in self._state.get("fallback_order") or []:
            if fb_pid in seen or fb_pid not in self._state["providers"]:
                continue
            p_meta = self._state["providers"][fb_pid]
            cand = self._build_route_for_provider(fb_pid)
            # 免密钥本地供应商（如 ollama）仅在探活通过（VERIFIED）时才允许加入自动回退，防止未启动的本地服务劫持真实报错
            if cand["api_key"] or (not cand["requires_key"] and p_meta.get("status") == "VERIFIED"):
                routes.append(cand)
                seen.add(fb_pid)
        return routes

    def _attempt_single_route(
        self,
        route: dict[str, Any],
        agent_role: str,
        messages: list[dict[str, Any]],
        *,
        run_id: str | None,
        round_num: int,
        temperature: float,
        max_tokens: int,
        timeout_s: float,
        max_retries: int,
        response_format: dict[str, Any] | None,
        in_digest: str,
        cancel_event: threading.Event | None,
    ) -> dict[str, Any]:
        pid = route["provider_id"]
        model = route["model"]
        base_url = route["base_url"].rstrip("/")
        api_key = route.get("api_key")
        requires_key = route.get("requires_key", True)
        call_id = f"call_{uuid.uuid4().hex[:12]}"

        if cancel_event is not None and cancel_event.is_set():
            raise ProviderCallError("cancelled", ERROR_ZH_MAP["cancelled"], 0)

        if requires_key and not api_key:
            self._record_call(
                call_id, run_id, round_num, agent_role, pid, model, base_url,
                0, 0, 0, "error", "no_key", in_digest, ""
            )
            raise ProviderCallError("no_key", ERROR_ZH_MAP["no_key"], 0)

        endpoint = f"{base_url}/chat/completions"
        headers = {"Content-Type": "application/json"}
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"

        body: dict[str, Any] = {
            "model": model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        if response_format:
            body["response_format"] = response_format

        last_err_code = "network"
        last_err_msg = ERROR_ZH_MAP["network"]
        t0 = time.monotonic()

        req_retries = max(0, int(max_retries))
        net_retries_left = min(3, max(req_retries, 3)) if req_retries > 0 else 0
        retry_backoffs = (0.8, 1.8, 3.2)
        retry_attempt = 0
        dropped_response_format = False
        expanded_tokens = False

        while True:
            if cancel_event is not None and cancel_event.is_set():
                raise ProviderCallError("cancelled", ERROR_ZH_MAP["cancelled"], int((time.monotonic() - t0) * 1000))

            client, ephemeral = self._get_or_create_run_client(run_id, timeout_s)
            done_evt = threading.Event()
            watcher: threading.Thread | None = None
            if cancel_event is not None:
                def _watch_cancel(cli: httpx.Client = client) -> None:
                    while not done_evt.is_set():
                        if cancel_event.wait(0.08):
                            try:
                                cli.close()
                            except Exception:
                                pass
                            return
                watcher = threading.Thread(target=_watch_cancel, daemon=True)
                watcher.start()

            try:
                resp = client.post(endpoint, headers=headers, json=body)
            except Exception as exc:
                done_evt.set()
                if watcher is not None:
                    watcher.join(timeout=0.15)
                if ephemeral:
                    try:
                        client.close()
                    except Exception:
                        pass
                if cancel_event is not None and cancel_event.is_set():
                    raise ProviderCallError("cancelled", ERROR_ZH_MAP["cancelled"], int((time.monotonic() - t0) * 1000))
                last_err_code, last_err_msg = self._classify_http_error(exc, None)
                if last_err_code in ("timeout", "network") and net_retries_left > 0:
                    net_retries_left -= 1
                    delay_s = retry_backoffs[min(retry_attempt, len(retry_backoffs) - 1)]
                    retry_attempt += 1
                    # 强制丢弃半断开的长连接池，重试时重建全新 TLS 连接
                    if not ephemeral and run_id:
                        self.close_run_client(run_id)
                    if cancel_event is not None:
                        if cancel_event.wait(delay_s):
                            raise ProviderCallError("cancelled", ERROR_ZH_MAP["cancelled"], int((time.monotonic() - t0) * 1000))
                    else:
                        time.sleep(delay_s)
                    continue
                break
            else:
                done_evt.set()
                if watcher is not None:
                    watcher.join(timeout=0.15)
                if ephemeral:
                    try:
                        client.close()
                    except Exception:
                        pass

            if cancel_event is not None and cancel_event.is_set():
                raise ProviderCallError("cancelled", ERROR_ZH_MAP["cancelled"], int((time.monotonic() - t0) * 1000))

            latency_ms = int((time.monotonic() - t0) * 1000)
            if resp.status_code == 200:
                try:
                    data = resp.json()
                except (ValueError, TypeError):
                    last_err_code, last_err_msg = "bad_response", ERROR_ZH_MAP["bad_response"]
                    break
                if not isinstance(data, dict):
                    last_err_code, last_err_msg = "bad_response", ERROR_ZH_MAP["bad_response"]
                    break
                choices = data.get("choices") or []
                if not choices:
                    last_err_code, last_err_msg = "bad_response", ERROR_ZH_MAP["bad_response"]
                    break
                choice0 = choices[0] or {}
                finish_reason = choice0.get("finish_reason")
                content = (choice0.get("message") or {}).get("content", "")
                if isinstance(content, list):
                    content = "".join(
                        str(part.get("text", "")) for part in content if isinstance(part, dict)
                    )
                content_str = str(content or "")
                usage = data.get("usage") or {}
                pt = int(usage.get("prompt_tokens") or 0)
                ct = int(usage.get("completion_tokens") or 0)
                reasoning_tokens = int(
                    (usage.get("completion_tokens_details") or {}).get("reasoning_tokens") or 0
                )

                # 推理截断自愈保护：思考模型在 max_tokens 内耗尽预算导致空内容或结构化输出截断时自动扩容重试一次
                if (
                    finish_reason == "length"
                    and agent_role != "probe"
                    and (not content_str.strip() or response_format is not None)
                    and int(body["max_tokens"]) < 8192
                    and not expanded_tokens
                ):
                    body["max_tokens"] = min(8192, int(body["max_tokens"]) * 2)
                    expanded_tokens = True
                    continue

                self._record_call(
                    call_id, run_id, round_num, agent_role, pid, model, base_url,
                    pt, ct, latency_ms, "ok", None, in_digest, _digest_text(content_str)
                )
                self._add_run_tokens(run_id, pt + ct)
                self._record_cb_success(pid)
                if pid in self._state["providers"]:
                    self._state["providers"][pid]["status"] = "VERIFIED"
                return {
                    "call_id": call_id,
                    "provider_id": pid,
                    "model": model,
                    "content": content_str,
                    "prompt_tokens": pt,
                    "completion_tokens": ct,
                    "reasoning_tokens": reasoning_tokens,
                    "finish_reason": finish_reason,
                    "latency_ms": latency_ms,
                }

            if resp.status_code == 400 and "response_format" in body and not dropped_response_format:
                body.pop("response_format", None)
                dropped_response_format = True
                continue

            last_err_code, last_err_msg = self._classify_http_error(None, resp.status_code)
            if resp.status_code in (429,) or resp.status_code >= 500:
                if net_retries_left > 0:
                    net_retries_left -= 1
                    delay_s = retry_backoffs[min(retry_attempt, len(retry_backoffs) - 1)]
                    retry_attempt += 1
                    if not ephemeral and run_id:
                        self.close_run_client(run_id)
                    if cancel_event is not None:
                        if cancel_event.wait(delay_s):
                            raise ProviderCallError("cancelled", ERROR_ZH_MAP["cancelled"], int((time.monotonic() - t0) * 1000))
                    else:
                        time.sleep(delay_s)
                    continue
            break

        latency_ms = int((time.monotonic() - t0) * 1000)
        self._record_call(
            call_id, run_id, round_num, agent_role, pid, model, base_url,
            0, 0, latency_ms, "error", last_err_code, in_digest, ""
        )
        if last_err_code in ("rate_429", "server_5xx", "timeout", "network"):
            self._record_cb_failure(pid)
        if pid in self._state["providers"] and last_err_code in ("auth_401", "network", "timeout", "rate_429", "server_5xx"):
            self._state["providers"][pid]["status"] = "DEGRADED"
        raise ProviderCallError(last_err_code, last_err_msg, latency_ms)

    def chat_completion(
        self,
        agent_role: str,
        messages: list[dict[str, Any]],
        *,
        run_id: str | None = None,
        round_num: int = 0,
        temperature: float = 0.0,
        max_tokens: int = 2048,
        timeout_s: float = 25.0,
        max_retries: int = 2,
        response_format: dict[str, Any] | None = None,
        route_override: dict[str, Any] | None = None,
        cancel_event: threading.Event | None = None,
    ) -> dict[str, Any]:
        """高可用模型网关总出口：支持长连接复用、令牌预算护栏、熔断跳过、主备故障转移与取消瞬断。"""
        if cancel_event is not None and cancel_event.is_set():
            raise ProviderCallError("cancelled", ERROR_ZH_MAP["cancelled"], 0)

        # 单次运行令牌预算护栏
        budget = int(self._state.get("token_budget_per_run", DEFAULT_TOKEN_BUDGET_PER_RUN))
        if run_id and agent_role != "probe" and budget > 0:
            used = self.get_run_token_usage(run_id)
            if used >= budget:
                primary = route_override or self.resolve_route(agent_role)
                in_digest = _digest_text(json.dumps(messages, ensure_ascii=False))
                self._record_call(
                    f"call_{uuid.uuid4().hex[:12]}",
                    run_id,
                    round_num,
                    agent_role,
                    primary["provider_id"],
                    primary["model"],
                    primary["base_url"],
                    0,
                    0,
                    0,
                    "error",
                    "budget_exceeded",
                    in_digest,
                    "",
                )
                raise ProviderCallError(
                    "budget_exceeded",
                    f"本次运行模型令牌消耗（{used}）已达预算上限（{budget}），已自动拦截",
                    0,
                )

        in_digest = _digest_text(json.dumps(messages, ensure_ascii=False))
        candidates = self._build_candidate_routes(agent_role, route_override)
        attempted: list[str] = []
        last_exc: ProviderCallError | None = None

        for idx, cand in enumerate(candidates):
            pid = cand["provider_id"]
            if agent_role != "probe":
                cb_open, cb_rem = self._is_circuit_open(pid)
                if cb_open:
                    last_exc = ProviderCallError(
                        "circuit_open",
                        f"供应商 {cand['name']} 处于熔断冷却期（剩余约 {cb_rem} 秒）",
                        0,
                    )
                    if idx < len(candidates) - 1:
                        continue
                    raise last_exc

            attempted.append(pid)
            try:
                res = self._attempt_single_route(
                    cand,
                    agent_role,
                    messages,
                    run_id=run_id,
                    round_num=round_num,
                    temperature=temperature,
                    max_tokens=max_tokens,
                    timeout_s=timeout_s,
                    max_retries=max_retries,
                    response_format=response_format,
                    in_digest=in_digest,
                    cancel_event=cancel_event,
                )
                res["fallback_used"] = idx > 0
                res["attempted_providers"] = attempted
                return res
            except ProviderCallError as exc:
                last_exc = exc
                if exc.error_code in ("cancelled", "budget_exceeded"):
                    raise
                # 主力异常且存在备用供应商时自动切换
                if idx < len(candidates) - 1 and exc.error_code in (
                    "rate_429",
                    "server_5xx",
                    "timeout",
                    "network",
                    "auth_401",
                    "no_key",
                ):
                    continue
                raise

        if last_exc is not None:
            raise last_exc
        raise ProviderCallError("network", ERROR_ZH_MAP["network"], 0)

    def probe_provider(self, payload: dict[str, Any]) -> dict[str, Any]:
        """联通探活：若传入不同 base_url 且未传新 api_key，强制拒绝复用旧 Key。"""
        pid = str(payload.get("provider_id") or self._state["default_provider_id"]).strip()
        if pid not in self._state["providers"]:
            raise ValueError(f"不支持的供应商标识：{pid}")
        p = self._state["providers"][pid]
        saved_url = p["base_url"]
        target_url = validate_base_url(str(payload.get("base_url") or saved_url))
        target_model = str(payload.get("model") or p["model"]).strip()
        provided_key = (payload.get("api_key") or "").strip()

        if target_url != saved_url and p["requires_key"] and not provided_key:
            raise ValueError("修改端点地址时禁止复用旧密钥，请重新输入新密钥后再探活")

        if provided_key:
            effective_key = provided_key
        else:
            effective_key, _ = self._get_effective_key(pid)

        route = {
            "provider_id": pid,
            "name": p["name"],
            "base_url": target_url,
            "model": target_model,
            "api_key": effective_key,
            "requires_key": bool(p["requires_key"]),
        }

        try:
            res = self.chat_completion(
                "probe",
                [{"role": "user", "content": "请回复OK"}],
                max_tokens=8,
                temperature=0.0,
                timeout_s=20.0,
                route_override=route,
            )
            p["status"] = "VERIFIED"
            p["last_probe_at"] = utc_now_iso()
            p["last_probe_msg"] = f"联通正常（{res['latency_ms']} ms）"
            self.reset_circuit(pid)
            self._save_config()
            return {
                "ok": True,
                "provider_id": pid,
                "model": target_model,
                "status": "VERIFIED",
                "error_code": None,
                "latency_ms": res["latency_ms"],
                "message": f"联通探活成功（耗时 {res['latency_ms']} ms）",
                "key_masked": mask_api_key(effective_key) if effective_key else "本地免密钥",
            }
        except ProviderCallError as exc:
            p["status"] = "DEGRADED" if effective_key else "UNCONFIGURED"
            p["last_probe_at"] = utc_now_iso()
            p["last_probe_msg"] = exc.message_zh
            self._save_config()
            return {
                "ok": False,
                "provider_id": pid,
                "model": target_model,
                "status": p["status"],
                "error_code": exc.error_code,
                "latency_ms": exc.latency_ms,
                "message": exc.message_zh,
                "key_masked": mask_api_key(effective_key) if effective_key else "",
            }

    def _record_call(
        self,
        call_id: str,
        run_id: str | None,
        round_num: int,
        agent_role: str,
        provider: str,
        model: str,
        base_url: str,
        prompt_tokens: int,
        completion_tokens: int,
        latency_ms: int,
        status: str,
        error_code: str | None,
        input_digest: str,
        output_digest: str,
    ) -> None:
        if not self.storage:
            return
        self.storage.append_llm_call(
            {
                "call_id": call_id,
                "run_id": run_id,
                "round": round_num,
                "agent_role": agent_role,
                "provider": provider,
                "model": model,
                "base_url": base_url,
                "prompt_tokens": prompt_tokens,
                "completion_tokens": completion_tokens,
                "latency_ms": latency_ms,
                "status": status,
                "error_code": error_code,
                "input_digest": input_digest,
                "output_digest": output_digest,
            }
        )
