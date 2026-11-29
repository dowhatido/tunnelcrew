# -*- coding: utf-8 -*-
"""三层独立确定性验算器（Schema 完整性 + 工程不变量 + calc_oracle.py 逐项对拍）。

严禁调用任何大模型。容差：1e-4。
"""

from __future__ import annotations

import math
from typing import Any

from backend import calc_oracle

FLOAT_TOL = 1e-4
REQUIRED_TOP_KEYS = (
    "ring_results",
    "countermeasure_sections",
    "section_level",
    "interval_level",
    "redline_triggered",
    "measures",
    "cross_methods",
)


def _check_finite_recursive(obj: Any, path: str, issues: list[str]) -> None:
    if isinstance(obj, float):
        if not math.isfinite(obj):
            issues.append(f"{path} 含非法非有限浮点数 {obj!r}")
    elif isinstance(obj, dict):
        for k, v in obj.items():
            _check_finite_recursive(v, f"{path}.{k}", issues)
    elif isinstance(obj, list):
        for idx, v in enumerate(obj):
            _check_finite_recursive(v, f"{path}[{idx}]", issues)


def verify_result(
    agent_result: dict[str, Any] | None,
    input_payload: dict[str, Any],
    rules: dict[str, Any],
) -> dict[str, Any]:
    """执行三层独立确定性验算并输出结构化 diffs 与 anomaly_rings。"""
    oracle_result = calc_oracle.evaluate_all(input_payload, rules)
    diffs: list[dict[str, Any]] = []
    anomaly_rings: set[int] = set()
    layer_results: dict[str, dict[str, Any]] = {
        "layer1_schema": {"passed": True, "errors": []},
        "layer2_invariants": {"passed": True, "errors": []},
        "layer3_oracle": {"passed": True, "consistent_count": 0, "mismatch_count": 0},
    }

    # --- Layer 1: Schema 完整性 ---
    if not isinstance(agent_result, dict):
        layer_results["layer1_schema"]["passed"] = False
        layer_results["layer1_schema"]["errors"].append("result.json 缺失或不是 JSON 对象")
        return {
            "passed": False,
            "error_code": "E-301",
            "layer_results": layer_results,
            "consistent_count": 0,
            "mismatch_count": 1,
            "diffs": [
                {
                    "scope": "schema",
                    "ring_id": None,
                    "key": "result",
                    "agent_val": None,
                    "oracle_val": "dict",
                    "rule_id": "SCHEMA",
                    "message": "脚本未输出合法 result.json",
                }
            ],
            "anomaly_rings": [],
            "oracle_result": oracle_result,
        }

    missing_keys = [k for k in REQUIRED_TOP_KEYS if k not in agent_result]
    if missing_keys:
        layer_results["layer1_schema"]["passed"] = False
        layer_results["layer1_schema"]["errors"].append(f"缺少必备输出键：{', '.join(missing_keys)}")
        for k in missing_keys:
            diffs.append(
                {
                    "scope": "schema",
                    "ring_id": None,
                    "key": k,
                    "agent_val": None,
                    "oracle_val": "present",
                    "rule_id": "SCHEMA",
                    "message": f"输出缺少必备键 {k}",
                }
            )

    non_finite_issues: list[str] = []
    _check_finite_recursive(agent_result, "result", non_finite_issues)
    if non_finite_issues:
        layer_results["layer1_schema"]["passed"] = False
        layer_results["layer1_schema"]["errors"].extend(non_finite_issues[:10])
        diffs.append(
            {
                "scope": "schema",
                "ring_id": None,
                "key": "finite_check",
                "agent_val": non_finite_issues[0],
                "oracle_val": "finite",
                "rule_id": "SCHEMA",
                "message": non_finite_issues[0],
            }
        )

    if not layer_results["layer1_schema"]["passed"]:
        return {
            "passed": False,
            "error_code": "E-301",
            "layer_results": layer_results,
            "consistent_count": 0,
            "mismatch_count": len(diffs),
            "diffs": diffs,
            "anomaly_rings": [],
            "oracle_result": oracle_result,
        }

    # --- Layer 2: 工程与数学不变量 ---
    inv_errors: list[str] = []
    unit_violation = False

    ring_results = agent_result.get("ring_results") or []
    for r in ring_results:
        rid = r.get("ring_id")
        thir = r.get("thir")
        if thir not in (1, 2, 3, 4, 5):
            inv_errors.append(f"第 {rid} 环 THIR={thir} 超出 1~5 合法集合")
            if isinstance(rid, int):
                anomaly_rings.add(rid)
        defects = r.get("defects") or []
        if any(int(d.get("grade", 1)) >= 5 for d in defects) and thir != 5:
            inv_errors.append(f"第 {rid} 环含 5 级单病害但 THIR={thir}（违反 5 级短路规则）")
            if isinstance(rid, int):
                anomaly_rings.add(rid)

    sections = agent_result.get("countermeasure_sections") or []
    sec_max = max((int(s.get("grade", 1)) for s in sections), default=1)
    sec_lvl = int(agent_result.get("section_level", 1))
    int_lvl = int(agent_result.get("interval_level", 1))
    if sec_lvl != sec_max:
        inv_errors.append(f"section_level={sec_lvl} 与对策区段最高等级 {sec_max} 不一致")
    if int_lvl < sec_lvl:
        inv_errors.append(f"interval_level={int_lvl} 低于区段最高等级 {sec_lvl}")
    if agent_result.get("redline_triggered") and int_lvl < 4:
        inv_errors.append(f"命中 5.0.12 安全红线但 interval_level={int_lvl} < 4（禁止降级）")

    cross = agent_result.get("cross_methods") or {}
    tsi = cross.get("tsi") or {}
    cave_p = tsi.get("cave_permille_D")
    if cave_p is None or not isinstance(cave_p, (int, float)) or float(cave_p) >= 30.0:
        unit_violation = True
        inv_errors.append(f"TSI 收敛输入未正确换算为 ‰D（cave_permille_D={cave_p!r} >= 30）")

    cc = cross.get("cloud_copula") or {}
    fused = cc.get("fused") or []
    if len(fused) != 5 or any(v < -1e-6 for v in fused) or not (0.999 <= sum(fused) <= 1.001):
        inv_errors.append(f"云-Copula 融合隶属度归一化异常：{fused}")

    if inv_errors:
        layer_results["layer2_invariants"]["passed"] = False
        layer_results["layer2_invariants"]["errors"] = inv_errors
        for msg in inv_errors:
            diffs.append(
                {
                    "scope": "invariant",
                    "ring_id": None,
                    "key": "invariant",
                    "agent_val": msg,
                    "oracle_val": "valid",
                    "rule_id": "TSI-2017-Eq21" if unit_violation else "T/CECS788-5.0.4",
                    "message": msg,
                }
            )

    # --- Layer 3: 独立 calc_oracle.py 逐项对拍 ---
    consistent = 0
    mismatch = 0

    oracle_rings = {int(r["ring_id"]): r for r in oracle_result["ring_results"]}
    agent_rings = {int(r["ring_id"]): r for r in ring_results if "ring_id" in r}

    for rid, oring in sorted(oracle_rings.items()):
        aring = agent_rings.get(rid)
        if aring is None:
            mismatch += 1
            anomaly_rings.add(rid)
            diffs.append(
                {
                    "scope": "ring",
                    "ring_id": rid,
                    "key": "thir",
                    "agent_val": None,
                    "oracle_val": oring["thir"],
                    "rule_id": "T/CECS788-5.0.4",
                    "message": f"第 {rid} 环缺失计算结果（参考值 {oring['thir']} 级）",
                }
            )
            continue
        if int(aring.get("thir", -1)) == int(oring["thir"]):
            consistent += 1
        else:
            mismatch += 1
            anomaly_rings.add(rid)
            diffs.append(
                {
                    "scope": "ring",
                    "ring_id": rid,
                    "key": "thir",
                    "agent_val": aring.get("thir"),
                    "oracle_val": oring["thir"],
                    "rule_id": "T/CECS788-5.0.4",
                    "message": f"第 {rid} 环 THIR 偏差：脚本={aring.get('thir')} 级 vs 基准={oring['thir']} 级（{oring['formula']}）",
                }
            )

    # 对策区段对拍
    o_secs = [(s["start_ring"], s["end_ring"], s["grade"]) for s in oracle_result["countermeasure_sections"]]
    a_secs = [(s.get("start_ring"), s.get("end_ring"), s.get("grade")) for s in sections]
    if a_secs == o_secs:
        consistent += len(o_secs)
    else:
        mismatch += 1
        diffs.append(
            {
                "scope": "section",
                "ring_id": None,
                "key": "countermeasure_sections",
                "agent_val": a_secs,
                "oracle_val": o_secs,
                "rule_id": "T/CECS788-5.0.9",
                "message": f"对策区段合并偏差：脚本={a_secs} vs 基准={o_secs}",
            }
        )

    # 区间等级与红线对拍
    for top_key, rule_id in (
        ("section_level", "T/CECS788-5.0.9"),
        ("interval_level", "T/CECS788-5.0.11"),
        ("redline_triggered", "T/CECS788-5.0.12"),
    ):
        if agent_result.get(top_key) == oracle_result.get(top_key):
            consistent += 1
        else:
            mismatch += 1
            diffs.append(
                {
                    "scope": "interval",
                    "ring_id": None,
                    "key": top_key,
                    "agent_val": agent_result.get(top_key),
                    "oracle_val": oracle_result.get(top_key),
                    "rule_id": rule_id,
                    "message": f"{top_key} 偏差：脚本={agent_result.get(top_key)} vs 基准={oracle_result.get(top_key)}",
                }
            )

    # TSI 对拍（容差 1e-4）
    o_tsi = oracle_result["cross_methods"]["tsi"]
    a_tsi = cross.get("tsi") or {}
    for k in ("cave_permille_D", "tsi"):
        av = a_tsi.get(k)
        ov = o_tsi.get(k)
        if av is not None and ov is not None and abs(float(av) - float(ov)) <= FLOAT_TOL:
            consistent += 1
        else:
            mismatch += 1
            if k == "cave_permille_D" or (
                a_tsi.get("cave_permille_D") is not None
                and abs(float(a_tsi["cave_permille_D"]) - float(o_tsi["cave_permille_D"])) > 0.5
            ):
                unit_violation = True
            diffs.append(
                {
                    "scope": "tsi",
                    "ring_id": None,
                    "key": f"tsi.{k}",
                    "agent_val": av,
                    "oracle_val": ov,
                    "rule_id": "TSI-2017-Eq21",
                    "message": f"TSI.{k} 偏差：脚本={av} vs 基准={ov}",
                }
            )

    # 云-Copula 对拍（容差 1e-4）
    o_cc = oracle_result["cross_methods"]["cloud_copula"]
    a_cc = cross.get("cloud_copula") or {}
    if a_cc.get("level") == o_cc.get("level"):
        consistent += 1
    else:
        mismatch += 1
        diffs.append(
            {
                "scope": "cloud_copula",
                "ring_id": None,
                "key": "cloud_copula.level",
                "agent_val": a_cc.get("level"),
                "oracle_val": o_cc.get("level"),
                "rule_id": "ZHAO-2021-Ch4",
                "message": f"云-Copula 等级偏差：脚本={a_cc.get('level')} vs 基准={o_cc.get('level')}",
            }
        )
    a_fused = a_cc.get("fused") or []
    o_fused = o_cc.get("fused") or []
    if len(a_fused) == len(o_fused) and all(abs(float(x) - float(y)) <= FLOAT_TOL for x, y in zip(a_fused, o_fused)):
        consistent += 1
    else:
        mismatch += 1
        diffs.append(
            {
                "scope": "cloud_copula",
                "ring_id": None,
                "key": "cloud_copula.fused",
                "agent_val": a_fused,
                "oracle_val": o_fused,
                "rule_id": "ZHAO-2021-Ch4",
                "message": f"云-Copula 融合向量偏差：脚本={a_fused} vs 基准={o_fused}",
            }
        )

    layer_results["layer3_oracle"]["consistent_count"] = consistent
    layer_results["layer3_oracle"]["mismatch_count"] = mismatch
    layer_results["layer3_oracle"]["passed"] = mismatch == 0

    passed = (
        layer_results["layer1_schema"]["passed"]
        and layer_results["layer2_invariants"]["passed"]
        and layer_results["layer3_oracle"]["passed"]
    )
    error_code = None if passed else ("E-201" if unit_violation else "E-401")

    return {
        "passed": passed,
        "error_code": error_code,
        "layer_results": layer_results,
        "consistent_count": consistent,
        "mismatch_count": mismatch + len(inv_errors),
        "diffs": diffs,
        "anomaly_rings": sorted(anomaly_rings),
        "oracle_result": oracle_result,
    }
