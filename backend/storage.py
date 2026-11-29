# -*- coding: utf-8 -*-
"""单文件 SQLite WAL 审计与只追加存储层（data/runs.db 五张核心表）。"""

from __future__ import annotations

import json
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DB_PATH = PROJECT_ROOT / "data" / "runs.db"
TERMINAL_STATES = frozenset({"DELIVERED", "FAILED", "CANCELLED"})


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


class AuditStorage:
    """单文件 SQLite WAL 存储，提供 runs/events/llm_calls/code_revisions/artifacts 五表访问。"""

    def __init__(self, db_path: Path | str | None = None) -> None:
        self.db_path = Path(db_path) if db_path is not None else DEFAULT_DB_PATH
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), timeout=30.0, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA synchronous=NORMAL;")
        conn.execute("PRAGMA foreign_keys=ON;")
        return conn

    def _init_schema(self) -> None:
        with self._lock, self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS runs (
                    id TEXT PRIMARY KEY,
                    dataset_id TEXT NOT NULL,
                    dataset_name TEXT NOT NULL DEFAULT '',
                    input_sha256 TEXT NOT NULL,
                    rules_version TEXT NOT NULL,
                    status TEXT NOT NULL,
                    rounds INTEGER NOT NULL DEFAULT 0,
                    fault_mode TEXT DEFAULT NULL,
                    started_at TEXT NOT NULL,
                    ended_at TEXT DEFAULT NULL,
                    duration_s REAL DEFAULT NULL,
                    is_archived INTEGER NOT NULL DEFAULT 0,
                    is_preset INTEGER NOT NULL DEFAULT 0,
                    preset_label TEXT NOT NULL DEFAULT '',
                    summary_json TEXT NOT NULL DEFAULT '{}',
                    vision_json TEXT NOT NULL DEFAULT '[]',
                    reviews_json TEXT NOT NULL DEFAULT '[]',
                    error_code TEXT DEFAULT NULL,
                    error_message TEXT DEFAULT NULL
                );

                CREATE TABLE IF NOT EXISTS events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    seq INTEGER NOT NULL,
                    run_id TEXT NOT NULL,
                    type TEXT NOT NULL,
                    round INTEGER NOT NULL DEFAULT 0,
                    state TEXT NOT NULL,
                    payload_json TEXT NOT NULL DEFAULT '{}',
                    msg TEXT NOT NULL,
                    elapsed_s REAL NOT NULL DEFAULT 0.0,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (run_id) REFERENCES runs(id)
                );
                CREATE UNIQUE INDEX IF NOT EXISTS idx_events_run_seq ON events(run_id, seq);

                CREATE TABLE IF NOT EXISTS llm_calls (
                    call_id TEXT PRIMARY KEY,
                    run_id TEXT DEFAULT NULL,
                    round INTEGER NOT NULL DEFAULT 0,
                    agent_role TEXT NOT NULL,
                    provider TEXT NOT NULL,
                    model TEXT NOT NULL,
                    base_url TEXT NOT NULL DEFAULT '',
                    prompt_tokens INTEGER NOT NULL DEFAULT 0,
                    completion_tokens INTEGER NOT NULL DEFAULT 0,
                    latency_ms INTEGER NOT NULL DEFAULT 0,
                    status TEXT NOT NULL,
                    error_code TEXT DEFAULT NULL,
                    input_digest TEXT NOT NULL DEFAULT '',
                    output_digest TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_llm_calls_run ON llm_calls(run_id);

                CREATE TABLE IF NOT EXISTS code_revisions (
                    rev_id INTEGER PRIMARY KEY AUTOINCREMENT,
                    run_id TEXT NOT NULL,
                    round INTEGER NOT NULL,
                    code_text TEXT NOT NULL,
                    line_count INTEGER NOT NULL,
                    rule_anchors_json TEXT NOT NULL DEFAULT '[]',
                    ast_passed INTEGER NOT NULL DEFAULT 0,
                    ast_errors_json TEXT NOT NULL DEFAULT '[]',
                    diff_from_prev TEXT NOT NULL DEFAULT '',
                    exit_code INTEGER DEFAULT NULL,
                    exec_ms INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (run_id) REFERENCES runs(id)
                );
                CREATE INDEX IF NOT EXISTS idx_code_rev_run ON code_revisions(run_id, round);

                CREATE TABLE IF NOT EXISTS artifacts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    run_id TEXT NOT NULL,
                    name TEXT NOT NULL,
                    rel_path TEXT NOT NULL,
                    sha256 TEXT NOT NULL,
                    bytes INTEGER NOT NULL,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY (run_id) REFERENCES runs(id)
                );
                CREATE UNIQUE INDEX IF NOT EXISTS idx_artifacts_run_name ON artifacts(run_id, name);
                """
            )

    def recover_interrupted_runs(self) -> list[str]:
        """服务启动时将遗留的非终态任务收敛为 FAILED（服务中断）。"""
        now = utc_now_iso()
        recovered: list[str] = []
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT id, status, rounds FROM runs WHERE status NOT IN ('DELIVERED', 'FAILED', 'CANCELLED')"
            ).fetchall()
            for row in rows:
                rid = str(row["id"])
                recovered.append(rid)
                conn.execute(
                    """
                    UPDATE runs
                    SET status = 'FAILED',
                        ended_at = COALESCE(ended_at, ?),
                        error_code = COALESCE(error_code, 'E-INTERRUPT'),
                        error_message = 'FAILED（服务中断）：服务重启自动收敛遗留任务'
                    WHERE id = ?
                    """,
                    (now, rid),
                )
                last_seq_row = conn.execute(
                    "SELECT COALESCE(MAX(seq), 0) AS s FROM events WHERE run_id = ?", (rid,)
                ).fetchone()
                next_seq = int(last_seq_row["s"]) + 1 if last_seq_row else 1
                conn.execute(
                    """
                    INSERT INTO events (seq, run_id, type, round, state, payload_json, msg, elapsed_s, created_at)
                    VALUES (?, ?, 'run.failed', ?, 'FAILED', ?, ?, 0.0, ?)
                    """,
                    (
                        next_seq,
                        rid,
                        int(row["rounds"] or 0),
                        json.dumps({"error_code": "E-INTERRUPT", "reason": "服务中断"}, ensure_ascii=False),
                        "任务终止（E-INTERRUPT）：服务中断，已自动收敛为失败终态",
                        now,
                    ),
                )
        return recovered

    def create_run(
        self,
        run_id: str,
        dataset_id: str,
        dataset_name: str,
        input_sha256: str,
        rules_version: str,
        fault_mode: str | None = None,
        is_preset: bool = False,
        preset_label: str = "",
        vision_items: list[dict[str, Any]] | None = None,
    ) -> dict[str, Any]:
        now = utc_now_iso()
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO runs (
                    id, dataset_id, dataset_name, input_sha256, rules_version,
                    status, rounds, fault_mode, started_at, is_preset, preset_label, vision_json
                ) VALUES (?, ?, ?, ?, ?, 'QUEUED', 0, ?, ?, ?, ?, ?)
                """,
                (
                    run_id,
                    dataset_id,
                    dataset_name,
                    input_sha256,
                    rules_version,
                    fault_mode,
                    now,
                    1 if is_preset else 0,
                    preset_label,
                    json.dumps(vision_items or [], ensure_ascii=False),
                ),
            )
        return self.get_run(run_id) or {}

    def update_run_state(
        self,
        run_id: str,
        status: str,
        *,
        rounds: int | None = None,
        summary: dict[str, Any] | None = None,
        vision_items: list[dict[str, Any]] | None = None,
        reviews: list[dict[str, Any]] | None = None,
        error_code: str | None = None,
        error_message: str | None = None,
        duration_s: float | None = None,
    ) -> None:
        sets = ["status = ?"]
        params: list[Any] = [status]
        if rounds is not None:
            sets.append("rounds = ?")
            params.append(int(rounds))
        if summary is not None:
            sets.append("summary_json = ?")
            params.append(json.dumps(summary, ensure_ascii=False))
        if vision_items is not None:
            sets.append("vision_json = ?")
            params.append(json.dumps(vision_items, ensure_ascii=False))
        if reviews is not None:
            sets.append("reviews_json = ?")
            params.append(json.dumps(reviews, ensure_ascii=False))
        if error_code is not None:
            sets.append("error_code = ?")
            params.append(error_code)
        if error_message is not None:
            sets.append("error_message = ?")
            params.append(error_message)
        if status in TERMINAL_STATES:
            sets.append("ended_at = COALESCE(ended_at, ?)")
            params.append(utc_now_iso())
            if duration_s is not None:
                sets.append("duration_s = ?")
                params.append(round(float(duration_s), 3))
        params.append(run_id)
        with self._lock, self._connect() as conn:
            conn.execute(f"UPDATE runs SET {', '.join(sets)} WHERE id = ?", params)

    def set_archived(self, run_id: str, archived: bool) -> bool:
        with self._lock, self._connect() as conn:
            cur = conn.execute(
                "UPDATE runs SET is_archived = ? WHERE id = ?",
                (1 if archived else 0, run_id),
            )
            return cur.rowcount > 0

    def append_event(
        self,
        run_id: str,
        event_type: str,
        round_num: int,
        state: str,
        payload: dict[str, Any],
        msg: str,
        elapsed_s: float,
    ) -> dict[str, Any]:
        now = utc_now_iso()
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT COALESCE(MAX(seq), 0) AS s FROM events WHERE run_id = ?", (run_id,)
            ).fetchone()
            seq = int(row["s"]) + 1 if row else 1
            conn.execute(
                """
                INSERT INTO events (seq, run_id, type, round, state, payload_json, msg, elapsed_s, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    seq,
                    run_id,
                    event_type,
                    int(round_num),
                    state,
                    json.dumps(payload, ensure_ascii=False),
                    msg,
                    round(float(elapsed_s), 3),
                    now,
                ),
            )
        return {
            "seq": seq,
            "t": round(float(elapsed_s), 3),
            "run_id": run_id,
            "type": event_type,
            "round": int(round_num),
            "state": state,
            "payload": payload,
            "msg": msg,
        }

    def list_events(self, run_id: str, after_seq: int = 0) -> list[dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                """
                SELECT seq, run_id, type, round, state, payload_json, msg, elapsed_s
                FROM events
                WHERE run_id = ? AND seq > ?
                ORDER BY seq ASC
                """,
                (run_id, int(after_seq)),
            ).fetchall()
        return [
            {
                "seq": int(r["seq"]),
                "t": float(r["elapsed_s"]),
                "run_id": str(r["run_id"]),
                "type": str(r["type"]),
                "round": int(r["round"]),
                "state": str(r["state"]),
                "payload": json.loads(r["payload_json"] or "{}"),
                "msg": str(r["msg"]),
            }
            for r in rows
        ]

    def append_llm_call(self, record: dict[str, Any]) -> None:
        now = record.get("created_at") or utc_now_iso()
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO llm_calls (
                    call_id, run_id, round, agent_role, provider, model, base_url,
                    prompt_tokens, completion_tokens, latency_ms, status, error_code,
                    input_digest, output_digest, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(record["call_id"]),
                    record.get("run_id"),
                    int(record.get("round", 0)),
                    str(record.get("agent_role", "unknown")),
                    str(record.get("provider", "")),
                    str(record.get("model", "")),
                    str(record.get("base_url", "")),
                    int(record.get("prompt_tokens", 0)),
                    int(record.get("completion_tokens", 0)),
                    int(record.get("latency_ms", 0)),
                    str(record.get("status", "ok")),
                    record.get("error_code"),
                    str(record.get("input_digest", "")),
                    str(record.get("output_digest", "")),
                    now,
                ),
            )

    def list_llm_calls(self, run_id: str | None = None) -> list[dict[str, Any]]:
        with self._lock, self._connect() as conn:
            if run_id is not None:
                rows = conn.execute(
                    "SELECT * FROM llm_calls WHERE run_id = ? ORDER BY created_at ASC", (run_id,)
                ).fetchall()
            else:
                rows = conn.execute("SELECT * FROM llm_calls ORDER BY created_at DESC LIMIT 200").fetchall()
        return [dict(r) for r in rows]

    def append_code_revision(
        self,
        run_id: str,
        round_num: int,
        code_text: str,
        rule_anchors: list[dict[str, Any]],
        ast_passed: bool,
        ast_errors: list[dict[str, Any]],
        diff_from_prev: str,
        exit_code: int | None = None,
        exec_ms: int = 0,
    ) -> int:
        now = utc_now_iso()
        line_count = len(code_text.splitlines())
        with self._lock, self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO code_revisions (
                    run_id, round, code_text, line_count, rule_anchors_json,
                    ast_passed, ast_errors_json, diff_from_prev, exit_code, exec_ms, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    run_id,
                    int(round_num),
                    code_text,
                    line_count,
                    json.dumps(rule_anchors, ensure_ascii=False),
                    1 if ast_passed else 0,
                    json.dumps(ast_errors, ensure_ascii=False),
                    diff_from_prev,
                    exit_code,
                    int(exec_ms),
                    now,
                ),
            )
            return int(cur.lastrowid or 0)

    def update_code_revision_exec(self, rev_id: int, exit_code: int, exec_ms: int) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                "UPDATE code_revisions SET exit_code = ?, exec_ms = ? WHERE rev_id = ?",
                (int(exit_code), int(exec_ms), int(rev_id)),
            )

    def list_code_revisions(self, run_id: str) -> list[dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM code_revisions WHERE run_id = ? ORDER BY round ASC, rev_id ASC",
                (run_id,),
            ).fetchall()
        out = []
        for r in rows:
            out.append(
                {
                    "rev_id": int(r["rev_id"]),
                    "run_id": str(r["run_id"]),
                    "round": int(r["round"]),
                    "code_text": str(r["code_text"]),
                    "line_count": int(r["line_count"]),
                    "rule_anchors": json.loads(r["rule_anchors_json"] or "[]"),
                    "ast_passed": bool(r["ast_passed"]),
                    "ast_errors": json.loads(r["ast_errors_json"] or "[]"),
                    "diff_from_prev": str(r["diff_from_prev"] or ""),
                    "exit_code": r["exit_code"],
                    "exec_ms": int(r["exec_ms"] or 0),
                    "created_at": str(r["created_at"]),
                }
            )
        return out

    def upsert_artifact(self, run_id: str, name: str, rel_path: str, sha256: str, size_bytes: int) -> None:
        now = utc_now_iso()
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO artifacts (run_id, name, rel_path, sha256, bytes, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(run_id, name) DO UPDATE SET
                    rel_path = excluded.rel_path,
                    sha256 = excluded.sha256,
                    bytes = excluded.bytes,
                    created_at = excluded.created_at
                """,
                (run_id, name, rel_path, sha256, int(size_bytes), now),
            )

    def list_artifacts(self, run_id: str) -> list[dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT run_id, name, rel_path, sha256, bytes, created_at FROM artifacts WHERE run_id = ? ORDER BY name ASC",
                (run_id,),
            ).fetchall()
        return [
            {
                "run_id": str(r["run_id"]),
                "name": str(r["name"]),
                "rel_path": str(r["rel_path"]),
                "sha256": str(r["sha256"]),
                "bytes": int(r["bytes"]),
                "created_at": str(r["created_at"]),
                "download_url": f"/api/runs/{r['run_id']}/artifacts/{r['name']}",
            }
            for r in rows
        ]

    def _row_to_run(self, r: sqlite3.Row) -> dict[str, Any]:
        return {
            "run_id": str(r["id"]),
            "dataset_id": str(r["dataset_id"]),
            "dataset_name": str(r["dataset_name"] or r["dataset_id"]),
            "input_sha256": str(r["input_sha256"]),
            "rules_version": str(r["rules_version"]),
            "status": str(r["status"]),
            "rounds": int(r["rounds"] or 0),
            "fault_mode": r["fault_mode"],
            "started_at": str(r["started_at"]),
            "ended_at": r["ended_at"],
            "duration_s": r["duration_s"],
            "is_archived": bool(r["is_archived"]),
            "is_preset": bool(r["is_preset"]),
            "preset_label": str(r["preset_label"] or ""),
            "summary": json.loads(r["summary_json"] or "{}"),
            "vision_items": json.loads(r["vision_json"] or "[]"),
            "reviews": json.loads(r["reviews_json"] or "[]"),
            "error_code": r["error_code"],
            "error_message": r["error_message"],
        }

    def get_run(self, run_id: str) -> dict[str, Any] | None:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT * FROM runs WHERE id = ?", (run_id,)).fetchone()
        return self._row_to_run(row) if row else None

    def list_runs(self, include_archived: bool = False) -> list[dict[str, Any]]:
        with self._lock, self._connect() as conn:
            if include_archived:
                rows = conn.execute("SELECT * FROM runs ORDER BY started_at DESC").fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM runs WHERE is_archived = 0 ORDER BY started_at DESC"
                ).fetchall()
        return [self._row_to_run(r) for r in rows]

    def count_runs(self) -> int:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT COUNT(*) AS c FROM runs").fetchone()
        return int(row["c"]) if row else 0
