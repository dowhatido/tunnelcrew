# -*- coding: utf-8 -*-
"""阶段 1 真相底座单元测试：规则强校验、81 环官方表 2、582 环上海实测、红线与极危防反转。"""

from __future__ import annotations

import copy
import csv
import json
from pathlib import Path
from typing import Any

import pytest

from backend import calc_oracle, rules_loader, tunnel_sdk as sdk

ROOT = Path(__file__).resolve().parents[1]
DATASETS_DIR = ROOT / "data" / "datasets"
DEMO_PHOTOS_MANIFEST = ROOT / "data" / "demo_photos" / "manifest.json"

PRD_COLUMNS = [
    "ring_id",
    "block_id",
    "defect_type",
    "width_mm",
    "depth_mm",
    "length_m",
    "area_m2",
    "diameter_mm",
    "convergence_val",
    "convergence_unit",
    "opening_mm",
    "dislocation_mm",
    "leakage_state",
    "redline_code",
    "photo_id",
    "note",
]


def _load_csv_payload(stem: str) -> dict[str, Any]:
    csv_path = DATASETS_DIR / f"{stem}.csv"
    meta_path = DATASETS_DIR / f"{stem}.meta.json"
    if not meta_path.is_file():
        meta_path = DATASETS_DIR / f"{stem}_meta.json"
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    num_fields = {
        "width_mm",
        "depth_mm",
        "length_m",
        "area_m2",
        "diameter_mm",
        "convergence_val",
        "opening_mm",
        "dislocation_mm",
    }
    records: list[dict[str, Any]] = []
    with csv_path.open("r", encoding="utf-8", newline="") as fh:
        reader = csv.DictReader(fh)
        assert reader.fieldnames == PRD_COLUMNS, f"{stem}.csv 列契约不符：{reader.fieldnames}"
        for row in reader:
            rec: dict[str, Any] = {
                "ring_id": int(row["ring_id"]),
                "block_id": row["block_id"] or "B1",
                "defect_type": row["defect_type"],
                "convergence_unit": row["convergence_unit"] or "permille_D",
                "redline_code": row["redline_code"] or None,
                "photo_id": row["photo_id"] or None,
                "note": row["note"] or "",
            }
            for nf in num_fields:
                raw = row.get(nf, "").strip()
                rec[nf] = None if raw == "" else float(raw)
            ls = row.get("leakage_state", "").strip()
            rec["leakage_state"] = None if ls == "" else int(ls)
            records.append(rec)

    payload: dict[str, Any] = {
        "outer_diameter_mm": meta.get("outer_diameter_mm", 6200.0),
        "ring_width_mm": meta.get("ring_width_mm", 1200.0),
        "joint_type": meta.get("joint_type", "staggered"),
        "records": records,
    }
    if "summary_metrics" in meta:
        payload["summary_metrics"] = meta["summary_metrics"]
    return payload


# ---------------------------------------------------------------------------
# 契约校验：三套黄金算例列头与演示照片 P01~P09 环号挂接一致性
# ---------------------------------------------------------------------------
def test_datasets_prd_schema_and_demo_photo_binding() -> None:
    for stem in ("case1_cecs81", "case2_shanghai582", "case3_boundary_redline"):
        csv_path = DATASETS_DIR / f"{stem}.csv"
        assert csv_path.is_file(), f"缺少黄金算例文件：{csv_path}"
        with csv_path.open("r", encoding="utf-8", newline="") as fh:
            reader = csv.DictReader(fh)
            assert reader.fieldnames == PRD_COLUMNS

    # case2 同时提供 .meta.json 与 _meta.json 兼容文件且内容一致
    meta_dot = json.loads((DATASETS_DIR / "case2_shanghai582.meta.json").read_text(encoding="utf-8"))
    meta_und = json.loads((DATASETS_DIR / "case2_shanghai582_meta.json").read_text(encoding="utf-8"))
    assert meta_dot == meta_und

    # case1_cecs81 严格按 manifest.json 将 P01~P09 挂接到对应环号与管片块
    manifest = json.loads(DEMO_PHOTOS_MANIFEST.read_text(encoding="utf-8"))
    expected_photos = {
        p["photo_id"]: (int(p["demo_ring_id"]), str(p["segment_code"]))
        for p in manifest["photos"]
    }
    payload1 = _load_csv_payload("case1_cecs81")
    bound_photos = {
        rec["photo_id"]: (rec["ring_id"], rec["block_id"])
        for rec in payload1["records"]
        if rec["photo_id"]
    }
    assert bound_photos == expected_photos


# ---------------------------------------------------------------------------
# 验收-005：规则表强校验（E-001 篡改拒绝）
# ---------------------------------------------------------------------------
def test_e001_rules_tampering_rejected() -> None:
    base = rules_loader.load_rules("cecs788_v1.0")
    assert base["version"] == "cecs788_v1.0"

    # 1) 裂缝 2/3 级阈值写倒序
    bad_order = copy.deepcopy(base)
    bad_order["defect_tables"]["crack_width"]["intervals"][1]["min"] = 0.8
    bad_order["defect_tables"]["crack_width"]["intervals"][1]["max"] = 0.5
    with pytest.raises(rules_loader.RuleValidationError) as ei:
        rules_loader.validate_rules_dict(bad_order)
    assert ei.value.error_code == "E-001"
    assert "crack_width" in ei.value.rule_path

    # 2) 删去 source 字段
    no_source = copy.deepcopy(base)
    no_source["defect_tables"]["crack_width"]["source"] = ""
    with pytest.raises(rules_loader.RuleValidationError) as ei2:
        rules_loader.validate_rules_dict(no_source)
    assert ei2.value.error_code == "E-001"
    assert "source" in ei2.value.rule_path

    # 3) 删去 unit 字段
    no_unit = copy.deepcopy(base)
    no_unit["defect_tables"]["crack_width"]["unit"] = ""
    with pytest.raises(rules_loader.RuleValidationError) as ei_unit:
        rules_loader.validate_rules_dict(no_unit)
    assert ei_unit.value.error_code == "E-001"
    assert "unit" in ei_unit.value.rule_path

    # 4) 相邻区间端点闭区间重叠
    overlap = copy.deepcopy(base)
    overlap["defect_tables"]["crack_width"]["intervals"][0]["max_inc"] = True
    with pytest.raises(rules_loader.RuleValidationError) as ei3:
        rules_loader.validate_rules_dict(overlap)
    assert ei3.value.error_code == "E-001"

    # 5) 相邻区间存在断档
    gap = copy.deepcopy(base)
    gap["defect_tables"]["crack_width"]["intervals"][1]["min"] = 0.25
    with pytest.raises(rules_loader.RuleValidationError) as ei_gap:
        rules_loader.validate_rules_dict(gap)
    assert ei_gap.value.error_code == "E-001"

    # 6) 云-Copula 期望值 Ex 破坏单调性
    bad_cc = copy.deepcopy(base)
    bad_cc["cloud_copula"]["indicators"]["X11"]["ex"] = [15, 80, 75, 105, 120]
    with pytest.raises(rules_loader.RuleValidationError) as ei4:
        rules_loader.validate_rules_dict(bad_cc)
    assert ei4.value.error_code == "E-001"
    assert "X11" in ei4.value.rule_path


# ---------------------------------------------------------------------------
# 验收-006 / 验收-022：T/CECS 788-2020 条文说明表 2 官方 81 环精确复现
# ---------------------------------------------------------------------------
def test_case1_cecs81_official_table2_exact_reproduction() -> None:
    rules = rules_loader.load_rules("cecs788_v1.0")
    payload = _load_csv_payload("case1_cecs81")
    res = calc_oracle.evaluate_all(payload, rules)

    assert res["ring_count"] == 81
    assert len(payload["records"]) == 172

    # 官方表 2 全部 81 环（100~180）逐环权威真值 (tmax, thir)
    expected_table2: dict[int, tuple[int, int]] = {}
    for r in range(100, 110):
        expected_table2[r] = (3, 3)
    expected_table2[110] = (4, 4)
    expected_table2[111] = (4, 4)
    expected_table2[112] = (4, 5)  # 4 + 0.5 = 4.5 -> 5 (Round Half Up)
    expected_table2[113] = (4, 4)
    expected_table2[114] = (4, 5)  # 4 + 0.6 = 4.6 -> 5
    expected_table2[115] = (4, 4)
    expected_table2[116] = (4, 5)  # 4 + 0.5 = 4.5 -> 5 (Round Half Up)
    for r in range(117, 154):
        expected_table2[r] = (5, 5)
    expected_table2[154] = (4, 4)
    expected_table2[155] = (5, 5)
    expected_table2[156] = (4, 5)  # 4 + 0.6 = 4.6 -> 5
    expected_table2[157] = (4, 4)
    expected_table2[158] = (4, 5)  # 4 + 0.6 = 4.6 -> 5
    expected_table2[159] = (4, 4)
    expected_table2[160] = (4, 4)
    for r in range(161, 177):
        expected_table2[r] = (3, 3)
    expected_table2[177] = (2, 2)
    expected_table2[178] = (2, 2)
    expected_table2[179] = (3, 3)
    expected_table2[180] = (3, 3)

    actual_by_ring = {r["ring_id"]: r for r in res["ring_results"]}
    actual_pairs = {rid: (r["tmax"], r["thir"]) for rid, r in actual_by_ring.items()}
    assert actual_pairs == expected_table2

    # 特别断言第 112、116 环为 4 + 0.5 = 4.5 → 5 级
    for critical_ring in (112, 116):
        assert actual_by_ring[critical_ring]["tmax"] == 4
        assert actual_by_ring[critical_ring]["add_value"] == pytest.approx(0.5, abs=1e-6)
        assert actual_by_ring[critical_ring]["raw_thir"] == pytest.approx(4.5, abs=1e-6)
        assert actual_by_ring[critical_ring]["thir"] == 5

    # 精确复现 5.0.9 三段对策区段
    actual_sections = [(s["start_ring"], s["end_ring"], s["grade"]) for s in res["countermeasure_sections"]]
    assert actual_sections == [(100, 109, 3), (110, 160, 5), (161, 180, 3)]
    assert res["section_level"] == 5
    assert res["interval_level"] == 5

    # 验证银行家舍入缺陷（E-401 根因）：round(4.5) == 4 会错判第 112、116 环
    wi = rules["thir"]["wi"]
    banker_112 = sdk.compute_ring_thir([4, 2, 2, 2, 2, 2], wi, use_bankers_round=True)
    exact_112 = sdk.compute_ring_thir([4, 2, 2, 2, 2, 2], wi, use_bankers_round=False)
    assert banker_112["thir"] == 4
    assert exact_112["thir"] == 5


# ---------------------------------------------------------------------------
# 验收-006 / 验收-022：上海地铁 582 环实测（TSI = 3.97 + 云-Copula Ⅰ [0.9333, 0.0667]）
# ---------------------------------------------------------------------------
def test_case2_shanghai582_tsi_and_cloud_copula() -> None:
    rules = rules_loader.load_rules("cecs788_v1.0")
    payload = _load_csv_payload("case2_shanghai582")
    res = calc_oracle.evaluate_all(payload, rules)

    assert res["ring_count"] == 582

    # 核验 CSV 582 环实测收敛均值精确等于 20.31 mm
    conv_vals = [r["convergence_val"] for r in payload["records"] if r["defect_type"] == "convergence"]
    assert len(conv_vals) == 582
    assert sum(conv_vals) / len(conv_vals) == pytest.approx(20.31, abs=1e-4)

    tsi = res["cross_methods"]["tsi"]
    assert tsi["tsi"] == pytest.approx(3.97, abs=1e-2)
    assert tsi["unconverted_warning_tsi"] == pytest.approx(2.43, abs=1e-2)
    assert tsi["cave_permille_D"] == pytest.approx(3.2758, abs=1e-3)
    assert tsi["pls_refit"]["n_samples"] == 40
    assert tsi["pls_refit"]["r2"] == pytest.approx(0.841, abs=1e-2)

    # 第 41 组带 TSR 样本真正纳入 PLS 训练集重拟合
    tsi_41_input = dict(payload["summary_metrics"]["tsi"])
    tsi_41_input["TSR"] = 4.1
    tsi_41 = calc_oracle.evaluate_tsi(tsi_41_input, rules, outer_d_mm=6200.0)
    assert tsi_41["pls_refit"]["n_samples"] == 41
    assert tsi_41["pls_refit"]["coef"] != tsi["pls_refit"]["coef"]

    cc = res["cross_methods"]["cloud_copula"]
    assert cc["level"] == "Ⅰ"
    assert cc["fused"][0] == pytest.approx(0.9333, abs=1e-4)
    assert cc["fused"][1] == pytest.approx(0.0667, abs=1e-4)
    assert sum(cc["fused"]) == pytest.approx(1.0, abs=1e-4)


# ---------------------------------------------------------------------------
# 验收-008 / 验收-023：边界端点、表 B.0.9 勘误、5.0.12 红线、未知病害与极危 X5 剥落防反转
# ---------------------------------------------------------------------------
def test_case3_boundaries_redline_and_extreme_spalling() -> None:
    rules = rules_loader.load_rules("cecs788_v1.0")
    payload = _load_csv_payload("case3_boundary_redline")
    res = calc_oracle.evaluate_all(payload, rules)

    by_ring = {r["ring_id"]: r for r in res["ring_results"]}
    assert res["ring_count"] == 24

    # 201 显式 0.0（已检无病害）vs 202 空值 None（缺失未检）严格区分
    rec_201 = next(r for r in payload["records"] if r["ring_id"] == 201)
    rec_202 = next(r for r in payload["records"] if r["ring_id"] == 202)
    assert rec_201["width_mm"] == 0.0 and rec_201["length_m"] == 0.0
    assert rec_202["width_mm"] is None and rec_202["length_m"] is None
    assert by_ring[201]["thir"] == 1
    assert by_ring[202]["thir"] == 1

    # 203 裂缝恰好 0.2mm -> 2 级（左闭右开）
    assert by_ring[203]["thir"] == 2
    # 205 4 + 0.5 = 4.5 -> 5 级
    assert by_ring[205]["thir"] == 5
    # 208 表 B.0.9 勘误 ec=8.5 >= 7 / ep=7.5 >= 6 -> 5 级
    assert by_ring[208]["thir"] == 5
    # 212 低病害 + RL-3 嵌缝悬垂 >20cm -> 强制升至 4 级
    assert by_ring[212]["thir"] == 4
    assert by_ring[212]["redline_triggered"] is True
    assert by_ring[212]["redline_enforced"] is True
    assert res["redline_triggered"] is True
    assert res["interval_level"] >= 4
    assert "限制列车荷载" in res["measures"]["operation_511"]
    # 215 重度剥落直径 160 / 深 55 / 面积 3.5 -> 5 级
    assert by_ring[215]["thir"] == 5
    # 218 未知病害不可静默丢弃
    assert any(u["ring_id"] == 218 and u["defect_type"] == "bolt_corrosion_unknown" for u in res["unknown_defects"])

    # 单独验证：仅存在低危病害 + 5.0.12 RL-3 红线时，仍强制升级为 >=4 级且不可加权降级
    redline_only_res = calc_oracle.evaluate_all(
        {
            "records": [
                {"ring_id": 1, "block_id": "B1", "defect_type": "crack", "width_mm": 0.1},
                {"ring_id": 2, "block_id": "F", "defect_type": "crack", "width_mm": 0.25, "redline_code": "RL-3"},
                {"ring_id": 3, "block_id": "B2", "defect_type": "convergence", "convergence_val": 2.0, "convergence_unit": "permille_D"},
            ]
        },
        rules,
    )
    assert redline_only_res["redline_triggered"] is True
    assert redline_only_res["interval_level"] == 4
    assert "限制列车荷载" in redline_only_res["measures"]["operation_511"]

    # 极危样本 1（严格对应任务向量 X11=200, X21=150, X51=160, X52=55）准确计入 X5 并判 Ⅳ/Ⅴ 级
    cc_brief_extreme = calc_oracle.evaluate_cloud_copula(
        {"X11": 200.0, "X21": 150.0, "X51": 160.0, "X52": 55.0},
        rules,
    )
    assert cc_brief_extreme["level"] in ("Ⅳ", "Ⅴ")
    assert cc_brief_extreme["level"] == "Ⅴ"
    assert cc_brief_extreme["secondary"]["X5"]["mass"][4] == pytest.approx(1.0, abs=1e-4)
    assert cc_brief_extreme["fused"][4] == pytest.approx(1.0, abs=1e-4)

    # 极危样本 2（全指标极危）判 Ⅴ 级
    cc_extreme = calc_oracle.evaluate_cloud_copula(
        {
            "X11": 200.0,
            "X12": 80.0,
            "X21": 150.0,
            "X31": 0.8,
            "X32": 10.0,
            "X33": 0.05,
            "X34": 0.05,
            "X41": 4.0,
            "X42": 3.0,
            "X51": 160.0,
            "X52": 55.0,
        },
        rules,
    )
    assert cc_extreme["level"] == "Ⅴ"
    assert cc_extreme["fused"][4] == pytest.approx(1.0, abs=1e-4)

    # 极危样本 3（仅 X5 重度剥落）判 Ⅴ 级，严禁超限归零误判健康
    cc_spalling_only = calc_oracle.evaluate_cloud_copula(
        {
            "X11": 6.044,
            "X12": 17.57,
            "X21": 20.31,
            "X31": 0.0,
            "X32": 0.0,
            "X33": 0.0,
            "X34": 0.0,
            "X41": 0.0,
            "X42": 0.0,
            "X51": 160.0,
            "X52": 55.0,
        },
        rules,
    )
    assert cc_spalling_only["level"] == "Ⅴ"
    assert cc_spalling_only["secondary"]["X5"]["mass"][4] == pytest.approx(1.0, abs=1e-4)
