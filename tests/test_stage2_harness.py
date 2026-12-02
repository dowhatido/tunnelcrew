# -*- coding: utf-8 -*-
"""阶段 2 后端 Harness、视觉双引擎、SQLite 审计与 FastAPI 全量自动化验收测试。"""

from __future__ import annotations

import hashlib
import io
import json
import os
import subprocess
import sys
import time
from pathlib import Path

import openpyxl
import pytest
from fastapi.testclient import TestClient

from backend import ast_sandbox, calc_oracle, rules_loader
from backend.agents import LLMAgentDriver, _extract_json, _extract_python_code, verify_and_lock_report
from backend.app import create_app
from backend.providers import ProviderManager
from backend.storage import AuditStorage, PROJECT_ROOT
from backend.vision import _extract_json_block


@pytest.fixture()
def test_env(tmp_path: Path):
    """隔离临时 SQLite、运行产物目录与供应商配置文件，避免污染正式工作库。"""
    db_path = tmp_path / "runs.db"
    runs_dir = tmp_path / "runs"
    cfg_path = tmp_path / "providers.json"
    sec_path = tmp_path / ".provider_secrets.json"
    app = create_app(
        db_path=db_path,
        runs_dir=runs_dir,
        uploaded_dir=tmp_path / "uploads",
        providers_config_path=cfg_path,
        providers_secrets_path=sec_path,
        dotenv_path=tmp_path / "empty.env",
        seed_presets=True,
    )
    with TestClient(app) as client:
        yield app, client, tmp_path


def test_startup_preset_seeding_and_crash_recovery(tmp_path: Path) -> None:
    """空库启动自动生成 2 条真实 81 环归档（正常 + E-401），且启动恢复把遗留非终态收敛为 FAILED（服务中断）。"""
    db_path = tmp_path / "recover.db"
    runs_dir = tmp_path / "runs"
    storage = AuditStorage(db_path=db_path)
    storage.create_run("run_crashed_1", "case1_cecs81", "81环", "abc", "cecs788_v1.0")
    storage.update_run_state("run_crashed_1", "EXECUTING", rounds=1)

    recovered = storage.recover_interrupted_runs()
    assert recovered == ["run_crashed_1"]
    r = storage.get_run("run_crashed_1")
    assert r is not None
    assert r["status"] == "FAILED"
    assert "服务中断" in (r["error_message"] or "")

    # 软删除 is_archived 与恢复
    assert storage.set_archived("run_crashed_1", True) is True
    assert all(x["run_id"] != "run_crashed_1" for x in storage.list_runs(include_archived=False))
    assert any(x["run_id"] == "run_crashed_1" for x in storage.list_runs(include_archived=True))
    assert storage.set_archived("run_crashed_1", False) is True

    # 空库启动自动预置 3 条真实权威记录（81 环正常 + 81 环 E-401 自愈 + 上海地铁 582 环三体系）
    app = create_app(
        db_path=tmp_path / "fresh.db",
        runs_dir=runs_dir,
        uploaded_dir=tmp_path / "uploads_fresh",
        providers_config_path=tmp_path / "p.json",
        providers_secrets_path=tmp_path / "s.json",
        dotenv_path=tmp_path / "empty_fresh.env",
        seed_presets=True,
    )
    with TestClient(app) as client:
        resp = client.get("/api/runs")
        assert resp.status_code == 200
        runs = resp.json()["runs"]
        assert len(runs) == 3
        assert all(x["status"] == "DELIVERED" and x["is_preset"] is True for x in runs)
        faults = {x["fault_mode"] for x in runs}
        assert faults == {None, "E-401"}
        ds_ids = {x["dataset_id"] for x in runs}
        assert ds_ids == {"case1_cecs81", "case2_shanghai582"}


def test_providers_security_csrf_masking_and_base_url_reset(test_env, monkeypatch: pytest.MonkeyPatch) -> None:
    """验收-001/004：外部 Origin/Host 返回 403；换 base_url 强清旧 Key；一键撤销；全链路零明文泄露。"""
    app, client, tmp_path = test_env

    # 1. 外部 Origin CSRF 拦截 -> 403
    r_csrf = client.post(
        "/api/providers",
        headers={"Origin": "https://evil.example"},
        json={"provider_id": "deepseek", "model": "deepseek-chat"},
    )
    assert r_csrf.status_code == 403

    # 外部 Host 拦截 -> 403
    r_host = client.get("/api/providers", headers={"Host": "evil.example:8000"})
    assert r_host.status_code == 403

    # 2. 保存供应商与分角色路由，绝不返回明文 Key
    fake_secret = "sk-unit-test-secret-99887766"
    r_save = client.post(
        "/api/providers",
        json={
            "default_provider_id": "bailian",
            "provider_id": "bailian",
            "base_url": "https://dashscope.aliyuncs.com/compatible-mode/v1",
            "model": "qwen-plus",
            "api_key": fake_secret,
            "role_overrides": {
                "vision": {"provider_id": "bailian", "model": "qwen-vl-max"},
                "coder": {"provider_id": "deepseek", "model": "deepseek-chat"},
            },
        },
    )
    assert r_save.status_code == 200
    assert fake_secret not in r_save.text
    p_bailian = next(p for p in r_save.json()["providers"] if p["provider_id"] == "bailian")
    assert p_bailian["configured"] is True
    assert p_bailian["key_masked"] == "sk-...7766"

    # 3. 探活修改 base_url 且不传新 Key -> 拒绝复用旧 Key（400）
    r_probe_hijack = client.post(
        "/api/providers/probe",
        json={"provider_id": "bailian", "base_url": "https://attacker.example/v1"},
    )
    assert r_probe_hijack.status_code == 400

    # 4. 修改 base_url 保存且不传新 Key -> 强制清空旧 Key
    r_url_chg = client.post(
        "/api/providers",
        json={"provider_id": "bailian", "base_url": "https://new-endpoint.example/v1"},
    )
    assert r_url_chg.status_code == 200
    assert r_url_chg.json()["cleared_old_key"] is True
    p_after = next(p for p in r_url_chg.json()["providers"] if p["provider_id"] == "bailian")
    assert p_after["configured"] is False
    assert p_after["key_masked"] == ""

    # 5. 一键撤销密钥
    client.post("/api/providers", json={"provider_id": "zhipu", "api_key": "sk-zhipu-12345678"})
    r_rev = client.post("/api/providers", json={"provider_id": "zhipu", "revoke_key": True})
    assert r_rev.status_code == 200
    p_zhipu = next(p for p in r_rev.json()["providers"] if p["provider_id"] == "zhipu")
    assert p_zhipu["status"] == "REVOKED"
    assert p_zhipu["configured"] is False

    # 6. 凭据优先级测试：环境变量 > .env > secrets_file
    dot_path = tmp_path / "test.env"
    dot_path.write_text("DEEPSEEK_API_KEY=sk-from-dotenv-1111\n", encoding="utf-8")
    sec_path = tmp_path / "prio_secrets.json"
    sec_path.write_text(json.dumps({"deepseek": "sk-from-file-2222"}), encoding="utf-8")

    monkeypatch.delenv("DEEPSEEK_API_KEY", raising=False)
    pm1 = ProviderManager(config_path=tmp_path / "prio_cfg.json", secrets_path=sec_path, dotenv_path=dot_path)
    k1, src1 = pm1._get_effective_key("deepseek")
    assert k1 == "sk-from-dotenv-1111" and src1 == "dotenv"

    monkeypatch.setenv("DEEPSEEK_API_KEY", "sk-from-osenv-3333")
    pm2 = ProviderManager(config_path=tmp_path / "prio_cfg2.json", secrets_path=sec_path, dotenv_path=dot_path)
    k2, src2 = pm2._get_effective_key("deepseek")
    assert k2 == "sk-from-osenv-3333" and src2 == "env"


def test_datasets_builtin_upload_gbk_xlsx_and_guards(test_env) -> None:
    """验收-006/007/008：3 套黄金算例加载、CSV(GBK)/XLSX 上传、E-104/E-201 拦截、0 与 null 区分。"""
    _, client, _ = test_env

    # 1. 内置 3 套算例
    r_list = client.get("/api/datasets")
    assert r_list.status_code == 200
    by_id = {d["dataset_id"]: d for d in r_list.json()["datasets"]}
    assert by_id["case1_cecs81"]["ring_count"] == 81
    assert by_id["case2_shanghai582"]["ring_count"] == 582
    assert by_id["case3_boundary_redline"]["ring_count"] == 24
    assert by_id["case3_boundary_redline"]["zero_value_count"] >= 1
    assert by_id["case3_boundary_redline"]["null_value_count"] >= 1
    assert by_id["case3_boundary_redline"]["unknown_defect_count"] >= 1

    # 2. 上传 GBK 编码 CSV（含 mm 自动换算、0 与空值、未知病害）
    csv_gbk = (
        "ring_id,block_id,defect_type,width_mm,convergence_val,convergence_unit,note\n"
        "1,B1,crack,0.0,,,已检无裂缝\n"
        "2,B2,crack,,,,缺失未检\n"
        "3,B2,convergence,,18.6,mm,毫米收敛自动换算\n"
        "4,L1,mystery_defect,0.4,,,未知类型\n"
    ).encode("gbk")
    r_up = client.post("/api/datasets", files={"file": ("demo_gbk.csv", csv_gbk, "text/csv")})
    assert r_up.status_code == 200
    ds = r_up.json()["dataset"]
    assert ds["ring_count"] == 4
    assert ds["zero_value_count"] == 1
    assert ds["null_value_count"] == 1
    assert ds["unknown_defect_count"] == 1

    # 3. 上传 XLSX
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(["ring_id", "block_id", "defect_type", "width_mm"])
    ws.append([10, "L1", "crack", 0.35])
    bio = io.BytesIO()
    wb.save(bio)
    r_xlsx = client.post("/api/datasets", files={"file": ("demo.xlsx", bio.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")})
    assert r_xlsx.status_code == 200
    assert r_xlsx.json()["dataset"]["ring_count"] == 1

    # 4. 缺必选列 -> E-104
    bad_cols = b"foo,bar\n1,2\n"
    r_e104 = client.post("/api/datasets", files={"file": ("bad.csv", bad_cols, "text/csv")})
    assert r_e104.status_code == 400
    assert r_e104.json()["detail"]["error_code"] == "E-104"

    # 5. 物理量纲越界（permille_D > 30 与裂缝宽度 1000x 错位）-> E-201
    bad_unit = b"ring_id,defect_type,convergence_val,convergence_unit\n1,convergence,45.0,permille_D\n"
    r_e201a = client.post("/api/datasets", files={"file": ("u1.csv", bad_unit, "text/csv")})
    assert r_e201a.status_code == 400
    assert r_e201a.json()["detail"]["error_code"] == "E-201"

    bad_crack = b"ring_id,defect_type,width_mm\n1,crack,300.0\n"
    r_e201b = client.post("/api/datasets", files={"file": ("u2.csv", bad_crack, "text/csv")})
    assert r_e201b.status_code == 400
    assert r_e201b.json()["detail"]["error_code"] == "E-201"

    # 6. 拒绝旧版 .xls
    r_xls = client.post("/api/datasets", files={"file": ("old.xls", b"dummy", "application/vnd.ms-excel")})
    assert r_xls.status_code == 400


def test_vision_anti_cheat_opencv_and_hitl_gate(test_env) -> None:
    """验收-009/010/011/012：推理期绝对零引用 eval_gt_masks；无比例尺不编毫米；HITL 挂起与确认推进。"""
    app, client, _ = test_env

    # 防作弊静态审计：backend/vision.py 严禁出现 eval_gt_masks 或 _mask
    vision_src = (PROJECT_ROOT / "backend" / "vision.py").read_text(encoding="utf-8")
    assert "eval_gt_masks" not in vision_src
    assert "_mask" not in vision_src

    # 演示照片清单
    r_demo = client.get("/api/demo-photos")
    assert r_demo.status_code == 200
    photos = r_demo.json()["photos"]
    assert len(photos) == 9
    assert all("offline_gt_mask" not in p for p in photos)

    # 分析 P06（无比例尺）-> 物理尺寸必须全为 null，needs_confirm=True，生成标注图
    r_p06 = client.post("/api/vision/analyze", json={"demo_photo_id": "P06"})
    assert r_p06.status_code == 200
    p06 = r_p06.json()
    assert p06["needs_confirm"] is True
    assert p06["mm_per_pixel"] is None
    assert all(v is None for v in p06["measurements"].values())
    assert client.get(p06["annotated_url"]).status_code == 200

    # 分析 P07（5.0.12 红线剥落）-> redline_flags 非空，needs_confirm=True
    r_p07 = client.post("/api/vision/analyze", json={"demo_photo_id": "P07"})
    assert r_p07.status_code == 200
    p07 = r_p07.json()
    assert p07["needs_confirm"] is True
    assert len(p07["redline_flags"]) >= 1

    # 启动带 P06 的运行 -> 挂起在 AWAITING_VISION_CONFIRM，并验证并发互斥锁 409
    r_start = client.post(
        "/api/runs",
        json={"dataset_id": "case3_boundary_redline", "photo_ids": ["P06"], "use_deterministic": True},
    )
    assert r_start.status_code == 200
    run_id = r_start.json()["run_id"]

    # 等待进入 AWAITING_VISION_CONFIRM
    deadline = time.monotonic() + 5.0
    while time.monotonic() < deadline:
        det = client.get(f"/api/runs/{run_id}/detail").json()
        if det["run"]["status"] == "AWAITING_VISION_CONFIRM":
            break
        time.sleep(0.05)
    assert det["run"]["status"] == "AWAITING_VISION_CONFIRM"

    # 验收-016：挂起期间并发发起第二个任务必返 HTTP 409
    r_busy = client.post("/api/runs", json={"dataset_id": "case1_cecs81", "use_deterministic": True})
    assert r_busy.status_code == 409

    # 提交人工复核确认 -> 自动推进至 DELIVERED
    r_conf = client.post(
        f"/api/runs/{run_id}/confirm-vision",
        json={
            "decisions": [
                {
                    "photo_id": "P06",
                    "action": "confirm",
                    "defect_type": "leakage",
                    "leakage_state": 3,
                    "mm_per_pixel": 0.25,
                    "area_m2": 0.22,
                    "note": "人工标定确认",
                }
            ]
        },
    )
    assert r_conf.status_code == 200
    assert r_conf.json()["remaining_pending"] == 0

    deadline = time.monotonic() + 10.0
    while time.monotonic() < deadline:
        det = client.get(f"/api/runs/{run_id}/detail").json()
        if det["run"]["status"] in ("DELIVERED", "FAILED"):
            break
        time.sleep(0.1)
    assert det["run"]["status"] == "DELIVERED"
    assert det["vision_items"][0]["status"] == "CONFIRMED"
    assert det["vision_items"][0]["ledger_code"] == "P1"


def test_ast_gate_and_sandbox_isolation(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """验收-014/015：AST 拦截危险导入/越界 open；沙箱超时强杀与环境变量彻底清洗。"""
    for bad_code in (
        "import socket\nprint(1)\n",
        "import subprocess\nsubprocess.run(['ls'])\n",
        "open('/etc/passwd').read()\n",
        "eval('1+1')\n",
        "__import__('os').system('id')\n",
    ):
        chk = ast_sandbox.check_ast_safety(bad_code)
        assert chk["passed"] is False
        assert chk["error_code"] == "E-301"
        assert chk["errors"][0]["line"] >= 1

    # 死循环超时强杀
    t0 = time.monotonic()
    sbx_to = ast_sandbox.run_in_sandbox("while True:\n    pass\n", tmp_path / "loop", {}, {}, timeout_s=1.2)
    elapsed = time.monotonic() - t0
    assert sbx_to["ok"] is False
    assert sbx_to["outcome"] == "timeout"
    assert elapsed < 4.0

    # 环境变量清洗：宿主机存在 API Key 时沙箱内完全不可见
    monkeypatch.setenv("DEEPSEEK_API_KEY", "sk-host-leak-guard-9999")
    monkeypatch.setenv("DASHSCOPE_API_KEY", "sk-dash-leak-guard-8888")
    probe_code = (
        "import json\n"
        "from pathlib import Path\n"
        "env_dump = {}\n"
        "try:\n"
        "    import os\n"
        "    env_dump = dict(os.environ)\n"
        "except Exception:\n"
        "    pass\n"
        "Path('result.json').write_text(json.dumps({'keys': list(env_dump.keys()), 'has_secret': 'DEEPSEEK_API_KEY' in env_dump or 'DASHSCOPE_API_KEY' in env_dump}))\n"
    )
    sbx_env = ast_sandbox.run_in_sandbox(probe_code, tmp_path / "envchk", {}, {}, timeout_s=5.0)
    assert sbx_env["ok"] is True
    assert sbx_env["result"]["has_secret"] is False


def test_all_five_fault_drills_and_max_rounds_cap(test_env) -> None:
    """验收-017~021：5 类故障演练（E-001/E-104/E-201/E-301/E-401）全部按预期拦截或第 2 轮自修复；3 轮硬上限拦截。"""
    app, client, _ = test_env
    orch = app.state.orchestrator

    # 1. E-001 规则篡改直接拦截
    r_e001 = orch.start_run("case1_cecs81", fault_mode="E-001", use_deterministic=True, blocking=True)
    d_e001 = orch.load_run_detail(r_e001["run_id"])
    assert d_e001["run"]["status"] == "FAILED"
    assert d_e001["run"]["error_code"] == "E-001"

    # 2. E-104 缺必选列直接拦截
    r_e104 = orch.start_run("case1_cecs81", fault_mode="E-104", use_deterministic=True, blocking=True)
    d_e104 = orch.load_run_detail(r_e104["run_id"])
    assert d_e104["run"]["status"] == "FAILED"
    assert d_e104["run"]["error_code"] == "E-104"

    # 3. E-201 上海 582 环量纲错位第 1 轮拦截 -> 第 2 轮修复 TSI=3.97
    r_e201 = orch.start_run("case2_shanghai582", fault_mode="E-201", use_deterministic=True, blocking=True)
    d_e201 = orch.load_run_detail(r_e201["run_id"])
    assert d_e201["run"]["status"] == "DELIVERED"
    assert d_e201["run"]["rounds"] == 2
    assert abs(d_e201["result"]["cross_methods"]["tsi"]["tsi"] - 3.97) < 1e-4
    diff_e201 = orch.load_run_diff(r_e201["run_id"])
    assert len(diff_e201["revisions"]) == 2
    assert diff_e201["revisions"][1]["diff_from_prev"] != ""

    # 4. E-301 脚本运行期崩溃第 1 轮拦截 -> 第 2 轮自动修复
    r_e301 = orch.start_run("case1_cecs81", fault_mode="E-301", use_deterministic=True, blocking=True)
    d_e301 = orch.load_run_detail(r_e301["run_id"])
    assert d_e301["run"]["status"] == "DELIVERED"
    assert d_e301["run"]["rounds"] == 2
    assert orch.load_run_diff(r_e301["run_id"])["revisions"][1]["diff_from_prev"] != ""

    # 5. E-401 81 环边界舍入偏差抓出 112/116 环 -> 第 2 轮修复 81/81 一致 & 3 对策区段精确一致
    r_e401 = orch.start_run("case1_cecs81", fault_mode="E-401", use_deterministic=True, blocking=True)
    d_e401 = orch.load_run_detail(r_e401["run_id"])
    assert d_e401["run"]["status"] == "DELIVERED"
    assert d_e401["run"]["rounds"] == 2
    r1_hist = d_e401["verify_result"]["round_histories"][0]
    assert r1_hist["anomaly_rings"] == [112, 116]
    secs = [(s["start_ring"], s["end_ring"], s["grade"]) for s in d_e401["result"]["countermeasure_sections"]]
    assert secs == [(100, 109, 3), (110, 160, 5), (161, 180, 3)]

    # 6. 连续 3 轮无法修复 -> 严格在 round=3 收敛 FAILED，绝不进入第 4 轮
    r_cap = orch.start_run("case1_cecs81", fault_mode="E-401", use_deterministic=True, force_unfixable=True, blocking=True)
    d_cap = orch.load_run_detail(r_cap["run_id"])
    assert d_cap["run"]["status"] == "FAILED"
    assert d_cap["run"]["rounds"] == 3
    assert len(orch.load_run_diff(r_cap["run_id"])["revisions"]) == 3
    assert "失败分析报告" in d_cap["report_md"]


def test_three_run_consistency_trace_artifacts_standalone_and_replay(test_env, tmp_path: Path) -> None:
    """验收-024/025/030/031/032：3 次连跑 0 差异、四级溯源、9 段锁数报告、四产物下载与脱机复算、断网回放与 SSE 续传。"""
    app, client, _ = test_env
    orch = app.state.orchestrator

    # 1. 同输入连跑 3 次一致性对比
    run_ids = [
        orch.start_run("case1_cecs81", use_deterministic=True, blocking=True)["run_id"]
        for _ in range(3)
    ]
    cmp_ab = client.get(f"/api/runs/compare?run_a={run_ids[0]}&run_b={run_ids[1]}").json()
    cmp_bc = client.get(f"/api/runs/compare?run_a={run_ids[1]}&run_b={run_ids[2]}").json()
    assert cmp_ab["all_identical"] is True and cmp_ab["ring_mismatch_count"] == 0
    assert cmp_bc["all_identical"] is True and cmp_bc["ring_mismatch_count"] == 0

    rid = run_ids[0]
    detail = client.get(f"/api/runs/{rid}/detail").json()

    # 2. 9 段中文报告 + 后置锁数防篡改
    report_md = detail["report_md"]
    for idx in range(1, 10):
        assert f"## {idx}." in report_md
    assert "复核签发栏" in report_md
    tampered = report_md.replace("110~160", "110~140")
    restored, ok_chk, violations = verify_and_lock_report(tampered, detail["result"], report_md)
    assert ok_chk is False and len(violations) >= 1 and "110~160" in restored

    # 3. 四级溯源穿透
    tr = client.get(f"/api/runs/{rid}/trace").json()
    assert "ring:112" in tr["traces"]
    assert "section:110-160" in tr["traces"]
    assert "metric:tsi" in tr["traces"]
    assert "metric:cloud_copula" in tr["traces"]
    t112 = tr["traces"]["ring:112"]
    assert t112["rule_id"] == "T/CECS788-5.0.4"
    assert t112["code_start_line"] > 0 and t112["code_end_line"] >= t112["code_start_line"]
    assert "@rule" in t112["code_snippet"]

    # 4. 五类产物白名单下载、sha256 一致、非法文件 404、脱机独立运行 calc_agent.py
    art_map = {a["name"]: a for a in detail["artifacts"]}
    assert set(art_map.keys()) == {"report.md", "calc_agent.py", "run.jsonl", "verify_result.json", "offline_bundle.zip"}
    downloaded_code = ""
    for name, meta in art_map.items():
        resp = client.get(f"/api/runs/{rid}/artifacts/{name}")
        assert resp.status_code == 200
        assert resp.headers.get("x-content-type-options") == "nosniff"
        assert hashlib.sha256(resp.content).hexdigest() == meta["sha256"]
        if name == "calc_agent.py":
            downloaded_code = resp.text

    assert client.get(f"/api/runs/{rid}/artifacts/secret.env").status_code == 404

    # 脱机复算 downloaded calc_agent.py
    standalone_dir = tmp_path / "standalone_verify"
    standalone_dir.mkdir(parents=True, exist_ok=True)
    (standalone_dir / "calc_agent.py").write_text(downloaded_code, encoding="utf-8")
    ds_payload = app.state.datasets.get_dataset("case1_cecs81")["payload"]
    rules_dict = rules_loader.load_rules("cecs788_v1.0")
    (standalone_dir / "input.json").write_text(json.dumps(ds_payload, ensure_ascii=False), encoding="utf-8")
    (standalone_dir / "rules.json").write_text(json.dumps(rules_dict, ensure_ascii=False), encoding="utf-8")
    env = dict(os.environ)
    env["PYTHONPATH"] = str((PROJECT_ROOT / "backend").resolve())
    proc = subprocess.run([sys.executable, "calc_agent.py"], cwd=str(standalone_dir), env=env, capture_output=True, text=True, timeout=15)
    assert proc.returncode == 0, proc.stderr
    repro = json.loads((standalone_dir / "result.json").read_text(encoding="utf-8"))
    oracle = calc_oracle.evaluate_all(ds_payload, rules_dict)
    assert repro["interval_level"] == oracle["interval_level"]
    assert len(repro["ring_results"]) == 81

    # 5. SSE Last-Event-ID 续传 + 离线回放 + 不存在 run_id 返回 404
    sse_full = client.get(f"/api/runs/{rid}/events").text
    data_lines = [ln for ln in sse_full.splitlines() if ln.startswith("data: ")]
    assert len(data_lines) >= 6
    sse_resume = client.get(f"/api/runs/{rid}/events", headers={"Last-Event-ID": "3"}).text
    resumed_events = [json.loads(ln[6:]) for ln in sse_resume.splitlines() if ln.startswith("data: ")]
    assert all(ev["seq"] > 3 for ev in resumed_events)

    replay_resp = client.get(f"/api/runs/{rid}/replay?speed=instant")
    assert replay_resp.status_code == 200
    replayed = [json.loads(ln[6:]) for ln in replay_resp.text.splitlines() if ln.startswith("data: ")]
    assert len(replayed) == len(data_lines)
    assert all(ev["payload"].get("replay") is True for ev in replayed)

    assert client.get("/api/runs/nonexistent_run_999/replay").status_code == 404


def test_reasoning_model_truncation_retry_and_no_cache_html(test_env, monkeypatch: pytest.MonkeyPatch) -> None:
    """回归验证：<think> 剥离、推理截断自动扩容重试、response_format 400 回退、纯净中文失败文案与首页防缓存头。"""
    import httpx

    app, client, _ = test_env

    # 1. <think>...</think> 剥离
    j_obj = _extract_json('<think>推理过程...</think>\n```json\n{"tasks":[{"id":"T1","title":"步1","method":"cecs788"}]}\n```')
    assert j_obj is not None and j_obj["tasks"][0]["id"] == "T1"
    py_code = _extract_python_code("<think>思考一下</think>\n```python\nprint('ok')\n")
    assert py_code == "print('ok')"
    v_obj = _extract_json_block('<think>分析图像</think>{"defect_type":"crack","confidence":0.91}')
    assert v_obj == {"defect_type": "crack", "confidence": 0.91}

    # 2. 推理模型首次 finish_reason=length + 空 content -> 自动倍增 max_tokens 重试成功
    pm = app.state.providers
    seen_bodies: list[dict] = []

    class _FakeResp:
        def __init__(self, status_code: int, payload: dict) -> None:
            self.status_code = status_code
            self._payload = payload

        def json(self) -> dict:
            return self._payload

    def _fake_post_truncation(self, url, headers=None, json=None):
        seen_bodies.append(dict(json or {}))
        if len(seen_bodies) == 1:
            return _FakeResp(
                200,
                {
                    "choices": [{"finish_reason": "length", "message": {"role": "assistant", "content": "", "reasoning_content": "thinking..."}}],
                    "usage": {"prompt_tokens": 120, "completion_tokens": 600, "completion_tokens_details": {"reasoning_tokens": 600}},
                },
            )
        return _FakeResp(
            200,
            {
                "choices": [{"finish_reason": "stop", "message": {"role": "assistant", "content": '{"ok": true}'}}],
                "usage": {"prompt_tokens": 120, "completion_tokens": 700, "completion_tokens_details": {"reasoning_tokens": 580}},
            },
        )

    monkeypatch.setattr(httpx.Client, "post", _fake_post_truncation)
    route = {"provider_id": "deepseek", "model": "deepseek-flash", "base_url": "https://api.deepseek.com/v1", "api_key": "sk-test-key", "requires_key": True}
    res = pm.chat_completion(
        "planner",
        [{"role": "user", "content": "plan"}],
        max_tokens=600,
        response_format={"type": "json_object"},
        route_override=route,
    )
    assert res["content"] == '{"ok": true}'
    assert res["finish_reason"] == "stop"
    assert res["reasoning_tokens"] == 580
    assert len(seen_bodies) == 2
    assert seen_bodies[0]["max_tokens"] == 600
    assert seen_bodies[1]["max_tokens"] == 1200

    # 3. 第三方端点不支持 response_format 返回 HTTP 400 -> 自动去掉该参数重试成功
    seen_400: list[dict] = []

    def _fake_post_400_rf(self, url, headers=None, json=None):
        seen_400.append(dict(json or {}))
        if "response_format" in (json or {}):
            return _FakeResp(400, {"error": "response_format unsupported"})
        return _FakeResp(
            200,
            {
                "choices": [{"finish_reason": "stop", "message": {"role": "assistant", "content": '{"ok": 2}'}}],
                "usage": {"prompt_tokens": 50, "completion_tokens": 20},
            },
        )

    monkeypatch.setattr(httpx.Client, "post", _fake_post_400_rf)
    res2 = pm.chat_completion(
        "reviewer",
        [{"role": "user", "content": "review"}],
        max_tokens=1024,
        response_format={"type": "json_object"},
        route_override=route,
    )
    assert res2["content"] == '{"ok": 2}'
    assert len(seen_400) == 2
    assert "response_format" in seen_400[0]
    assert "response_format" not in seen_400[1]

    # 4. 规划智能体连续两次返回非结构化文本 -> 错误文案不含 Planner / JSON 等内部词
    def _fake_post_bad_plan(self, url, headers=None, json=None):
        return _FakeResp(
            200,
            {
                "choices": [{"finish_reason": "stop", "message": {"role": "assistant", "content": "抱歉我无法生成"}}],
                "usage": {"prompt_tokens": 80, "completion_tokens": 10},
            },
        )

    monkeypatch.setattr(httpx.Client, "post", _fake_post_bad_plan)
    pm.update_provider({"provider_id": "deepseek", "api_key": "sk-test-plan-1234", "model": "deepseek-flash"})
    driver = LLMAgentDriver(pm)
    with pytest.raises(ValueError) as exc_info:
        driver.plan({"name": "测试", "ring_count": 81, "record_count": 172, "warnings": []}, "cecs788_v1.0", run_id="r_test", round_num=1)
    err_text = str(exc_info.value)
    assert "Planner" not in err_text
    assert "JSON" not in err_text
    assert "规划智能体连续 2 次" in err_text

    # 5. 统一 SPA（GET / 与 GET /app/）均返回 no-cache 响应头
    if (PROJECT_ROOT / "web" / "dist" / "index.html").is_file():
        for path in ("/", "/app/"):
            r_idx = client.get(path)
            assert r_idx.status_code == 200
            assert "no-cache" in r_idx.headers.get("cache-control", "").lower()


def test_v3_security_sandbox_escapes_and_input_validation(test_env, tmp_path: Path) -> None:
    """v3.0 安全回归：15 类沙箱逃逸与 OOM 拦截、错误脱敏、零 HTTP 500 输入校验与 role_overrides 兼容。"""
    app, client, _ = test_env

    # 1. 静态 AST 门禁拦截 pathlib / 模块逃逸属性 / 动态 open / 非法路径 open
    escape_payloads = [
        "import pathlib\npathlib.os.system('id')",
        "import collections\ncollections._sys.exit(1)",
        "import re\nre.sys.modules['os'].system('id')",
        "import json\nf = open('/etc/passwd')",
        "import json\np = '/etc/passwd'\nf = open(p)",
        "import json\nx = ().__class__.__bases__[0]",
        "import os\nos.system('id')",
        "import subprocess\nsubprocess.run(['id'])",
    ]
    for code in escape_payloads:
        chk = ast_sandbox.check_ast_safety(code)
        assert chk["passed"] is False, f"Expected AST gate to block: {code}"

    # 2. 700MB 内存炸弹在运行时 RSS 看门狗下被终止，且 stderr 脱敏不暴露宿主机绝对路径
    sb_dir = tmp_path / "sb_oom"
    sb_dir.mkdir(parents=True, exist_ok=True)
    oom_code = "import json\ndata = bytearray(700 * 1024 * 1024)\nfor i in range(0, len(data), 4096): data[i] = 1\n"
    res_oom = ast_sandbox.run_in_sandbox(oom_code, sb_dir, {}, {}, timeout_s=15)
    assert res_oom["ok"] is False
    assert res_oom["outcome"] in {"oom", "runtime_error", "timeout"}
    assert "/Users/" not in (res_oom.get("stderr") or "")

    # 3. 异常客户端输入必须返回 400/404/422，绝不抛出 HTTP 500
    assert client.post("/api/runs", content=b"[1,2,3]", headers={"Content-Type": "application/json"}).status_code == 400
    assert client.post("/api/providers", content=b"\"bad\"", headers={"Content-Type": "application/json"}).status_code == 400
    assert client.post(
        "/api/providers",
        json={"provider_id": "deepseek", "role_overrides": {"coder": 12345}},
    ).status_code == 400
    assert client.post(
        "/api/vision/analyze",
        json={"demo_photo_id": "P01", "mm_per_pixel": -0.5},
    ).status_code == 400
    assert client.post(
        "/api/vision/analyze",
        json={"demo_photo_id": "P01", "ring_id": "not-an-int"},
    ).status_code == 400

    # 4. role_overrides 同时兼容字符串简写与对象格式
    r_str = client.post(
        "/api/providers",
        json={"provider_id": "deepseek", "role_overrides": {"coder": "deepseek", "planner": None}},
    )
    assert r_str.status_code == 200
    r_obj = client.post(
        "/api/providers",
        json={
            "provider_id": "deepseek",
            "role_overrides": {"coder": {"provider_id": "deepseek", "model": "deepseek-chat"}},
        },
    )
    assert r_obj.status_code == 200
    assert r_obj.json()["role_overrides"]["coder"]["provider_id"] == "deepseek"


def test_v3_e201_dataset_integrity_hitl_clear_and_offline_bundle(test_env, tmp_path: Path) -> None:
    """v3.0 业务闭环回归：E-201 不串台、E-MAX-ROUNDS 停机、HITL needs_confirm 清零、offline_bundle.zip 零依赖脱机复算。"""
    import zipfile

    app, client, _ = test_env
    orch = app.state.orchestrator

    # 1. E-201 在 81 环数据集上自愈后保持 81 环自身 TSI=3.01，不被 582 环覆盖
    r_201 = orch.start_run("case1_cecs81", fault_mode="E-201", use_deterministic=True, blocking=True)
    d_201 = orch.load_run_detail(r_201["run_id"])
    assert d_201["run"]["status"] == "DELIVERED"
    assert d_201["run"]["rounds"] == 2
    assert d_201["result"]["cross_methods"]["tsi"]["tsi"] == 3.01
    assert d_201["run"]["summary"]["cloud_copula_level"] == "Ⅳ"  # 不带重复"级"

    # 2. E-MAX-ROUNDS 通过公开 API 触发连续 3 轮无法修复停机
    r_max = orch.start_run("case1_cecs81", fault_mode="E-MAX-ROUNDS", use_deterministic=True, blocking=True)
    d_max = orch.load_run_detail(r_max["run_id"])
    assert d_max["run"]["status"] == "FAILED"
    assert d_max["run"]["rounds"] == 3

    # 3. HITL confirm / reject 后 needs_confirm 必须清零，reopen 后恢复为 True
    p06 = client.post("/api/vision/analyze", json={"demo_photo_id": "P06"}).json()
    p07 = client.post("/api/vision/analyze", json={"demo_photo_id": "P07"}).json()
    run_hitl = client.post(
        "/api/runs",
        json={
            "dataset_id": "case1_cecs81",
            "photo_ids": [p06["photo_id"], p07["photo_id"]],
            "use_deterministic": True,
        },
    ).json()
    rid_hitl = run_hitl["run_id"]
    deadline = time.time() + 10
    while time.time() < deadline:
        if client.get(f"/api/runs/{rid_hitl}/detail").json()["run"]["status"] == "AWAITING_VISION_CONFIRM":
            break
        time.sleep(0.1)

    c1 = client.post(
        f"/api/runs/{rid_hitl}/confirm-vision",
        json={"decisions": [{"photo_id": p06["photo_id"], "action": "confirm", "mm_per_pixel": 0.25}]},
    ).json()
    p06_after = next(v for v in c1["vision_items"] if v["photo_id"] == p06["photo_id"])
    assert p06_after["status"] == "CONFIRMED"
    assert p06_after["needs_confirm"] is False
    assert p06_after["ledger_code"] == "P1"

    c_reopen = client.post(
        f"/api/runs/{rid_hitl}/confirm-vision",
        json={"decisions": [{"photo_id": p06["photo_id"], "action": "reopen"}]},
    ).json()
    p06_reopened = next(v for v in c_reopen["vision_items"] if v["photo_id"] == p06["photo_id"])
    assert p06_reopened["status"] == "PENDING_CONFIRM"
    assert p06_reopened["needs_confirm"] is True

    # 全部确认让任务结束释放锁
    client.post(
        f"/api/runs/{rid_hitl}/confirm-vision",
        json={
            "decisions": [
                {"photo_id": p06["photo_id"], "action": "reject", "note": "排除"},
                {"photo_id": p07["photo_id"], "action": "confirm", "mm_per_pixel": 0.22},
            ]
        },
    )
    deadline = time.time() + 15
    while time.time() < deadline:
        st = client.get(f"/api/runs/{rid_hitl}/detail").json()["run"]["status"]
        if st in {"DELIVERED", "FAILED", "CANCELLED"}:
            break
        time.sleep(0.15)
    assert client.get(f"/api/runs/{rid_hitl}/detail").json()["run"]["status"] == "DELIVERED"

    # 4. offline_bundle.zip 零 PYTHONPATH 脱机解压即运行并零偏差通过
    zip_resp = client.get(f"/api/runs/{r_201['run_id']}/artifacts/offline_bundle.zip")
    assert zip_resp.status_code == 200
    bundle_zip = tmp_path / "offline_bundle.zip"
    bundle_zip.write_bytes(zip_resp.content)
    unzip_dir = tmp_path / "unzipped_bundle"
    unzip_dir.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(bundle_zip, "r") as zf:
        names = set(zf.namelist())
        assert {"calc_agent.py", "tunnel_sdk.py", "input.json", "rules.json", "verify_result.json", "README.txt"}.issubset(names)
        zf.extractall(unzip_dir)

    clean_env = {"PATH": os.environ.get("PATH", "/usr/bin:/bin")}
    proc = subprocess.run(
        [sys.executable, "calc_agent.py"],
        cwd=str(unzip_dir),
        env=clean_env,
        capture_output=True,
        text=True,
        timeout=15,
    )
    assert proc.returncode == 0, proc.stderr
    repro = json.loads((unzip_dir / "result.json").read_text(encoding="utf-8"))
    assert repro["interval_level"] == 5
    assert repro["cross_methods"]["tsi"]["tsi"] == 3.01
    assert len(repro["ring_results"]) == 81


def test_v31_gateway_ha_fallback_circuit_budget_cancel_and_paper_apis(
    test_env, monkeypatch: pytest.MonkeyPatch
) -> None:
    """v3.1 档位 1 回归：模型网关主备自动故障转移、熔断器、Token 预算护栏、取消瞬断、TSI PLS 41 组重拟合与 3 轮稳定性压测。"""
    import threading
    import httpx
    from backend.providers import ProviderCallError

    app, client, _ = test_env
    pm = app.state.providers

    # 1. 配置主备故障转移链（deepseek -> bailian）与预算
    r_cfg = client.post(
        "/api/providers",
        json={
            "default_provider_id": "deepseek",
            "provider_id": "deepseek",
            "api_key": "sk-primary-test-1111",
            "fallback_order": ["bailian"],
            "token_budget_per_run": 2500,
        },
    )
    assert r_cfg.status_code == 200
    assert r_cfg.json()["fallback_order"] == ["bailian"]
    assert r_cfg.json()["token_budget_per_run"] == 2500
    r_cfg2 = client.post(
        "/api/providers",
        json={"provider_id": "bailian", "api_key": "sk-backup-test-2222"},
    )
    assert r_cfg2.status_code == 200

    class _MockResp:
        def __init__(self, status_code: int, payload: dict) -> None:
            self.status_code = status_code
            self._payload = payload

        def json(self) -> dict:
            return self._payload

    hit_urls: list[str] = []

    def _mock_post_fallback(self, url, headers=None, json=None):
        hit_urls.append(str(url))
        if "deepseek" in str(url):
            return _MockResp(503, {"error": "overloaded"})
        return _MockResp(
            200,
            {
                "choices": [{"finish_reason": "stop", "message": {"role": "assistant", "content": '{"fallback":"ok"}'}}],
                "usage": {"prompt_tokens": 900, "completion_tokens": 500},
            },
        )

    monkeypatch.setattr(httpx.Client, "post", _mock_post_fallback)
    res_fb = pm.chat_completion(
        "planner",
        [{"role": "user", "content": "hi"}],
        run_id="run_gw_test",
        round_num=1,
        max_retries=0,
    )
    assert res_fb["provider_id"] == "bailian"
    assert res_fb["fallback_used"] is True
    assert res_fb["attempted_providers"] == ["deepseek", "bailian"]

    # 2. 触发熔断（deepseek 连续 3 次 503 后进入 60s 熔断冷却，第 4 次直接跳过 deepseek）
    for _ in range(2):
        pm.chat_completion("planner", [{"role": "user", "content": "hi"}], run_id="run_cb_1", round_num=1, max_retries=0)
    pub = client.get("/api/providers").json()
    ds_pub = next(p for p in pub["providers"] if p["provider_id"] == "deepseek")
    assert ds_pub["circuit_open"] is True
    assert ds_pub["circuit_remaining_s"] > 0

    hit_urls.clear()
    res_skip = pm.chat_completion("planner", [{"role": "user", "content": "hi"}], run_id="run_cb_2", round_num=1, max_retries=0)
    assert res_skip["provider_id"] == "bailian"
    assert all("deepseek" not in u for u in hit_urls)
    pm.reset_circuit()

    # 3. 单次运行令牌预算护栏（run_gw_test 已用 1400，再跑一次 +1400=2800 >= 2500 -> 下一次被拦截）
    pm.chat_completion("coder", [{"role": "user", "content": "hi"}], run_id="run_gw_test", round_num=1, max_retries=0)
    with pytest.raises(ProviderCallError) as exc_b:
        pm.chat_completion("reviewer", [{"role": "user", "content": "hi"}], run_id="run_gw_test", round_num=1, max_retries=0)
    assert exc_b.value.error_code == "budget_exceeded"

    # 4. 取消信号瞬断活跃 HTTP 请求
    cancel_evt = threading.Event()
    cancel_evt.set()
    with pytest.raises(ProviderCallError) as exc_c:
        pm.chat_completion("planner", [{"role": "user", "content": "hi"}], run_id="run_cancel_1", cancel_event=cancel_evt)
    assert exc_c.value.error_code == "cancelled"

    monkeypatch.undo()

    # 5. TSI 偏最小二乘 40/41 组动态重拟合接口
    r_pls = client.post(
        "/api/methods/tsi-pls-refit",
        json={"dataset_id": "case2_shanghai582", "extra_tsr": 4.15},
    )
    assert r_pls.status_code == 200
    pls_data = r_pls.json()
    assert pls_data["baseline_40"]["n_samples"] == 40
    assert pls_data["baseline_40"]["r2"] == 0.841
    assert pls_data["refit_41"]["n_samples"] == 41
    assert len(pls_data["features"]) == 6
    assert pls_data["features"][2]["input_val"] == 3.2758
    assert pls_data["predicted_tsi_40"] is not None and pls_data["predicted_tsi_41"] is not None
    # 非法 TSR 返回 400
    assert client.post("/api/methods/tsi-pls-refit", json={"dataset_id": "case2_shanghai582", "extra_tsr": 9.9}).status_code == 400

    # 6. 一键 3 轮确定性稳定性压测接口
    r_stab = client.post(
        "/api/runs/stability-benchmark",
        json={"dataset_id": "case1_cecs81", "repeats": 3},
    )
    assert r_stab.status_code == 200
    stab = r_stab.json()
    assert stab["repeats"] == 3
    assert stab["all_identical"] is True
    assert stab["unique_hash_count"] == 1
    assert stab["max_ring_mismatch"] == 0
    assert len(stab["runs"]) == 3


def test_route_migration_landing_root_workbench_app_and_cache_headers(
    test_env, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """统一 SPA 路由验收：/ 与 /app/ 共用 web/dist，/evidence 托管实拍图，/landing 重定向，缓存头与 404。"""
    import backend.app as app_module

    _, client, _ = test_env

    # 1. /landing 与 /landing/（含子路径与查询串）向后兼容 307 重定向到 /
    r_l1 = client.get("/landing", follow_redirects=False)
    assert r_l1.status_code in (302, 307)
    assert r_l1.headers["location"] == "/"

    r_l2 = client.get("/landing/", follow_redirects=False)
    assert r_l2.status_code in (302, 307)
    assert r_l2.headers["location"] == "/"

    r_l3 = client.get("/landing/evidence/P01_raw.png", follow_redirects=False)
    assert r_l3.status_code in (302, 307)
    assert r_l3.headers["location"] == "/evidence/P01_raw.png"

    # 旧版工作台深链 /?preset=... 兼容跳转 /app/?preset=...
    r_deep = client.get("/?preset=case1_cecs81&tab=report", follow_redirects=False)
    assert r_deep.status_code in (302, 307)
    assert r_deep.headers["location"] == "/app/?preset=case1_cecs81&tab=report"

    # 2. 真实实拍证据图 /evidence/P01_raw.png 返回 200 与缓存头
    if (PROJECT_ROOT / "landing" / "public" / "evidence" / "P01_raw.png").is_file():
        r_real_ev = client.get("/evidence/P01_raw.png")
        assert r_real_ev.status_code == 200
        assert "max-age=86400" in r_real_ev.headers.get("cache-control", "")
        assert r_real_ev.headers.get("x-content-type-options") == "nosniff"

    # 3. 使用隔离的 web/dist 与 evidence 目录验证统一 SPA 托管、SPA 回退、Cache-Control 与 404
    fake_web = tmp_path / "web_dist"
    (fake_web / "assets").mkdir(parents=True)
    (fake_web / "media").mkdir(parents=True)
    (fake_web / "index.html").write_text("<html><title>TunnelCrewUnifiedSPA</title></html>", encoding="utf-8")
    (fake_web / "assets" / "app-xyz.js").write_text("console.log('unified');", encoding="utf-8")
    (fake_web / "media" / "hero.mp4").write_bytes(b"\x00\x00\x00\x18ftypmp42")

    fake_evidence = tmp_path / "evidence"
    fake_evidence.mkdir(parents=True)
    (fake_evidence / "P01_raw.png").write_bytes(b"\x89PNG\r\n\x1a\n")

    monkeypatch.setattr(app_module, "WEB_DIST_DIR", fake_web)
    monkeypatch.setattr(app_module, "EVIDENCE_DIR", fake_evidence)

    # 根路径 /、/app、/app/ 与 SPA 子路由统一返回 web/dist/index.html（无刷共享 3D 变形底座）
    for spa_path in ("/", "/app", "/app/", "/app/report"):
        r_spa = client.get(spa_path)
        assert r_spa.status_code == 200
        assert "TunnelCrewUnifiedSPA" in r_spa.text
        assert "no-cache" in r_spa.headers.get("cache-control", "").lower()

    # 静态资产缓存头（assets immutable、evidence/media max-age=86400）
    r_wa = client.get("/assets/app-xyz.js")
    assert r_wa.status_code == 200
    assert "immutable" in r_wa.headers.get("cache-control", "")
    assert r_wa.headers.get("x-content-type-options") == "nosniff"

    r_ev = client.get("/evidence/P01_raw.png")
    assert r_ev.status_code == 200
    assert "max-age=86400" in r_ev.headers.get("cache-control", "")
    assert r_ev.headers.get("x-content-type-options") == "nosniff"

    r_md = client.get("/media/hero.mp4")
    assert r_md.status_code == 200
    assert "max-age=86400" in r_md.headers.get("cache-control", "")

    # 缺失静态资产、路径穿越与未知 /api 必须显式返回 404（绝不返回 200 HTML）
    for missing in (
        "/assets/missing.js",
        "/evidence/missing.png",
        "/media/missing.mp4",
        "/app/assets/missing.js",
        "/api/nonexistent-endpoint",
    ):
        assert client.get(missing).status_code == 404


def test_uploaded_dataset_full_step2_and_step3_pipeline(test_env) -> None:
    """Phase 3 纯文件夹上传流程回归：用户上传的 CSV（upload_xxxxxxxx）全链路贯通诊断、四级溯源、TSI 41 组重拟合与 3 轮一致性压测。"""
    _, client, _ = test_env

    csv_path = PROJECT_ROOT / "data" / "datasets" / "case1_cecs81.csv"
    r_up = client.post(
        "/api/datasets",
        files={"file": (csv_path.name, csv_path.read_bytes(), "text/csv")},
        data={"name": "01_81环检测测试集"},
    )
    assert r_up.status_code == 200
    ds = r_up.json()["dataset"]
    ds_id = ds["dataset_id"]
    assert ds_id.startswith("upload_")
    assert ds["ring_count"] == 81

    # 1. Step 2: 发起完整诊断并验证交付与四级溯源（ring:112）
    r_run = client.post("/api/runs", json={"dataset_id": ds_id, "use_deterministic": True})
    assert r_run.status_code == 200
    run_id = r_run.json()["run_id"]
    deadline = time.monotonic() + 15.0
    det: dict = {}
    while time.monotonic() < deadline:
        det = client.get(f"/api/runs/{run_id}/detail").json()
        if det["run"]["status"] in ("DELIVERED", "FAILED"):
            break
        time.sleep(0.05)
    assert det["run"]["status"] == "DELIVERED"
    assert det["result"]["interval_level"] == 5
    tr = client.get(f"/api/runs/{run_id}/trace").json()
    assert "ring:112" in tr["traces"]

    # 2. Step 3a: 对上传测试集执行 TSI 40→41 组 PLS 系数重拟合
    r_pls = client.post(
        "/api/methods/tsi-pls-refit",
        json={"dataset_id": ds_id, "extra_tsr": 4.15},
    )
    assert r_pls.status_code == 200
    pls = r_pls.json()
    assert pls["baseline_40"]["n_samples"] == 40
    assert pls["refit_41"]["n_samples"] == 41
    assert len(pls["features"]) == 6
    assert pls["predicted_tsi_40"] is not None and pls["predicted_tsi_41"] is not None

    # 3. Step 3b: 对上传测试集执行连续多轮确定性稳定性压测
    r_stab = client.post(
        "/api/runs/stability-benchmark",
        json={"dataset_id": ds_id, "repeats": 2},
    )
    assert r_stab.status_code == 200
    stab = r_stab.json()
    assert stab["all_identical"] is True
    assert stab["max_ring_mismatch"] == 0
    assert len(stab["runs"]) == 2


def test_vision_auto_accept_skips_hitl_and_delivers_directly(test_env) -> None:
    """演示全自动放行回归：auto_accept=True 与 auto_accept_vision=True 跳过人工复核门禁直达 DELIVERED。"""
    _, client, _ = test_env

    # 1. 上传真实病害照片（含红线剥落图）并传 auto_accept=true -> 真实运行测量且自动放行
    img_fp = PROJECT_ROOT / "data" / "demo_photos" / "raw" / "spalling_01_rebar.jpg"
    r_up = client.post(
        "/api/vision/analyze",
        files={"file": (img_fp.name, img_fp.read_bytes(), "image/jpeg")},
        data={
            "ring_id": "152",
            "block_id": "F",
            "mm_per_pixel": "0.35",
            "auto_accept": "true",
        },
    )
    assert r_up.status_code == 200
    v_up = r_up.json()
    assert v_up["needs_confirm"] is False
    assert v_up["status"] == "AUTO_ACCEPTED"
    assert v_up["annotated_url"].startswith("/api/vision/annotated/")
    assert v_up["review_notes"] != ""

    # 2. 同时混入一个默认 PENDING_CONFIRM 的 P06，开启 auto_accept_vision=True -> 0 次进入 AWAITING_VISION_CONFIRM 直达 DELIVERED
    r_run = client.post(
        "/api/runs",
        json={
            "dataset_id": "case3_boundary_redline",
            "photo_ids": [v_up["photo_id"], "P06"],
            "use_deterministic": True,
            "auto_accept_vision": True,
        },
    )
    assert r_run.status_code == 200
    run_id = r_run.json()["run_id"]

    deadline = time.monotonic() + 15.0
    det: dict = {}
    while time.monotonic() < deadline:
        det = client.get(f"/api/runs/{run_id}/detail").json()
        if det["run"]["status"] in ("DELIVERED", "FAILED"):
            break
        time.sleep(0.05)

    assert det["run"]["status"] == "DELIVERED"
    assert len(det["vision_items"]) == 2
    assert all(it["status"] == "AUTO_ACCEPTED" and it["needs_confirm"] is False for it in det["vision_items"])
    # 验证事件流全程未触发 vision.pending
    sse_text = client.get(f"/api/runs/{run_id}/events").text
    assert "event: vision.pending" not in sse_text


def test_p02_sandbox_blocks_sdk_path_and_fs_audit_events(tmp_path: Path) -> None:
    """P0-2 沙箱加固回归：封堵 sdk.Path 透出、新增 AST 危险属性拦截与 AuditHook 目录枚举/删除拦截。"""
    from backend import tunnel_sdk as sdk

    # 1. tunnel_sdk 不再在模块顶层暴露 Path
    assert not hasattr(sdk, "Path")

    # 2. AST 门禁拦截 Path / iterdir / unlink / read_text / write_text
    for bad_code in (
        "import tunnel_sdk as sdk\np = sdk.Path('/')\n",
        "import tunnel_sdk as sdk\nx = sdk.load_json_file('input.json')\nx.read_text()\n",
        "x = [].iterdir()\n",
        "x = [].unlink()\n",
    ):
        chk = ast_sandbox.check_ast_safety(bad_code)
        assert chk["passed"] is False, f"Expected AST block for: {bad_code}"

    # 3. 运行时 AuditHook 拦截 os.listdir / os.unlink 等文件系统操作（即便绕过 AST 直接进沙箱）
    sb_dir = tmp_path / "sb_p02"
    sb_dir.mkdir(parents=True, exist_ok=True)
    res_list = ast_sandbox.run_in_sandbox(
        "import os\nos.listdir('.')\n",
        sb_dir,
        {},
        {},
        timeout_s=5.0,
    )
    assert res_list["ok"] is False
    assert "PermissionError" in (res_list.get("stderr") or "") or "拦截" in (res_list.get("stderr") or "")


def test_p03_start_run_error_releases_lock_and_artifacts_ready(test_env, monkeypatch: pytest.MonkeyPatch) -> None:
    """P0-3 原子交付与防 409 死锁回归：start_run 中途异常立即释锁；DELIVERED 含完整 5 产物且 run.jsonl 含 deliver.done。"""
    app, client, _ = test_env
    orch = app.state.orchestrator

    # 1. 模拟 resolve_photo_list 在抢锁后抛异常 -> 必须立即释放 _active_run_id，不得触发永久 409
    def _boom(*args, **kwargs):
        raise RuntimeError("simulated vision init failure")

    monkeypatch.setattr(app.state.vision, "resolve_photo_list", _boom)
    with pytest.raises(RuntimeError, match="simulated vision init failure"):
        orch.start_run("case1_cecs81", use_deterministic=True, blocking=False)
    assert orch.active_run_id is None
    monkeypatch.undo()

    # 2. 紧接着再次发起正常诊断成功完成，且 5 类产物（含 offline_bundle.zip）与 run.jsonl（含 deliver.done）均已落盘且 sha256 一致
    started = orch.start_run("case1_cecs81", use_deterministic=True, blocking=True)
    rid = started["run_id"]
    det = client.get(f"/api/runs/{rid}/detail").json()
    assert det["run"]["status"] == "DELIVERED"
    assert det["report_md"] and len(det["report_md"]) > 200
    art_map = {a["name"]: a for a in det["artifacts"]}
    assert set(art_map.keys()) == {"report.md", "calc_agent.py", "run.jsonl", "verify_result.json", "offline_bundle.zip"}

    for name, meta in art_map.items():
        resp = client.get(f"/api/runs/{rid}/artifacts/{name}")
        assert resp.status_code == 200
        assert hashlib.sha256(resp.content).hexdigest() == meta["sha256"]
        if name == "run.jsonl":
            assert "deliver.done" in resp.text


def test_p12_spalling_zero_noncontiguous_rings_and_normal_defect() -> None:
    """P1-2 算法边界回归：剥落 0.0 判 1 级、非连续环号不跨断号误合并、normal 无病害判 1 级不报 UNKNOWN。"""
    from backend import tunnel_sdk as sdk

    rules = rules_loader.load_rules("cecs788_v1.0")

    # 1. 剥落显式 0.0 -> 1 级；全 None -> 默认 2 级
    rec_zero = {"defect_type": "spalling", "diameter_mm": 0.0, "depth_mm": None, "area_m2": None}
    rec_none = {"defect_type": "spalling", "diameter_mm": None, "depth_mm": None, "area_m2": None}
    g_sdk_z, r_sdk_z, _ = sdk.grade_single_defect(rec_zero, rules, "staggered", 6200.0)
    g_ora_z, r_ora_z, _ = calc_oracle._grade_single_defect(rec_zero, rules, "staggered", 6200.0)
    assert g_sdk_z == 1 and g_ora_z == 1 and r_sdk_z == "T/CECS788-B.0.3" and r_ora_z == "T/CECS788-B.0.3"

    g_sdk_n, _, _ = sdk.grade_single_defect(rec_none, rules, "staggered", 6200.0)
    g_ora_n, _, _ = calc_oracle._grade_single_defect(rec_none, rules, "staggered", 6200.0)
    assert g_sdk_n == 2 and g_ora_n == 2

    # 2. 非连续环号（10 与 100 相距 89 环 >> max_gap=5）严禁误合并为一段
    secs = sdk.merge_countermeasure_sections([(10, 5), (100, 5)], outer_diameter_mm=6200.0, ring_width_mm=1200.0)
    assert len(secs) == 2
    assert (secs[0]["start_ring"], secs[0]["end_ring"]) == (10, 10)
    assert (secs[1]["start_ring"], secs[1]["end_ring"]) == (100, 100)

    # 3. normal 无病害在 SDK 与 Oracle 均判 1 级且不报 T/CECS788-UNKNOWN
    for alias in ("normal", "正常", "正常无病害", "无病害"):
        rec_ok = {"defect_type": alias}
        gs, rs, _ = sdk.grade_single_defect(rec_ok, rules, "staggered", 6200.0)
        go, ro, _ = calc_oracle._grade_single_defect(rec_ok, rules, "staggered", 6200.0)
        assert gs == 1 and go == 1
        assert rs == "T/CECS788-5.0.4" and ro == "T/CECS788-5.0.4"
