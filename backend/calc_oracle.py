# -*- coding: utf-8 -*-
"""独立确定性参考实现（calc_oracle.py）——绝不调用大模型，作为 Verifier 对拍真相源。"""

from __future__ import annotations

from collections import defaultdict
from typing import Any

from backend import tunnel_sdk as sdk


def _grade_single_defect(rec: dict[str, Any], rules: dict[str, Any], joint_type: str, outer_d_mm: float) -> tuple[int, str, str]:
    """根据 T/CECS 788-2020 附录 B 对单条病害记录定级，返回 (grade, rule_id, detail)。"""
    tables = rules["defect_tables"]
    dtype = str(rec.get("defect_type", "")).strip().lower()

    # 若原始表已显式提供权威预评定等级（例如官方表 2 汇总级数据）且无更精细物理量，优先核验物理量再回退预评定等级
    explicit_grade = rec.get("explicit_grade")
    if dtype in ("convergence", "收敛变形", "横向收敛"):
        val = rec.get("convergence_val")
        unit = str(rec.get("convergence_unit") or "permille_D").strip()
        if val is not None:
            v_permille = (float(val) / outer_d_mm) * 1000.0 if unit == "mm" else float(val)
            tbl = tables["convergence_staggered"] if joint_type == "staggered" else tables["convergence_straight"]
            g = sdk.classify_interval(v_permille, tbl["intervals"])
            return g, tbl["rule_id"], f"收敛 {v_permille:.2f} ‰D → {g} 级"
        if explicit_grade is not None:
            return int(explicit_grade), "T/CECS788-B.0.8", f"收敛变形 {explicit_grade} 级"
        return 1, "T/CECS788-B.0.8", "无收敛异常"

    if dtype in ("crack", "裂缝"):
        w = rec.get("width_mm")
        if w is not None:
            tbl = tables["crack_width"]
            g = sdk.classify_interval(float(w), tbl["intervals"])
            return g, tbl["rule_id"], f"裂缝宽 {float(w):.2f} mm → {g} 级"
        if explicit_grade is not None:
            return int(explicit_grade), "T/CECS788-B.0.1", f"裂缝 {explicit_grade} 级"
        return 1, "T/CECS788-B.0.1", "无裂缝异常"

    if dtype in ("leakage", "渗漏水", "渗水"):
        st = rec.get("leakage_state")
        if st is not None:
            g = max(1, min(5, int(st)))
            return g, "T/CECS788-B.0.2", f"渗漏状态 {g} 级"
        if explicit_grade is not None:
            return int(explicit_grade), "T/CECS788-B.0.2", f"渗漏水 {explicit_grade} 级"
        return 2, "T/CECS788-B.0.2", "渗漏水默认 2 级"

    if dtype in ("spalling", "剥落", "剥落剥离", "剥落与露筋", "压溃"):
        grades = []
        details = []
        if rec.get("diameter_mm") is not None and float(rec["diameter_mm"]) > 0:
            g1 = sdk.classify_interval(float(rec["diameter_mm"]), tables["spalling_diameter"]["intervals"])
            grades.append(g1)
            details.append(f"直径 {float(rec['diameter_mm']):g}mm→{g1}级")
        if rec.get("depth_mm") is not None and float(rec["depth_mm"]) > 0:
            g2 = sdk.classify_interval(float(rec["depth_mm"]), tables["spalling_depth"]["intervals"])
            grades.append(g2)
            details.append(f"深 {float(rec['depth_mm']):g}mm→{g2}级")
        if rec.get("area_m2") is not None and float(rec["area_m2"]) > 0:
            g3 = sdk.classify_interval(float(rec["area_m2"]), tables["spalling_area"]["intervals"])
            grades.append(g3)
            details.append(f"面积 {float(rec['area_m2']):g}m²→{g3}级")
        if grades:
            g = max(grades)
            return g, "T/CECS788-B.0.3", f"剥落（{', '.join(details)}，就高）→ {g} 级"
        if explicit_grade is not None:
            return int(explicit_grade), "T/CECS788-B.0.3", f"剥落 {explicit_grade} 级"
        has_explicit_zero = any(
            rec.get(k) is not None and float(rec[k]) == 0.0
            for k in ("diameter_mm", "depth_mm", "area_m2")
        )
        if has_explicit_zero:
            return 1, "T/CECS788-B.0.3", "已检无剥落（0.0）→ 1 级"
        return 2, "T/CECS788-B.0.3", "剥落 2 级"

    if dtype in ("ring_opening", "环缝张开"):
        val = rec.get("opening_mm")
        if val is not None:
            g = sdk.classify_interval(float(val), tables["ring_opening_ec"]["intervals"])
            return g, "T/CECS788-B.0.9", f"环缝张开 {float(val):g} mm → {g} 级"
        return int(explicit_grade or 1), "T/CECS788-B.0.9", "环缝张开"

    if dtype in ("longitudinal_opening", "纵缝张开"):
        val = rec.get("opening_mm")
        if val is not None:
            g = sdk.classify_interval(float(val), tables["longitudinal_opening_ep"]["intervals"])
            return g, "T/CECS788-B.0.9", f"纵缝张开 {float(val):g} mm → {g} 级"
        return int(explicit_grade or 1), "T/CECS788-B.0.9", "纵缝张开"

    if dtype in ("dislocation", "错台", "接缝错台"):
        val = rec.get("dislocation_mm")
        if val is not None:
            g = sdk.classify_interval(float(val), tables["dislocation_f"]["intervals"])
            return g, "T/CECS788-B.0.9", f"错台 {float(val):g} mm → {g} 级"
        return int(explicit_grade or 1), "T/CECS788-B.0.9", "接缝错台"

    if dtype in ("leaching", "泛碱", "泛碱析钙"):
        return int(explicit_grade or 2), "T/CECS788-B.0.2", "渗水伴生泛碱 → 2 级"

    if dtype in ("normal", "正常", "正常无病害", "无病害"):
        return 1, "T/CECS788-5.0.4", "已检无病害 → 1 级"

    # 未知病害不静默忽略，按 1 级占位并写入 unknown_defects 告警
    return int(explicit_grade or 1), "T/CECS788-UNKNOWN", f"未知病害类型({dtype})"


def evaluate_cloud_copula(cc_inputs: dict[str, float], rules: dict[str, Any]) -> dict[str, Any]:
    """独立计算云-Copula-证据理论（含 X5 剥落补齐、En=0.0333 与最差级尾端截断）。"""
    cc_cfg = rules["cloud_copula"]
    levels = cc_cfg["levels"]
    table = cc_cfg["accumulation_table"]
    ind_specs = cc_cfg["indicators"]

    memberships: dict[str, list[float]] = {}
    for k, spec in ind_specs.items():
        val = float(cc_inputs.get(k, 0.0) or 0.0)
        memberships[k] = sdk.cloud_membership(
            val,
            spec["ex"],
            spec["en"],
            zero_absent=bool(spec.get("zero_absent", False)),
            descending=bool(spec.get("descending", False)),
            clamp_worst_tail=True,
        )

    secondary: dict[str, Any] = {}
    active_masses: list[list[float]] = []
    for sec in cc_cfg["secondary"]:
        skey = sec["key"]
        keys = sec["indicators"]
        # 若 X5 剥落全为 0（未检出剥落），保留在展示中但作为全不确定 Θ=1.0 参与（不扰动无剥落区间结果）
        vecs = [memberships[k] for k in keys]
        if len(vecs) == 1:
            cells = [((i + 1,), vecs[0][i]) for i in range(len(levels))]
        elif len(vecs) == 2:
            if sec["copula"] == "gaussian" and abs(float(sec["theta"])) > 1e-12:
                mat = sdk.gaussian_cdf_2d(vecs[0], vecs[1], float(sec["theta"]))
                cells = [((i + 1, j + 1), mat[i][j]) for i in range(len(levels)) for j in range(len(levels))]
            else:
                cells = [((i + 1, j + 1), vecs[0][i] * vecs[1][j]) for i in range(len(levels)) for j in range(len(levels))]
        else:
            cells = sdk.gaussian_cdf_independent(vecs)

        acc = sdk.accumulate_evidence(cells, table, n_levels=len(levels))
        mass, theta_mass = sdk.secondary_mass(acc)
        secondary[skey] = {
            "name": sec["name"],
            "indicators": keys,
            "mass": [round(v, 4) for v in mass],
            "theta_mass": round(theta_mass, 4),
        }
        active_masses.append(mass + [theta_mass])

    fused_raw, conflicts = sdk.dempster_fuse(active_masses)
    fused = sdk.normalize_singletons(fused_raw)
    best_idx = max(range(len(fused)), key=lambda i: fused[i])
    max_k = max(conflicts) if conflicts else 0.0

    return {
        "inputs": {k: float(cc_inputs.get(k, 0.0) or 0.0) for k in ind_specs},
        "memberships": {k: [round(v, 4) for v in vec] for k, vec in memberships.items()},
        "secondary": secondary,
        "fused": [round(v, 4) for v in fused],
        "level_index": best_idx + 1,
        "level": levels[best_idx],
        "level_desc": cc_cfg["level_desc"][levels[best_idx]],
        "conflicts": [round(k, 4) for k in conflicts],
        "high_conflict_warning": max_k > 0.5,
    }


def evaluate_tsi(tsi_inputs: dict[str, Any], rules: dict[str, Any], outer_d_mm: float = 6200.0) -> dict[str, Any]:
    """独立计算 TSI（强制外径换算 ‰D + 40 组 PLS 重拟合 + 未换算误算对照）。"""
    tsi_cfg = rules["tsi"]
    save = float(tsi_inputs.get("save", 0.0) or 0.0)
    sdiff = float(tsi_inputs.get("sdiff_ave", 0.0) or 0.0)
    raw_cave = float(tsi_inputs.get("cave", 0.0) or 0.0)
    cave_unit = str(tsi_inputs.get("cave_unit") or "permille_D").strip()
    dl = float(tsi_inputs.get("dl", 0.0) or 0.0)
    dc = float(tsi_inputs.get("dc", 0.0) or 0.0)
    ds = float(tsi_inputs.get("ds", 0.0) or 0.0)

    if cave_unit == "mm":
        cave_permille = round((raw_cave / outer_d_mm) * 1000.0, 4)
        unconverted_tsi = round(sdk.predict_tsi_formula(save, sdiff, raw_cave, dl, dc, ds, tsi_cfg), 2)
    else:
        cave_permille = raw_cave
        unconverted_tsi = None

    tsi_val = round(sdk.predict_tsi_formula(save, sdiff, cave_permille, dl, dc, ds, tsi_cfg), 2)
    # 5 最好 -> 1 最差，映射到国标 1~5 等级概念对照
    if tsi_val >= 4.5:
        tsi_grade_zh = "1 级（极佳）"
    elif tsi_val >= 3.5:
        tsi_grade_zh = "2 级（良好）"
    elif tsi_val >= 2.5:
        tsi_grade_zh = "3 级（中等）"
    elif tsi_val >= 1.5:
        tsi_grade_zh = "4 级（较差）"
    else:
        tsi_grade_zh = "5 级（危急）"

    pls_rows = [list(r) for r in tsi_cfg["paper_table3"]]
    extra_tsr = tsi_inputs.get("TSR")
    if extra_tsr is not None:
        pls_rows.append([len(pls_rows) + 1, float(extra_tsr), save, sdiff, cave_permille, dl, dc, ds])
    pls_fit = sdk.fit_pls_nipals(pls_rows, n_components=6)

    return {
        "tsi": tsi_val,
        "grade_label": tsi_grade_zh,
        "cave_permille_D": cave_permille,
        "cave_input": raw_cave,
        "cave_unit": cave_unit,
        "unconverted_warning_tsi": unconverted_tsi,
        "pls_refit": pls_fit,
        "inputs": {"save": save, "sdiff_ave": sdiff, "cave_permille_D": cave_permille, "dl": dl, "dc": dc, "ds": ds},
    }


def evaluate_all(input_payload: dict[str, Any], rules: dict[str, Any]) -> dict[str, Any]:
    """独立确定性全量计算入口（T/CECS 788-2020 + TSI + 云-Copula-证据理论）。"""
    geom = rules["geometry_defaults"]
    outer_d_mm = float(input_payload.get("outer_diameter_mm") or geom["outer_diameter_mm"])
    ring_w_mm = float(input_payload.get("ring_width_mm") or geom["ring_width_mm"])
    joint_type = str(input_payload.get("joint_type") or geom["joint_type"])
    records: list[dict[str, Any]] = input_payload.get("records", [])

    by_ring: dict[int, list[dict[str, Any]]] = defaultdict(list)
    all_ring_ids: set[int] = set(int(r) for r in input_payload.get("all_rings", []))
    redline_hits: list[dict[str, Any]] = []
    unknown_defects: list[dict[str, Any]] = []

    for rec in records:
        rid = int(rec["ring_id"])
        all_ring_ids.add(rid)
        by_ring[rid].append(rec)

    wi_map = rules["thir"]["wi"]
    redline_dict = rules["redlines_5012"]["items"]
    ring_results: list[dict[str, Any]] = []

    for rid in sorted(all_ring_ids):
        r_recs = by_ring.get(rid, [])
        inst_grades: list[int] = []
        defects_detail: list[dict[str, Any]] = []
        ring_redlines: list[dict[str, str]] = []

        for rec in r_recs:
            g, rule_id, detail = _grade_single_defect(rec, rules, joint_type, outer_d_mm)
            if rule_id == "T/CECS788-UNKNOWN":
                unknown_defects.append({"ring_id": rid, "defect_type": rec.get("defect_type"), "note": rec.get("note", "")})
            inst_grades.append(g)
            rl_code = rec.get("redline_code")
            if rl_code and str(rl_code).strip():
                code_str = str(rl_code).strip()
                desc = redline_dict.get(code_str, f"触发 5.0.12 安全红线({code_str})")
                hit = {"ring_id": rid, "block_id": rec.get("block_id") or "F", "code": code_str, "desc": desc}
                ring_redlines.append(hit)
                redline_hits.append(hit)
            defects_detail.append({
                "block_id": rec.get("block_id") or "B1",
                "defect_type": rec.get("defect_type"),
                "grade": g,
                "rule_id": rule_id,
                "detail": detail,
                "photo_id": rec.get("photo_id"),
            })

        thir_res = sdk.compute_ring_thir(inst_grades, wi_map, use_bankers_round=False)
        final_grade = thir_res["thir"]
        redline_enforced = False
        if ring_redlines and final_grade < 4:
            final_grade = 4
            redline_enforced = True
            thir_res["formula"] += " → 命中 5.0.12 红线强制升级为 4 级"

        ring_results.append({
            "ring_id": rid,
            "tmax": thir_res["tmax"],
            "add_value": thir_res["add_value"],
            "raw_thir": thir_res["raw"],
            "thir": final_grade,
            "formula": thir_res["formula"],
            "redline_triggered": bool(ring_redlines),
            "redline_enforced": redline_enforced,
            "redlines": ring_redlines,
            "defect_count": len(defects_detail),
            "defects": defects_detail,
        })

    ring_grade_pairs = [(r["ring_id"], r["thir"]) for r in ring_results]
    sections_raw = sdk.merge_countermeasure_sections(
        ring_grade_pairs,
        outer_diameter_mm=outer_d_mm,
        ring_width_mm=ring_w_mm,
        merge_max_diameters=float(geom["merge_max_distance_diameters"]),
        extend_rings=int(geom["extend_rings"]),
    )
    maint_rows = rules["measures"]["maintenance_510"]["rows"]
    countermeasure_sections = []
    for sec in sections_raw:
        m = maint_rows[str(sec["grade"])]
        countermeasure_sections.append({
            **sec,
            "maintenance_action": m["action"],
            "maintenance_timing": m["timing"],
        })

    section_level = max((s["grade"] for s in countermeasure_sections), default=1)
    interval_level = max(section_level, 4 if redline_hits else 1)
    op_measure = rules["measures"]["operation_511"]["rows"][str(interval_level)]
    maint_summary = maint_rows[str(interval_level)]

    # 跨方法计算（TSI 与云-Copula）：优先使用数据集提供的区间汇总指标，否则按 sdk 公开规则聚合估算并标记透明说明
    summary_metrics = input_payload.get("summary_metrics") or sdk.derive_summary_metrics(ring_results, records, outer_d_mm)
    tsi_res = evaluate_tsi(summary_metrics["tsi"], rules, outer_d_mm=outer_d_mm)
    cc_res = evaluate_cloud_copula(summary_metrics["cloud_copula"], rules)

    return {
        "rules_version": rules["version"],
        "ring_count": len(ring_results),
        "outer_diameter_mm": outer_d_mm,
        "ring_width_mm": ring_w_mm,
        "ring_results": ring_results,
        "countermeasure_sections": countermeasure_sections,
        "section_level": section_level,
        "interval_level": interval_level,
        "redline_triggered": bool(redline_hits),
        "redline_hits": redline_hits,
        "unknown_defects": unknown_defects,
        "summary_estimated": bool(summary_metrics.get("is_estimated")),
        "summary_estimation_note": str(summary_metrics.get("estimation_note") or ""),
        "measures": {
            "maintenance_510": maint_summary,
            "operation_511": op_measure,
            "single_508_top": rules["measures"]["single_508"]["rows"][str(interval_level)],
        },
        "cross_methods": {
            "cecs788": {
                "interval_level": interval_level,
                "grade_5_rings": sum(1 for r in ring_results if r["thir"] == 5),
                "grade_4_rings": sum(1 for r in ring_results if r["thir"] == 4),
                "grade_3_rings": sum(1 for r in ring_results if r["thir"] == 3),
                "section_count": len(countermeasure_sections),
            },
            "tsi": tsi_res,
            "cloud_copula": cc_res,
        },
    }


def _derive_summary_metrics(
    ring_results: list[dict[str, Any]],
    records: list[dict[str, Any]],
    outer_d_mm: float,
) -> dict[str, Any]:
    """当输入为纯逐环记录表时，自动聚合生成区间级 TSI 与云-Copula 输入向量。"""
    n_rings = max(len(ring_results), 1)
    conv_permille = []
    crack_widths = []
    crack_lengths = []
    leak_areas = []
    spall_diams = []
    spall_depths = []
    spall_areas = []
    leak_states = []

    for rec in records:
        dt = str(rec.get("defect_type", "")).lower()
        if dt in ("convergence", "收敛变形", "横向收敛") and rec.get("convergence_val") is not None:
            v = float(rec["convergence_val"])
            if str(rec.get("convergence_unit") or "permille_D") == "mm":
                v = (v / outer_d_mm) * 1000.0
            conv_permille.append(v)
        elif dt in ("crack", "裂缝"):
            if rec.get("width_mm") is not None:
                crack_widths.append(float(rec["width_mm"]))
            crack_lengths.append(float(rec.get("length_m") or 0.8))
        elif dt in ("leakage", "渗漏水", "渗水"):
            leak_areas.append(float(rec.get("area_m2") or 0.18))
            if rec.get("leakage_state") is not None:
                leak_states.append(int(rec["leakage_state"]))
        elif dt in ("spalling", "剥落", "剥落剥离", "剥落与露筋", "压溃"):
            if rec.get("diameter_mm") is not None:
                spall_diams.append(float(rec["diameter_mm"]))
            if rec.get("depth_mm") is not None:
                spall_depths.append(float(rec["depth_mm"]))
            spall_areas.append(float(rec.get("area_m2") or 0.05))

    cave_p = round(sum(conv_permille) / len(conv_permille), 3) if conv_permille else 8.5
    cave_mm = round(cave_p * outer_d_mm / 1000.0, 2)
    area_100m2 = max((n_rings * 23.37) / 100.0, 0.1)
    dl = round(sum(leak_areas) / area_100m2, 3)
    dc = round(sum(crack_lengths) / area_100m2, 3)
    ds = round(sum(spall_areas) / area_100m2, 3)
    max_cw = max(crack_widths) if crack_widths else 0.35
    max_cl = max(crack_lengths) if crack_lengths else 0.8
    max_la = max(leak_areas) if leak_areas else 0.0
    leak_pts_100m2 = round(len(leak_areas) / area_100m2, 3)
    avg_ls = sum(leak_states) / len(leak_states) if leak_states else 0.0
    x34 = round(max(0.1, 1.1 - 0.2 * avg_ls), 3) if avg_ls > 0 else 0.0
    x33 = 0.5 if leak_areas else 0.0

    return {
        "tsi": {
            "save": 32.0 if cave_p >= 9.0 else 14.0,
            "sdiff_ave": 21.0 if cave_p >= 9.0 else 11.0,
            "cave": cave_p,
            "cave_unit": "permille_D",
            "dl": dl,
            "dc": dc,
            "ds": ds,
        },
        "cloud_copula": {
            "X11": 48.0 if cave_p >= 9.0 else 18.0,
            "X12": 28.0 if cave_p >= 9.0 else 15.0,
            "X21": cave_mm,
            "X31": max_la,
            "X32": leak_pts_100m2,
            "X33": x33,
            "X34": x34,
            "X41": max_cl,
            "X42": max_cw,
            "X51": max(spall_diams) if spall_diams else 0.0,
            "X52": max(spall_depths) if spall_depths else 0.0,
        },
    }
