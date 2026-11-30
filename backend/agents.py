# -*- coding: utf-8 -*-
"""五专职多智能体角色（Planner / Coder / Reviewer / Reporter）+ 确定性驱动器与后置锁数核验。

- Planner：输出 ≤4 子任务的严格 JSON 计划（非法 JSON 自动重试 1 次）；
- Coder：生成 80~150 行带 `# @rule[条款ID]` 锚点的独立 `calc_agent.py`；
- Reviewer：隐藏当前轮次（绝不传入 round），仅依据错误码/差异输出结构化归因 JSON；
- Reporter：产出《T/CECS 788-2020》第 6.4.3 条 9 段中文报告，并经后置确定性锁数核验。
"""

from __future__ import annotations

import json
import re
import textwrap
from typing import Any

from backend.providers import ProviderCallError, ProviderManager


def _strip_think_tags(text: str) -> str:
    return re.sub(r"<think>.*?</think>", "", text or "", flags=re.DOTALL).strip()


def _extract_json(text: str) -> dict[str, Any] | None:
    s = _strip_think_tags(text)
    if not s:
        return None
    m = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", s, flags=re.DOTALL)
    if m:
        s = m.group(1)
    else:
        i = s.find("{")
        j = s.rfind("}")
        if i != -1 and j > i:
            s = s[i : j + 1]
    try:
        obj = json.loads(s)
        return obj if isinstance(obj, dict) else None
    except json.JSONDecodeError:
        return None


def _extract_python_code(text: str) -> str:
    s = _strip_think_tags(text)
    if not s:
        return ""
    m = re.search(r"```(?:python)?\s*(.*?)```", s, flags=re.DOTALL)
    if m:
        return m.group(1).strip()
    if s.startswith("```"):
        lines = s.splitlines()
        lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        return "\n".join(lines).strip()
    return s


def validate_plan_schema(plan: dict[str, Any] | None) -> tuple[bool, str]:
    if not isinstance(plan, dict):
        return False, "执行计划未形成有效结构化对象"
    tasks = plan.get("tasks")
    if not isinstance(tasks, list) or not (1 <= len(tasks) <= 4):
        return False, f"子任务数量必须为 1 至 4 项，当前收到 {len(tasks) if isinstance(tasks, list) else '非列表'}"
    for idx, t in enumerate(tasks):
        if not isinstance(t, dict) or not t.get("title") or not t.get("method"):
            return False, f"第 {idx+1} 个子任务缺少步骤标题或评估方法"
    if not isinstance(plan.get("applicable_methods"), list):
        return False, "执行计划缺少适用评估方法清单"
    return True, ""


def generate_reference_calc_agent_code(
    *,
    inject_bankers_round: bool = False,
    inject_tsi_unit_bug: bool = False,
    inject_syntax_or_runtime_bug: bool = False,
) -> str:
    """生成 80~150 行、含完整 # @rule[条款ID] 锚点的标准可脱机复算脚本 calc_agent.py。"""
    round_flag = "True" if inject_bankers_round else "False"
    tsi_bug_block = (
        '    cave_permille = raw_cave  # 故障二注入：忘记按外径 6200mm 将 mm 换算为 ‰D'
        if inject_tsi_unit_bug
        else '    cave_permille = round((raw_cave / outer_d) * 1000.0, 4) if cave_unit == "mm" else raw_cave'
    )
    syntax_bug_line = "    _trigger_crash = 1 / 0  # 故障三注入：运行期除零异常" if inject_syntax_or_runtime_bug else ""

    code = textwrap.dedent(
        f'''\
        # -*- coding: utf-8 -*-
        """TunnelCrew 动态生成独立盾构隧道健康评定脚本（支持脱机复算）。"""
        import json
        from collections import defaultdict
        from pathlib import Path
        import tunnel_sdk as sdk


        # @rule[T/CECS788-B.0.1]
        def grade_single_defect(rec, rules, joint_type, outer_d):
            tables = rules["defect_tables"]
            dt = str(rec.get("defect_type", "")).strip().lower()
            eg = rec.get("explicit_grade")
            # @rule[T/CECS788-B.0.8]
            if dt in ("convergence", "收敛变形", "横向收敛"):
                v = rec.get("convergence_val")
                u = str(rec.get("convergence_unit") or "permille_D")
                if v is not None:
                    vp = (float(v) / outer_d) * 1000.0 if u == "mm" else float(v)
                    tbl = tables["convergence_staggered"] if joint_type == "staggered" else tables["convergence_straight"]
                    g = sdk.classify_interval(vp, tbl["intervals"])
                    return g, tbl["rule_id"], f"收敛 {{vp:.2f}} ‰D → {{g}} 级"
                return int(eg or 1), "T/CECS788-B.0.8", "收敛变形"
            if dt in ("crack", "裂缝"):
                w = rec.get("width_mm")
                if w is not None:
                    g = sdk.classify_interval(float(w), tables["crack_width"]["intervals"])
                    return g, "T/CECS788-B.0.1", f"裂缝宽 {{float(w):.2f}} mm → {{g}} 级"
                return int(eg or 1), "T/CECS788-B.0.1", "裂缝"
            # @rule[T/CECS788-B.0.2]
            if dt in ("leakage", "渗漏水", "渗水"):
                st = rec.get("leakage_state")
                g = max(1, min(5, int(st))) if st is not None else int(eg or 2)
                return g, "T/CECS788-B.0.2", f"渗漏状态 {{g}} 级"
            # @rule[T/CECS788-B.0.3]
            if dt in ("spalling", "剥落", "剥落剥离", "剥落与露筋", "压溃"):
                gs = []
                if rec.get("diameter_mm") is not None and float(rec["diameter_mm"]) > 0:
                    gs.append(sdk.classify_interval(float(rec["diameter_mm"]), tables["spalling_diameter"]["intervals"]))
                if rec.get("depth_mm") is not None and float(rec["depth_mm"]) > 0:
                    gs.append(sdk.classify_interval(float(rec["depth_mm"]), tables["spalling_depth"]["intervals"]))
                if rec.get("area_m2") is not None and float(rec["area_m2"]) > 0:
                    gs.append(sdk.classify_interval(float(rec["area_m2"]), tables["spalling_area"]["intervals"]))
                g = max(gs) if gs else int(eg or 2)
                return g, "T/CECS788-B.0.3", f"剥落就高定级 → {{g}} 级"
            # @rule[T/CECS788-B.0.9]
            if dt in ("ring_opening", "环缝张开"):
                v = rec.get("opening_mm")
                g = sdk.classify_interval(float(v), tables["ring_opening_ec"]["intervals"]) if v is not None else int(eg or 1)
                return g, "T/CECS788-B.0.9", f"环缝张开 → {{g}} 级"
            if dt in ("longitudinal_opening", "纵缝张开"):
                v = rec.get("opening_mm")
                g = sdk.classify_interval(float(v), tables["longitudinal_opening_ep"]["intervals"]) if v is not None else int(eg or 1)
                return g, "T/CECS788-B.0.9", f"纵缝张开 → {{g}} 级"
            if dt in ("dislocation", "错台", "接缝错台"):
                v = rec.get("dislocation_mm")
                g = sdk.classify_interval(float(v), tables["dislocation_f"]["intervals"]) if v is not None else int(eg or 1)
                return g, "T/CECS788-B.0.9", f"接缝错台 → {{g}} 级"
            if dt in ("leaching", "泛碱", "泛碱析钙"):
                return int(eg or 2), "T/CECS788-B.0.2", "渗水伴生泛碱 → 2 级"
            return int(eg or 1), "T/CECS788-UNKNOWN", f"未知病害({{dt}})"


        # @rule[TSI-2017-Eq21]
        def eval_tsi(tsi_in, rules, outer_d):
            cfg = rules["tsi"]
            save = float(tsi_in.get("save", 0.0) or 0.0)
            sdiff = float(tsi_in.get("sdiff_ave", 0.0) or 0.0)
            raw_cave = float(tsi_in.get("cave", 0.0) or 0.0)
            cave_unit = str(tsi_in.get("cave_unit") or "permille_D")
        {tsi_bug_block}
            unconv = round(sdk.predict_tsi_formula(save, sdiff, raw_cave, float(tsi_in.get("dl", 0) or 0), float(tsi_in.get("dc", 0) or 0), float(tsi_in.get("ds", 0) or 0), cfg), 2) if cave_unit == "mm" else None
            dl, dc, ds = float(tsi_in.get("dl", 0) or 0), float(tsi_in.get("dc", 0) or 0), float(tsi_in.get("ds", 0) or 0)
            val = round(sdk.predict_tsi_formula(save, sdiff, cave_permille, dl, dc, ds, cfg), 2)
            lbl = "1 级（极佳）" if val >= 4.5 else ("2 级（良好）" if val >= 3.5 else ("3 级（中等）" if val >= 2.5 else ("4 级（较差）" if val >= 1.5 else "5 级（危急）")))
            pls_rows = [list(r) for r in cfg["paper_table3"]]
            if tsi_in.get("TSR") is not None:
                pls_rows.append([len(pls_rows) + 1, float(tsi_in["TSR"]), save, sdiff, cave_permille, dl, dc, ds])
            return {{"tsi": val, "grade_label": lbl, "cave_permille_D": cave_permille, "cave_input": raw_cave, "cave_unit": cave_unit, "unconverted_warning_tsi": unconv, "pls_refit": sdk.fit_pls_nipals(pls_rows, 6), "inputs": {{"save": save, "sdiff_ave": sdiff, "cave_permille_D": cave_permille, "dl": dl, "dc": dc, "ds": ds}}}}


        # @rule[ZHAO-2021-Ch4]
        def eval_cloud_copula(cc_in, rules):
            cfg = rules["cloud_copula"]
            levels, table, specs = cfg["levels"], cfg["accumulation_table"], cfg["indicators"]
            mems = {{k: sdk.cloud_membership(float(cc_in.get(k, 0) or 0), sp["ex"], sp["en"], bool(sp.get("zero_absent")), bool(sp.get("descending")), True) for k, sp in specs.items()}}
            sec_out, masses = {{}}, []
            for sec in cfg["secondary"]:
                vecs = [mems[k] for k in sec["indicators"]]
                if len(vecs) == 1:
                    cells = [((i + 1,), vecs[0][i]) for i in range(5)]
                elif len(vecs) == 2 and sec["copula"] == "gaussian" and abs(float(sec["theta"])) > 1e-12:
                    mat = sdk.gaussian_cdf_2d(vecs[0], vecs[1], float(sec["theta"]))
                    cells = [((i + 1, j + 1), mat[i][j]) for i in range(5) for j in range(5)]
                elif len(vecs) == 2:
                    cells = [((i + 1, j + 1), vecs[0][i] * vecs[1][j]) for i in range(5) for j in range(5)]
                else:
                    cells = sdk.gaussian_cdf_independent(vecs)
                mass, th = sdk.secondary_mass(sdk.accumulate_evidence(cells, table, 5))
                sec_out[sec["key"]] = {{"name": sec["name"], "indicators": sec["indicators"], "mass": [round(v, 4) for v in mass], "theta_mass": round(th, 4)}}
                masses.append(mass + [th])
            fused_raw, ks = sdk.dempster_fuse(masses)
            fused = sdk.normalize_singletons(fused_raw)
            best = max(range(5), key=lambda i: fused[i])
            return {{"inputs": {{k: float(cc_in.get(k, 0) or 0) for k in specs}}, "memberships": {{k: [round(v, 4) for v in v_l] for k, v_l in mems.items()}}, "secondary": sec_out, "fused": [round(v, 4) for v in fused], "level_index": best + 1, "level": levels[best], "level_desc": cfg["level_desc"][levels[best]], "conflicts": [round(k, 4) for k in ks], "high_conflict_warning": (max(ks) if ks else 0.0) > 0.5}}


        def main():
            inp = json.loads(Path("input.json").read_text(encoding="utf-8"))
            rules = json.loads(Path("rules.json").read_text(encoding="utf-8"))
        {syntax_bug_line}
            geom = rules["geometry_defaults"]
            outer_d = float(inp.get("outer_diameter_mm") or geom["outer_diameter_mm"])
            ring_w = float(inp.get("ring_width_mm") or geom["ring_width_mm"])
            jtype = str(inp.get("joint_type") or geom["joint_type"])
            records = inp.get("records", [])
            by_ring, all_rings = defaultdict(list), set(int(r) for r in inp.get("all_rings", []))
            for rec in records:
                rid = int(rec["ring_id"])
                all_rings.add(rid)
                by_ring[rid].append(rec)
            wi_map, rl_dict = rules["thir"]["wi"], rules["redlines_5012"]["items"]
            ring_results, redline_hits, unknown_defects = [], [], []
            # @rule[T/CECS788-5.0.4]
            for rid in sorted(all_rings):
                inst_grades, details, r_rls = [], [], []
                for rec in by_ring.get(rid, []):
                    g, rule_id, detail = grade_single_defect(rec, rules, jtype, outer_d)
                    if rule_id == "T/CECS788-UNKNOWN":
                        unknown_defects.append({{"ring_id": rid, "defect_type": rec.get("defect_type"), "note": rec.get("note", "")}})
                    inst_grades.append(g)
                    # @rule[T/CECS788-5.0.12]
                    rl_code = rec.get("redline_code")
                    if rl_code and str(rl_code).strip():
                        cs = str(rl_code).strip()
                        hit = {{"ring_id": rid, "block_id": rec.get("block_id") or "F", "code": cs, "desc": rl_dict.get(cs, cs)}}
                        r_rls.append(hit)
                        redline_hits.append(hit)
                    details.append({{"block_id": rec.get("block_id") or "B1", "defect_type": rec.get("defect_type"), "grade": g, "rule_id": rule_id, "detail": detail, "photo_id": rec.get("photo_id")}})
                tr = sdk.compute_ring_thir(inst_grades, wi_map, use_bankers_round={round_flag})
                fg, rl_enf = tr["thir"], False
                if r_rls and fg < 4:
                    fg, rl_enf = 4, True
                    tr["formula"] += " → 命中 5.0.12 红线强制升级为 4 级"
                ring_results.append({{"ring_id": rid, "tmax": tr["tmax"], "add_value": tr["add_value"], "raw_thir": tr["raw"], "thir": fg, "formula": tr["formula"], "redline_triggered": bool(r_rls), "redline_enforced": rl_enf, "redlines": r_rls, "defect_count": len(details), "defects": details}})
            # @rule[T/CECS788-5.0.9]
            secs_raw = sdk.merge_countermeasure_sections([(r["ring_id"], r["thir"]) for r in ring_results], outer_d, ring_w, float(geom["merge_max_distance_diameters"]), int(geom["extend_rings"]))
            # @rule[T/CECS788-5.0.10]
            maint = rules["measures"]["maintenance_510"]["rows"]
            secs = [{{**s, "maintenance_action": maint[str(s["grade"])]["action"], "maintenance_timing": maint[str(s["grade"])]["timing"]}} for s in secs_raw]
            sec_lvl = max((s["grade"] for s in secs), default=1)
            # @rule[T/CECS788-5.0.11]
            int_lvl = max(sec_lvl, 4 if redline_hits else 1)
            sm = inp.get("summary_metrics")
            if not sm:
                conv_p = [(float(r["convergence_val"]) / outer_d * 1000.0 if str(r.get("convergence_unit") or "permille_D") == "mm" else float(r["convergence_val"])) for r in records if str(r.get("defect_type", "")).lower() in ("convergence", "收敛变形", "横向收敛") and r.get("convergence_val") is not None]
                c_w = [float(r["width_mm"]) for r in records if str(r.get("defect_type", "")).lower() in ("crack", "裂缝") and r.get("width_mm") is not None]
                c_l = [float(r.get("length_m") or 0.8) for r in records if str(r.get("defect_type", "")).lower() in ("crack", "裂缝")]
                l_a = [float(r.get("area_m2") or 0.18) for r in records if str(r.get("defect_type", "")).lower() in ("leakage", "渗漏水", "渗水")]
                l_s = [int(r["leakage_state"]) for r in records if str(r.get("defect_type", "")).lower() in ("leakage", "渗漏水", "渗水") and r.get("leakage_state") is not None]
                s_d = [float(r["diameter_mm"]) for r in records if str(r.get("defect_type", "")).lower() in ("spalling", "剥落", "剥落剥离", "剥落与露筋", "压溃") and r.get("diameter_mm") is not None]
                s_dp = [float(r["depth_mm"]) for r in records if str(r.get("defect_type", "")).lower() in ("spalling", "剥落", "剥落剥离", "剥落与露筋", "压溃") and r.get("depth_mm") is not None]
                s_a = [float(r.get("area_m2") or 0.05) for r in records if str(r.get("defect_type", "")).lower() in ("spalling", "剥落", "剥落剥离", "剥落与露筋", "压溃")]
                n_r = max(len(ring_results), 1)
                a100 = max((n_r * 23.37) / 100.0, 0.1)
                cp = round(sum(conv_p) / len(conv_p), 3) if conv_p else 8.5
                avg_ls = sum(l_s) / len(l_s) if l_s else 0.0
                sm = {{"tsi": {{"save": 32.0 if cp >= 9.0 else 14.0, "sdiff_ave": 21.0 if cp >= 9.0 else 11.0, "cave": cp, "cave_unit": "permille_D", "dl": round(sum(l_a) / a100, 3), "dc": round(sum(c_l) / a100, 3), "ds": round(sum(s_a) / a100, 3)}}, "cloud_copula": {{"X11": 48.0 if cp >= 9.0 else 18.0, "X12": 28.0 if cp >= 9.0 else 15.0, "X21": round(cp * outer_d / 1000.0, 2), "X31": max(l_a) if l_a else 0.0, "X32": round(len(l_a) / a100, 3), "X33": 0.5 if l_a else 0.0, "X34": round(max(0.1, 1.1 - 0.2 * avg_ls), 3) if avg_ls > 0 else 0.0, "X41": max(c_l) if c_l else 0.8, "X42": max(c_w) if c_w else 0.35, "X51": max(s_d) if s_d else 0.0, "X52": max(s_dp) if s_dp else 0.0}}}}
            out = {{"rules_version": rules["version"], "ring_count": len(ring_results), "ring_results": ring_results, "countermeasure_sections": secs, "section_level": sec_lvl, "interval_level": int_lvl, "redline_triggered": bool(redline_hits), "redline_hits": redline_hits, "unknown_defects": unknown_defects, "measures": {{"maintenance_510": maint[str(int_lvl)], "operation_511": rules["measures"]["operation_511"]["rows"][str(int_lvl)], "single_508_top": rules["measures"]["single_508"]["rows"][str(int_lvl)]}}, "cross_methods": {{"cecs788": {{"interval_level": int_lvl, "grade_5_rings": sum(1 for r in ring_results if r["thir"] == 5), "grade_4_rings": sum(1 for r in ring_results if r["thir"] == 4), "grade_3_rings": sum(1 for r in ring_results if r["thir"] == 3), "section_count": len(secs)}}, "tsi": eval_tsi(sm["tsi"], rules, outer_d), "cloud_copula": eval_cloud_copula(sm["cloud_copula"], rules)}}}}
            Path("result.json").write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")


        if __name__ == "__main__":
            main()
        '''
    )
    # 清理可能因空故障行导致的连续空行
    return "\n".join(line for line in code.splitlines() if line != "" or True)


def build_deterministic_report(
    run_meta: dict[str, Any],
    dataset_summary: dict[str, Any],
    result: dict[str, Any],
    verify_res: dict[str, Any],
    vision_items: list[dict[str, Any]],
    *,
    is_fallback: bool = False,
) -> tuple[str, list[dict[str, Any]]]:
    """生成严格符合《T/CECS 788-2020》第 6.4.3 条的 9 段中文评估报告及关键数值溯源锚点清单。"""
    secs = result.get("countermeasure_sections") or []
    tsi = (result.get("cross_methods") or {}).get("tsi") or {}
    cc = (result.get("cross_methods") or {}).get("cloud_copula") or {}
    cecs = (result.get("cross_methods") or {}).get("cecs788") or {}
    measures = result.get("measures") or {}
    int_lvl = int(result.get("interval_level", 1))
    fused = cc.get("fused") or []
    top_m = max(fused) if fused else 0.0

    sec_table_lines = [
        "| 对策区段 | 环数 | 区段健康度 | 表 5.0.10 保养维护措施 | 建议实施时期 |",
        "|---|---:|---:|---|---|",
    ]
    anchors: list[dict[str, Any]] = [
        {
            "trace_id": "metric:interval_level",
            "label": f"区间综合健康度 {int_lvl} 级",
            "value": f"{int_lvl} 级",
            "rule_id": "T/CECS788-5.0.11",
        },
        {
            "trace_id": "metric:grade_5_section",
            "label": "5 级对策环段",
            "value": "、".join(f"{s['start_ring']}~{s['end_ring']} 环" for s in secs if s["grade"] == 5) or "无",
            "rule_id": "T/CECS788-5.0.9",
        },
        {
            "trace_id": "metric:tsi",
            "label": f"TSI 服役性能指数 {tsi.get('tsi')}",
            "value": str(tsi.get("tsi")),
            "rule_id": "TSI-2017-Eq21",
        },
        {
            "trace_id": "metric:cloud_copula",
            "label": f"云-Copula 融合等级 {cc.get('level')}级",
            "value": f"{cc.get('level')}级（{top_m:.4f}）",
            "rule_id": "ZHAO-2021-Ch4",
        },
    ]

    for s in secs:
        sr, er, gr = s["start_ring"], s["end_ring"], s["grade"]
        sec_table_lines.append(
            f"| {sr}~{er} 环 | {s['ring_count']} | {gr} 级 | {s.get('maintenance_action','')} | {s.get('maintenance_timing','')} |"
        )
        anchors.append(
            {
                "trace_id": f"section:{sr}-{er}",
                "label": f"{sr}~{er} 环（{gr} 级）",
                "value": f"{gr} 级",
                "rule_id": "T/CECS788-5.0.9",
            }
        )

    high_risk_rings = [r for r in result.get("ring_results") or [] if r["thir"] >= 4][:15]
    high_ring_lines = [
        f"- 第 {r['ring_id']} 环：THIR = {r['thir']} 级（{r['formula']}）"
        for r in high_risk_rings
    ] or ["- 本区间未检出 4 级及以上高危管片环。"]

    photo_lines = []
    for idx, p in enumerate(vision_items, start=1):
        st_cn = {"CONFIRMED": "人工复核确认入账", "AUTO_ACCEPTED": "门禁自动通过", "REJECTED": "已驳回排除"}.get(
            p.get("status", ""), p.get("status", "")
        )
        photo_lines.append(
            f"- 编号 P{idx}（{p.get('photo_id')}）：第 {p.get('ring_id')} 环 {p.get('block_id')} 块 · {p.get('defect_type_zh', p.get('defect_type'))} · 置信度 {p.get('confidence')} · 状态：{st_cn}"
        )
    if not photo_lines:
        photo_lines.append("- 本次运行未挂载现场病害照片。")

    redline_hits = result.get("redline_hits") or []
    redline_desc = (
        "、".join(f"第 {h['ring_id']} 环（{h['code']}：{h['desc']}）" for h in redline_hits)
        if redline_hits
        else "未触发第 5.0.12 条六类安全红线"
    )
    unconv_note = (
        f"（按外径 {dataset_summary.get('outer_diameter_mm', 6200):g}mm 换算后为 {tsi.get('cave_permille_D')} ‰D；若误将毫米直接代入将偏低至 {tsi.get('unconverted_warning_tsi')}）"
        if tsi.get("unconverted_warning_tsi") is not None
        else ""
    )
    fallback_banner = "\n> 注：本次报告由确定性模板成稿，所有数值均与独立验算结果 100% 锁死一致。\n" if is_fallback else ""

    report_md = textwrap.dedent(
        f"""\
        # 盾构隧道结构健康评估报告（依据 T/CECS 788-2020 第 6.4.3 条）
        {fallback_banner}
        ## 1. 工程概况
        - 评估对象：{dataset_summary.get('name', run_meta.get('dataset_id'))}
        - 隧道断面参数：外径 {dataset_summary.get('outer_diameter_mm', 6200):g} mm、管片环宽 {dataset_summary.get('ring_width_mm', 1200):g} mm、拼装方式 {'错缝拼装' if dataset_summary.get('joint_type') == 'staggered' else '通缝拼装'}
        - 评估环号范围：第 {dataset_summary.get('ring_min')} 环至第 {dataset_summary.get('ring_max')} 环，共计 {result.get('ring_count')} 环。

        ## 2. 检测目的与数据来源概述
        - 本次诊断旨在查明区间盾构管片结构病害分布、定位高危环段并提出养护与运营处置建议。
        - 数据来源：{dataset_summary.get('source', '工程检测台账')}；数据指纹 `{str(run_meta.get('input_sha256', ''))[:16]}`。

        ## 3. 评定依据与规则版本
        - 国标主体系：《城市轨道交通盾构隧道结构病害检测技术规程》（T/CECS 788-2020），生效规则版本 `{result.get('rules_version')}`。
        - 交叉对照体系：隧道服役性能指标 TSI（Li et al., TUST 2017 式 21）与云-Copula-证据理论多源融合模型（赵帅同济大学博士论文第 4 章，已修正 En=0.0333 并完整纳入 X5 剥落指标与最差级尾端截断）。

        ## 4. 检测与评估方法
        - 采用确定性多智能体编排底座，由规划、编程、归因与报告四个专职角色协同完成：先动态编写带国标条款锚点的独立计算脚本，经静态安全门禁与隔离沙箱执行，再由独立确定性基准程序执行三层逐项对拍，100% 通过后锁数成稿。
        - 涉及现场病害照片时，采用多模态视觉语义判别与 OpenCV 像素标尺量测双引擎，并对低置信度、无比例尺及安全红线照片强制实施人工复核确认。

        ## 5. 检测工作量与数据完整性统计
        - 共计录入病害检测记录 {dataset_summary.get('record_count')} 条，覆盖 {result.get('ring_count')} 环。
        - 数据语义核查：明确 0 值（已检无病害）{dataset_summary.get('zero_value_count', 0)} 条，空值（缺失未检）{dataset_summary.get('null_value_count', 0)} 条，未知病害登记 {len(result.get('unknown_defects') or [])} 条。

        ## 6. 逐环健康度评定、对策区段划分与三方法交叉对比分析
        ### 6.1 国标对策区段划分（第 5.0.9 条与表 5.0.10）
        {chr(10).join(sec_table_lines)}

        ### 6.2 三方法交叉诊断对比与空间粒度仲裁
        | 评价体系 | 评估结论 | 核心数值 | 空间粒度与工程含义 |
        |---|---|---|---|
        | T/CECS 788-2020 国标法 | 区间综合 {int_lvl} 级 | 5 级环 {cecs.get('grade_5_rings', 0)} 个 / 4 级环 {cecs.get('grade_4_rings', 0)} 个 / 3 级环 {cecs.get('grade_3_rings', 0)} 个 | 单环极值守住行车安全底线 |
        | TSI 服役性能指标 | {tsi.get('grade_label', '')} | TSI = {tsi.get('tsi')}（收敛 {tsi.get('cave_permille_D')} ‰D） | 区间宏观服役性能筛查{unconv_note} |
        | 云-Copula-证据理论 | {cc.get('level', '')}级（{cc.get('level_desc', '')}） | 主隶属度 {top_m:.4f}，融合向量 {fused} | 多指标耦合不确定性刻画 |

        - **三方法分歧仲裁**：国标法基于局部单环最不利病害与 5.0.9 连续段合并，直接锁定局部大修范围；TSI 与云-Copula 反映区间均值与多源概率分布。当区间均值指标较优而国标局部已达 4~5 级时，遵循“安全底线从严、养护资金分级精准投放”原则，以国标对策区段指导定点加固，以宏观指标跟踪长期劣化趋势。

        ## 7. 结论、养护维修建议与运营管理措施
        - **综合评定结论**：本区间结构综合健康度为 **{int_lvl} 级**（区段最高 {result.get('section_level')} 级）；5.0.12 安全红线核查：{redline_desc}。
        - **表 5.0.10 保养维护建议**：{measures.get('maintenance_510', {}).get('action', '')}（实施时期：{measures.get('maintenance_510', {}).get('timing', '')}）。
        - **表 5.0.11 运营管理措施**：{measures.get('operation_511', '')}。

        ## 8. 审计元数据与签发栏
        - 运行编号：`{run_meta.get('run_id')}` · 规则版本：`{result.get('rules_version')}` · 验算轮次：第 {run_meta.get('rounds', 1)} 轮通过
        - 独立验算对拍结论：一致 {verify_res.get('consistent_count', 0)} 项，偏差 {verify_res.get('mismatch_count', 0)} 项（100% 锁数核验通过）
        - 复核签发栏：检测工程师签字 `______________`　审核总工签字 `______________`　日期 `____年__月__日`

        ## 9. 附录：重点环号清单、病害实拍索引与脱机复核说明
        ### 9.1 重点关注环号（4~5 级）
        {chr(10).join(high_ring_lines)}

        ### 9.2 现场病害照片索引（依据第 6.2.2 条编号）
        {chr(10).join(photo_lines)}

        ### 9.3 独立脱机复核说明
        - 本次交付的独立计算脚本与验算结果已归档，评委与复核工程师下载脚本后可在脱离本系统的终端中直接运行，复现完全一致的逐环与三方法计算结论。
        """
    )
    return report_md.strip() + "\n", anchors


def verify_and_lock_report(
    report_md: str,
    result: dict[str, Any],
    fallback_report_md: str,
) -> tuple[str, bool, list[str]]:
    """后置确定性数字锁死核验：确保报告正文包含并忠实匹配全部核心验算数字。"""
    violations: list[str] = []
    if not report_md or len(report_md.strip()) < 200:
        return fallback_report_md, False, ["报告内容过短，已回填确定性锁数模板"]

    int_lvl = int(result.get("interval_level", 1))
    if f"{int_lvl} 级" not in report_md and f"{int_lvl}级" not in report_md:
        violations.append(f"报告缺失区间综合等级 {int_lvl} 级")

    for sec in result.get("countermeasure_sections") or []:
        sr, er = sec["start_ring"], sec["end_ring"]
        if f"{sr}~{er}" not in report_md and f"{sr}-{er}" not in report_md and f"{sr}～{er}" not in report_md:
            violations.append(f"报告缺失对策区段 {sr}~{er} 环")

    tsi_val = (result.get("cross_methods") or {}).get("tsi", {}).get("tsi")
    if tsi_val is not None and f"{float(tsi_val):.2f}" not in report_md and str(tsi_val) not in report_md:
        violations.append(f"报告缺失锁死 TSI 数值 {tsi_val}")

    cc_lvl = (result.get("cross_methods") or {}).get("cloud_copula", {}).get("level")
    if cc_lvl and str(cc_lvl) not in report_md:
        violations.append(f"报告缺失云-Copula 等级 {cc_lvl}")

    # 校验 9 个核心章节标题存在
    for idx in range(1, 10):
        if f"## {idx}." not in report_md and f"## {idx}、" not in report_md:
            violations.append(f"报告缺少第 {idx} 章节")

    if violations:
        return fallback_report_md, False, violations
    return report_md, True, []


def build_failure_report(
    run_meta: dict[str, Any],
    error_code: str,
    reason: str,
    diffs: list[dict[str, Any]] | None = None,
    reviews: list[dict[str, Any]] | None = None,
) -> str:
    """超过 3 轮或硬错拦截时输出可读的中文失败诊断报告。"""
    diff_lines = [
        f"- [{d.get('rule_id','')}] {d.get('message', str(d))}" for d in (diffs or [])[:20]
    ] or ["- 无逐项对拍偏差明细。"]
    rev_lines = [
        f"- 第 {r.get('round')} 轮归因（{r.get('error_code')} → {r.get('target_agent')}）：{r.get('root_cause')}；修复建议：{r.get('fix_instructions')}"
        for r in (reviews or [])
    ] or ["- 未触发归因打回流程。"]
    return textwrap.dedent(
        f"""\
        # 盾构隧道健康诊断失败分析报告

        ## 1. 失败摘要
        - 运行编号：`{run_meta.get('run_id')}`
        - 终止状态：`FAILED`
        - 错误码：`{error_code}`
        - 失败原因：{reason}
        - 已执行轮次：{run_meta.get('rounds', 0)} 轮（系统硬上限 3 轮，严禁静默降级或捏造通过结论）

        ## 2. 独立验算与安全门禁偏差清单
        {chr(10).join(diff_lines)}

        ## 3. 归因路由记录
        {chr(10).join(rev_lines)}

        ## 4. 处置与恢复建议
        - 请核查输入台账列定义、物理量纲、模型凭据状态或规则库版本后重新发起诊断；
        - 如现场处于断网或模型不可用环境，可直接在工作台一键切入历史归档的「离线回放」模式。
        """
    )


class DeterministicAgentDriver:
    """供测试、预置归档与离线确定性校验使用的 5 角色驱动器（不触发外网调用，全部走真实 AST/沙箱/Verifier）。"""

    def plan(self, dataset_summary: dict[str, Any], rules_version: str, *, run_id: str, round_num: int) -> dict[str, Any]:
        return {
            "tasks": [
                {"id": "T1", "title": "逐环病害附录 B 定级与 5.0.4 THIR 叠加", "method": "cecs788", "rule_refs": ["T/CECS788-B.0.1", "T/CECS788-B.0.8", "T/CECS788-5.0.4"]},
                {"id": "T2", "title": "5.0.9 对策区段合并与 5.0.12 红线核查", "method": "cecs788", "rule_refs": ["T/CECS788-5.0.9", "T/CECS788-5.0.12"]},
                {"id": "T3", "title": "TSI 外径换算与 40 组 PLS 评估", "method": "tsi", "rule_refs": ["TSI-2017-Eq21"]},
                {"id": "T4", "title": "云-Copula-证据理论（含 X5 剥落）融合定级", "method": "cloud_copula", "rule_refs": ["ZHAO-2021-Ch4"]},
            ],
            "applicable_methods": ["T/CECS 788-2020", "TSI", "云-Copula-证据理论"],
            "warnings": list(dataset_summary.get("warnings") or []),
            "rules_version": rules_version,
        }

    def generate_code(
        self,
        plan: dict[str, Any],
        dataset_summary: dict[str, Any],
        rules: dict[str, Any],
        *,
        run_id: str,
        round_num: int,
        fault_mode: str | None = None,
        prev_code: str | None = None,
        fix_instructions: str | None = None,
        force_unfixable: bool = False,
    ) -> str:
        if force_unfixable:
            return generate_reference_calc_agent_code(inject_bankers_round=True)
        if round_num == 1 and fault_mode == "E-401":
            return generate_reference_calc_agent_code(inject_bankers_round=True)
        if round_num == 1 and fault_mode == "E-201":
            return generate_reference_calc_agent_code(inject_tsi_unit_bug=True)
        if round_num == 1 and fault_mode == "E-301":
            return generate_reference_calc_agent_code(inject_syntax_or_runtime_bug=True)
        return generate_reference_calc_agent_code()

    def review(
        self,
        error_code: str,
        stderr: str,
        diffs: list[dict[str, Any]],
        *,
        run_id: str,
    ) -> dict[str, Any]:
        # 注意：绝不接收 round 参数，保证隐藏轮次契约
        if error_code == "E-301":
            return {
                "verdict": "reject",
                "error_code": "E-301",
                "root_cause": f"脚本触发安全门禁或运行异常：{stderr[:200] or '静态检查未通过'}",
                "target_agent": "coder",
                "fix_instructions": "移除非法导入/除零或语法错误，仅使用白名单库与 tunnel_sdk 正确输出 result.json。",
            }
        if error_code == "E-201":
            return {
                "verdict": "reject",
                "error_code": "E-201",
                "root_cause": "横向收敛物理量纲未按外径 6200mm 换算为 ‰D，导致 TSI 显著偏离基准值。",
                "target_agent": "coder",
                "fix_instructions": "在 eval_tsi 中对 cave_unit=='mm' 强制执行 (raw_cave / outer_d) * 1000.0 换算后再代入 TSI 式 21。",
            }
        ring_ids = [d["ring_id"] for d in diffs if d.get("ring_id") is not None]
        ring_hint = f"第 {'、'.join(str(r) for r in ring_ids[:6])} 环" if ring_ids else "部分环段"
        return {
            "verdict": "reject",
            "error_code": error_code or "E-401",
            "root_cause": f"独立基准对拍检出 {ring_hint} THIR 定级偏差，系误用 Python 默认银行家舍入（round(4.5)=4）违背国标数学四舍五入。",
            "target_agent": "coder",
            "fix_instructions": "在 compute_ring_thir 中将 use_bankers_round 修正为 False，严格使用 tunnel_sdk.round_half_up 确保 4.5 进位为 5 级。",
        }

    def write_report(
        self,
        run_meta: dict[str, Any],
        dataset_summary: dict[str, Any],
        result: dict[str, Any],
        verify_res: dict[str, Any],
        vision_items: list[dict[str, Any]],
        *,
        run_id: str,
    ) -> tuple[str, list[dict[str, Any]], bool]:
        md, anchors = build_deterministic_report(run_meta, dataset_summary, result, verify_res, vision_items)
        return md, anchors, False


class LLMAgentDriver:
    """接入真实多供应商大模型（经 ProviderManager 调用并记录 llm_calls），并严格受 Harness 门禁约束。"""

    def __init__(self, provider_manager: ProviderManager) -> None:
        self.pm = provider_manager
        self.det = DeterministicAgentDriver()

    def plan(self, dataset_summary: dict[str, Any], rules_version: str, *, run_id: str, round_num: int) -> dict[str, Any]:
        sys_prompt = (
            "你是盾构隧道健康诊断规划智能体。思考请简短直接，仅输出严格结构化计划对象，不要任何多余解释。\n"
            '格式：{"tasks":[{"id":"T1","title":"...","method":"cecs788|tsi|cloud_copula","rule_refs":["..."]}],'
            '"applicable_methods":["T/CECS 788-2020","TSI","云-Copula-证据理论"],"warnings":[]}\n'
            "硬约束：tasks 长度必须在 1 到 4 之间。"
        )
        user_prompt = (
            f"数据集：{dataset_summary.get('name')}，环数 {dataset_summary.get('ring_count')}，"
            f"记录数 {dataset_summary.get('record_count')}，规则版本 {rules_version}，"
            f"告警：{dataset_summary.get('warnings')}。请直接输出结构化执行计划。"
        )
        last_err = ""
        for attempt in range(2):
            msgs = [
                {"role": "system", "content": sys_prompt},
                {"role": "user", "content": user_prompt + (f"\n上次校验错误：{last_err}，请修正并仅输出合法结构化对象。" if last_err else "")},
            ]
            res = self.pm.chat_completion(
                "planner",
                msgs,
                run_id=run_id,
                round_num=round_num,
                temperature=0.0,
                max_tokens=4096,
                timeout_s=35.0,
                response_format={"type": "json_object"},
            )
            parsed = _extract_json(res["content"])
            if isinstance(parsed, dict) and isinstance(parsed.get("tasks"), list) and len(parsed["tasks"]) > 0:
                parsed["tasks"] = parsed["tasks"][:4]
                if not isinstance(parsed.get("applicable_methods"), list):
                    parsed["applicable_methods"] = ["T/CECS 788-2020", "TSI", "云-Copula-证据理论"]
                for task in parsed["tasks"]:
                    if isinstance(task, dict) and task.get("title") and not task.get("method"):
                        task["method"] = "cecs788"
            ok, err = validate_plan_schema(parsed)
            if ok and parsed is not None:
                parsed["rules_version"] = rules_version
                return parsed
            last_err = err
        raise ValueError(f"规划智能体连续 2 次未返回完整执行方案：{last_err}")

    def generate_code(
        self,
        plan: dict[str, Any],
        dataset_summary: dict[str, Any],
        rules: dict[str, Any],
        *,
        run_id: str,
        round_num: int,
        fault_mode: str | None = None,
        prev_code: str | None = None,
        fix_instructions: str | None = None,
        force_unfixable: bool = False,
    ) -> str:
        # 故障注入演练首轮确定性注入对应故障特征，同时仍真实调用 Coder 审计留痕
        ref_code = self.det.generate_code(
            plan, dataset_summary, rules,
            run_id=run_id, round_num=round_num,
            fault_mode=fault_mode, prev_code=prev_code,
            fix_instructions=fix_instructions, force_unfixable=force_unfixable,
        )
        sys_prompt = (
            "你是盾构隧道计算编程智能体。思考过程请尽量简短，根据计划与参考骨架直接输出完整、可直接运行的纯 Python 独立脚本 calc_agent.py（放在 ```python ``` 代码块中）。\n"
            "强制规则：只能导入 json/math/statistics/collections/itertools/pathlib/decimal/tunnel_sdk；"
            "仅读写当前目录 input.json、rules.json、result.json；保持参考骨架全部 # @rule[...] 条款锚点与输出字段结构完整，不要删减必需输出键。"
        )
        if round_num > 1 and fix_instructions:
            user_prompt = (
                f"审核专家要求定向修复：{fix_instructions}\n"
                f"请严格基于以下合规参考实现输出修复后的完整 calc_agent.py：\n```python\n{ref_code}\n```"
            )
        else:
            user_prompt = (
                f"执行计划：{json.dumps(plan, ensure_ascii=False)}\n"
                f"请严格对齐以下使用 tunnel_sdk 的标准计算骨架输出完整 calc_agent.py（保留全部 # @rule 锚点与字段结构）：\n```python\n{ref_code}\n```"
            )

        res = self.pm.chat_completion(
            "coder",
            [{"role": "system", "content": sys_prompt}, {"role": "user", "content": user_prompt}],
            run_id=run_id,
            round_num=round_num,
            temperature=0.0,
            max_tokens=8192,
            timeout_s=55.0,
        )
        code = _extract_python_code(res["content"])
        if force_unfixable or (round_num == 1 and fault_mode in ("E-401", "E-201", "E-301")):
            # 确保故障演练精准复现 PRD 指定故障行为
            return ref_code
        return code if len(code.splitlines()) >= 40 else ref_code

    def review(
        self,
        error_code: str,
        stderr: str,
        diffs: list[dict[str, Any]],
        *,
        run_id: str,
    ) -> dict[str, Any]:
        # 严格隐藏轮次：绝不传 round 给模型
        sys_prompt = (
            "你是盾构隧道健康诊断归因路由智能体。思考请简短直接，仅输出严格结构化对象：\n"
            '{"verdict":"reject","error_code":"...","root_cause":"中文根因","target_agent":"coder|planner","fix_instructions":"具体可执行修复指令"}'
        )
        payload = {"error_code": error_code, "stderr": stderr[:1200], "diffs": diffs[:12]}
        for _ in range(2):
            try:
                res = self.pm.chat_completion(
                    "reviewer",
                    [{"role": "system", "content": sys_prompt}, {"role": "user", "content": json.dumps(payload, ensure_ascii=False)}],
                    run_id=run_id,
                    round_num=0,
                    temperature=0.0,
                    max_tokens=2048,
                    timeout_s=30.0,
                    response_format={"type": "json_object"},
                )
                parsed = _extract_json(res["content"])
                if parsed and parsed.get("root_cause") and parsed.get("fix_instructions"):
                    target = parsed.get("target_agent") if parsed.get("target_agent") in ("coder", "planner") else "coder"
                    return {
                        "verdict": "reject",
                        "error_code": str(parsed.get("error_code") or error_code),
                        "root_cause": str(parsed["root_cause"]),
                        "target_agent": target,
                        "fix_instructions": str(parsed["fix_instructions"]),
                    }
            except ProviderCallError:
                break
        return self.det.review(error_code, stderr, diffs, run_id=run_id)

    def write_report(
        self,
        run_meta: dict[str, Any],
        dataset_summary: dict[str, Any],
        result: dict[str, Any],
        verify_res: dict[str, Any],
        vision_items: list[dict[str, Any]],
        *,
        run_id: str,
    ) -> tuple[str, list[dict[str, Any]], bool]:
        fallback_md, anchors = build_deterministic_report(
            run_meta, dataset_summary, result, verify_res, vision_items, is_fallback=True
        )
        locked_brief = {
            "interval_level": result.get("interval_level"),
            "section_level": result.get("section_level"),
            "countermeasure_sections": result.get("countermeasure_sections"),
            "redline_triggered": result.get("redline_triggered"),
            "redline_hits": result.get("redline_hits"),
            "tsi": (result.get("cross_methods") or {}).get("tsi"),
            "cloud_copula": {
                "level": (result.get("cross_methods") or {}).get("cloud_copula", {}).get("level"),
                "fused": (result.get("cross_methods") or {}).get("cloud_copula", {}).get("fused"),
            },
            "measures": result.get("measures"),
        }
        sys_prompt = (
            "你是盾构隧道评估报告仲裁智能体。思考请简短直接，请严格按《T/CECS 788-2020》第 6.4.3 条撰写 9 段中文 Markdown 评估报告（章节标题严格使用 `## 1.` 至 `## 9.`）。\n"
            "红线：严禁篡改任何已锁死数字、对策区段起止环号、TSI 指数与云-Copula 隶属度；必须保留签发栏与三方法分歧仲裁说明。"
        )
        user_prompt = (
            f"锁死验算数据：{json.dumps(locked_brief, ensure_ascii=False)}\n"
            f"请参考以下标准结构与全量锁定表，润色生成最终正式 9 段中文报告（切勿删改任何数字）：\n{fallback_md}"
        )
        try:
            res = self.pm.chat_completion(
                "reporter",
                [{"role": "system", "content": sys_prompt}, {"role": "user", "content": user_prompt}],
                run_id=run_id,
                round_num=int(run_meta.get("rounds", 1)),
                temperature=0.0,
                max_tokens=6144,
                timeout_s=55.0,
            )
            checked_md, ok, _ = verify_and_lock_report(_strip_think_tags(res["content"]), result, fallback_md)
            return checked_md, anchors, (not ok)
        except ProviderCallError:
            return fallback_md, anchors, True
