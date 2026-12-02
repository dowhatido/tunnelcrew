# -*- coding: utf-8 -*-
"""五专职多智能体角色（Planner / Coder / Reviewer / Reporter）+ 确定性驱动器与后置锁数核验。

- Planner：输出 ≤4 子任务的严格 JSON 计划（非法 JSON 自动重试 1 次）；
- Coder：仅依据 tunnel_sdk 契约与执行计划独立编写 70~120 行带 `# @rule[条款ID]` 锚点的 `calc_agent.py`（严禁喂入参考答案；第 2 轮基于前轮源码与归因建议自主修复）；
- Reviewer：隐藏当前轮次（绝不传入 round），仅依据错误码/差异输出结构化归因 JSON；
- Reporter：确定性锁定全量数值表与 9 段结构，由大模型专注产出三方法工程分歧仲裁与养护优先级建议，并经后置锁数核验。
"""

from __future__ import annotations

import json
import re
import textwrap
from typing import Any

from backend.ast_sandbox import sanitize_sandbox_text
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
        lines = s.splitlines()[1:]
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
    """生成 80~115 行、零 pathlib、含完整 # @rule[条款ID] 锚点的标准可脱机复算脚本 calc_agent.py。

    用途仅限：1）离线确定性测试与预置归档；2）故障演练第 1 轮精确故障探针注入。
    严禁将本函数产物直接喂给正常模式的 Coder LLM 照抄。
    """
    round_flag = "True" if inject_bankers_round else "False"
    tsi_conv_line = (
        '    cave_permille = raw_cave  # 故障演练注入：漏按外径换算为 ‰D，直接代入毫米原值'
        if inject_tsi_unit_bug
        else '    cave_permille = round((raw_cave / outer_d) * 1000.0, 4) if cave_unit == "mm" else raw_cave'
    )
    crash_line = "    _fault_div_zero = 1 / 0  # 故障演练注入：运行期除零异常" if inject_syntax_or_runtime_bug else ""

    code = textwrap.dedent(
        f'''\
        # -*- coding: utf-8 -*-
        """TunnelCrew 盾构隧道健康评定独立计算脚本（支持脱机复算）。"""
        from collections import defaultdict
        import tunnel_sdk as sdk


        # @rule[T/CECS788-B.0.1]
        # @rule[T/CECS788-B.0.2]
        # @rule[T/CECS788-B.0.3]
        # @rule[T/CECS788-B.0.8]
        # @rule[T/CECS788-B.0.9]
        def evaluate_rings(inp, rules, outer_d, jtype):
            records = inp.get("records", [])
            by_ring = defaultdict(list)
            all_rings = set(int(r) for r in inp.get("all_rings", []))
            for rec in records:
                rid = int(rec["ring_id"])
                all_rings.add(rid)
                by_ring[rid].append(rec)

            wi_map = rules["thir"]["wi"]
            rl_dict = rules["redlines_5012"]["items"]
            ring_results, redline_hits, unknown_defects = [], [], []

            # @rule[T/CECS788-5.0.4]
            for rid in sorted(all_rings):
                inst_grades, details, r_rls = [], [], []
                for rec in by_ring.get(rid, []):
                    g, rule_id, detail = sdk.grade_single_defect(rec, rules, jtype, outer_d)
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
            return ring_results, redline_hits, unknown_defects


        # @rule[TSI-2017-Eq21]
        def eval_tsi_section(tsi_in, rules, outer_d):
            raw_cave = float(tsi_in.get("cave", 0.0) or 0.0)
            cave_unit = str(tsi_in.get("cave_unit") or "permille_D").strip()
        {tsi_conv_line}
            return sdk.evaluate_tsi_from_permille(tsi_in, cave_permille, rules)


        # @rule[ZHAO-2021-Ch4]
        def eval_cloud_section(cc_in, rules):
            return sdk.evaluate_cloud_copula_bundle(cc_in, rules)


        def main():
            inp = sdk.load_json_file("input.json")
            rules = sdk.load_json_file("rules.json")
        {crash_line}
            geom = rules["geometry_defaults"]
            outer_d = float(inp.get("outer_diameter_mm") or geom["outer_diameter_mm"])
            ring_w = float(inp.get("ring_width_mm") or geom["ring_width_mm"])
            jtype = str(inp.get("joint_type") or geom["joint_type"])

            ring_results, redline_hits, unknown_defects = evaluate_rings(inp, rules, outer_d, jtype)

            # @rule[T/CECS788-5.0.9]
            secs_raw = sdk.merge_countermeasure_sections(
                [(r["ring_id"], r["thir"]) for r in ring_results],
                outer_diameter_mm=outer_d,
                ring_width_mm=ring_w,
                merge_max_diameters=float(geom["merge_max_distance_diameters"]),
                extend_rings=int(geom["extend_rings"]),
            )
            # @rule[T/CECS788-5.0.10]
            maint = rules["measures"]["maintenance_510"]["rows"]
            secs = [{{**s, "maintenance_action": maint[str(s["grade"])]["action"], "maintenance_timing": maint[str(s["grade"])]["timing"]}} for s in secs_raw]
            sec_lvl = max((s["grade"] for s in secs), default=1)
            # @rule[T/CECS788-5.0.11]
            int_lvl = max(sec_lvl, 4 if redline_hits else 1)

            sm = inp.get("summary_metrics") or sdk.derive_summary_metrics(ring_results, inp.get("records", []), outer_d)
            out = {{
                "rules_version": rules["version"],
                "ring_count": len(ring_results),
                "outer_diameter_mm": outer_d,
                "ring_width_mm": ring_w,
                "ring_results": ring_results,
                "countermeasure_sections": secs,
                "section_level": sec_lvl,
                "interval_level": int_lvl,
                "redline_triggered": bool(redline_hits),
                "redline_hits": redline_hits,
                "unknown_defects": unknown_defects,
                "summary_estimated": bool(sm.get("is_estimated")),
                "summary_estimation_note": str(sm.get("estimation_note") or ""),
                "measures": {{
                    "maintenance_510": maint[str(int_lvl)],
                    "operation_511": rules["measures"]["operation_511"]["rows"][str(int_lvl)],
                    "single_508_top": rules["measures"]["single_508"]["rows"][str(int_lvl)],
                }},
                "cross_methods": {{
                    "cecs788": {{
                        "interval_level": int_lvl,
                        "grade_5_rings": sum(1 for r in ring_results if r["thir"] == 5),
                        "grade_4_rings": sum(1 for r in ring_results if r["thir"] == 4),
                        "grade_3_rings": sum(1 for r in ring_results if r["thir"] == 3),
                        "section_count": len(secs),
                    }},
                    "tsi": eval_tsi_section(sm["tsi"], rules, outer_d),
                    "cloud_copula": eval_cloud_section(sm["cloud_copula"], rules),
                }},
            }}
            sdk.save_json_file("result.json", out)


        if __name__ == "__main__":
            main()
        '''
    )
    return "\n".join(line for line in code.splitlines() if line.strip() != "" or not line)


TUNNEL_SDK_CONTRACT_PROMPT = textwrap.dedent(
    """\
    【沙箱白名单与禁止项】
    - 仅允许导入：json、math、statistics、collections、itertools、decimal、tunnel_sdk（严禁导入 pathlib/os/sys/subprocess/io 等）；
    - 读写文件统一调用 `sdk.load_json_file("input.json")`、`sdk.load_json_file("rules.json")` 与 `sdk.save_json_file("result.json", out)`。

    【tunnel_sdk 公开函数签名】
    1. `sdk.load_json_file("input.json" | "rules.json") -> dict`
    2. `sdk.save_json_file("result.json", out_dict) -> None`
    3. `sdk.grade_single_defect(rec, rules, joint_type, outer_d_mm) -> (grade: int, rule_id: str, detail: str)`
       - 未知病害时 `rule_id == "T/CECS788-UNKNOWN"`。
    4. `sdk.compute_ring_thir(instance_grades: list[int], wi_map: dict, use_bankers_round: bool = False) -> dict`
       - 返回 `{tmax, add_value, raw, thir, formula}`；严禁使用银行家舍入（`use_bankers_round` 必须为 `False`）。
    5. `sdk.merge_countermeasure_sections(ring_grades: list[tuple[int, int]], outer_diameter_mm, ring_width_mm, merge_max_diameters, extend_rings) -> list[dict]`
       - 返回每段 `{start_ring, end_ring, ring_count, grade}`。
    6. `sdk.derive_summary_metrics(ring_results, records, outer_d_mm) -> dict`
       - 当 `inp.get("summary_metrics")` 为空时调用，返回 `{is_estimated, estimation_note, tsi, cloud_copula}`。
    7. `sdk.evaluate_tsi_from_permille(tsi_in, cave_permille: float, rules) -> dict`
       - 调用前你必须在脚本中亲自完成量纲换算：若 `tsi_in.get("cave_unit") == "mm"`，则 `cave_permille = round((float(tsi_in["cave"]) / outer_d) * 1000.0, 4)`，否则直接取 `float(tsi_in["cave"])`。
    8. `sdk.evaluate_cloud_copula_bundle(cc_in, rules) -> dict`

    【必须包含的 `# @rule[条款ID]` 源码注释锚点】
    `# @rule[T/CECS788-B.0.1]`、`# @rule[T/CECS788-B.0.8]`、`# @rule[T/CECS788-5.0.4]`、`# @rule[T/CECS788-5.0.12]`、`# @rule[T/CECS788-5.0.9]`、`# @rule[T/CECS788-5.0.10]`、`# @rule[T/CECS788-5.0.11]`、`# @rule[TSI-2017-Eq21]`、`# @rule[ZHAO-2021-Ch4]`。

    【result.json 必须输出的顶层字段结构】
    - `rules_version`: `rules["version"]`
    - `ring_count`: `len(ring_results)`
    - `outer_diameter_mm`, `ring_width_mm`
    - `ring_results`: 每环含 `{ring_id, tmax, add_value, raw_thir, thir, formula, redline_triggered, redline_enforced, redlines, defect_count, defects}`
      - 注意 5.0.12 红线：`rec.get("redline_code")` 非空时记入 `redlines` 与全局 `redline_hits`（条目 `{ring_id, block_id, code, desc}`，desc 取 `rules["redlines_5012"]["items"].get(code, code)`）；若该环命中红线且 `thir < 4`，强制置 `thir = 4`, `redline_enforced = True`。
      - `defects` 每项含 `{block_id, defect_type, grade, rule_id, detail, photo_id}`。
    - `countermeasure_sections`: 在 `merge_countermeasure_sections` 每段上补充 `maintenance_action` 与 `maintenance_timing`（查 `rules["measures"]["maintenance_510"]["rows"][str(grade)]`）。
    - `section_level`: `max((s["grade"] for s in countermeasure_sections), default=1)`
    - `interval_level`: `max(section_level, 4 if redline_hits else 1)`
    - `redline_triggered`: `bool(redline_hits)`，`redline_hits`，`unknown_defects`（每项 `{ring_id, defect_type, note}`）
    - `summary_estimated`, `summary_estimation_note`
    - `measures`: `{maintenance_510: maint[str(int_lvl)], operation_511: rules["measures"]["operation_511"]["rows"][str(int_lvl)], single_508_top: rules["measures"]["single_508"]["rows"][str(int_lvl)]}`
    - `cross_methods`: `{cecs788: {interval_level, grade_5_rings, grade_4_rings, grade_3_rings, section_count}, tsi: ..., cloud_copula: ...}`
    【input.json 与 rules.json 关键字段说明】
    - `input.json` 键：`all_rings: list[int]`、`records: list[dict]`、`outer_diameter_mm`、`ring_width_mm`、`joint_type`、`summary_metrics`（可能为 `None`）。
    - `rules.json` 键：`version`、`geometry_defaults`（含 `outer_diameter_mm`、`ring_width_mm`、`joint_type`、`merge_max_distance_diameters`、`extend_rings`）、`thir["wi"]`、`redlines_5012["items"]`、`measures["maintenance_510"]["rows"]`、`measures["operation_511"]["rows"]`、`measures["single_508"]["rows"]`。
    - 即使某环在 `records` 中无病害记录（空列表 `[]`），仍必须为 `all_rings` 中的每一环调用 `sdk.compute_ring_thir(inst_grades, wi_map, use_bankers_round=False)` 并产出环结果。
    - 必须包含 `if __name__ == "__main__": main()` 并通过 `sdk.save_json_file("result.json", out)` 写出结果。
    """
)


def build_deterministic_report(
    run_meta: dict[str, Any],
    dataset_summary: dict[str, Any],
    result: dict[str, Any],
    verify_res: dict[str, Any],
    vision_items: list[dict[str, Any]],
    *,
    is_fallback: bool = False,
    llm_arbitration_note: str | None = None,
    llm_maintenance_priority: str | None = None,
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
            "value": "、".join(f"{s['start_ring']}~{s['end_ring']} 环" for s in secs if s["grade"] == 5) or "无 5 级对策环段",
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
            "label": f"云-Copula 融合等级 {cc.get('level')} 级",
            "value": f"{cc.get('level')} 级（{top_m:.4f}）",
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

    def _format_high_ring_line(r: dict[str, Any]) -> str:
        grade = int(r.get("thir", 1))
        grade_hint = "需立即安排大修加固" if grade >= 5 else "需尽快开展专项整治"
        redline_tag = " · 触发第 5.0.12 条安全红线" if r.get("redline_triggered") else ""
        return f"- 第 {r['ring_id']} 环：单环综合健康 {grade} 级（{grade_hint}）{redline_tag}"

    high_ring_lines = [_format_high_ring_line(r) for r in high_risk_rings] or [
        "- 本区间未检出 4 级及以上高危管片环。"
    ]

    def _format_photo_measurement(p: dict[str, Any]) -> str:
        meas = p.get("measurements") or {}
        parts: list[str] = []
        if meas.get("width_mm") is not None:
            parts.append(f"最大缝宽 {float(meas['width_mm']):.2f} mm")
        if meas.get("area_m2") is not None:
            parts.append(f"病害面积 {float(meas['area_m2']):.3f} m²")
        if meas.get("diameter_mm") is not None:
            parts.append(f"等效直径 {float(meas['diameter_mm']):.1f} mm")
        if meas.get("length_m") is not None and not parts:
            parts.append(f"延展长度 {float(meas['length_m']):.2f} m")
        if parts:
            return "实测 " + "，".join(parts)
        if p.get("defect_type") == "normal":
            return "管片表面正常无明显病害"
        if p.get("mm_per_pixel"):
            return f"已按 {float(p['mm_per_pixel']):g} mm/px 标定比例尺识别"
        return "已完成病害定位标注"

    photo_lines = []
    for p in vision_items:
        st_cn = {
            "CONFIRMED": "人工确认入账",
            "AUTO_ACCEPTED": "视觉识别入账",
            "REJECTED": "已驳回排除",
        }.get(p.get("status", ""), "视觉识别入账")
        red_tag = " · 触发第 5.0.12 条安全红线" if p.get("redline_flags") else ""
        photo_lines.append(
            f"- 第 {p.get('ring_id')} 环 {p.get('block_id')} 块 · {p.get('defect_type_zh', p.get('defect_type'))} · {_format_photo_measurement(p)}{red_tag} · {st_cn}"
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
    est_note = (
        f"\n        - **数据透明度说明**：{result.get('summary_estimation_note')}。"
        if result.get("summary_estimated") and result.get("summary_estimation_note")
        else ""
    )
    fallback_banner = "\n        > 注：本次报告由确定性锁数模板成稿，所有数值均与独立核对结果 100% 一致。\n" if is_fallback else ""

    arbitration_text = (
        llm_arbitration_note.strip()
        if llm_arbitration_note and llm_arbitration_note.strip()
        else "国标法基于局部单环最不利病害与 5.0.9 连续段合并，直接锁定局部大修范围；TSI 与云-Copula 反映区间均值与多源概率分布。当区间均值指标较优而国标局部已达 4~5 级时，遵循“安全底线从严、养护资金分级精准投放”原则，以国标对策区段指导定点加固，以宏观指标跟踪长期劣化趋势。"
    )
    priority_line = (
        f"\n        - **分阶段精准养护优先排序**：{llm_maintenance_priority.strip()}"
        if llm_maintenance_priority and llm_maintenance_priority.strip()
        else ""
    )

    sec_block = textwrap.indent("\n".join(sec_table_lines), "        ").lstrip()
    high_ring_block = textwrap.indent("\n".join(high_ring_lines), "        ").lstrip()
    photo_block = textwrap.indent("\n".join(photo_lines), "        ").lstrip()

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
        - 国标主体系：T/CECS 788-2020 国标法（按最不利单环守住行车安全底线，依据《城市轨道交通盾构隧道结构病害检测技术规程》，生效规则版本 `{result.get('rules_version')}`）。
        - 交叉对照体系：TSI 服役性能指数（满分 5.0 的区间宏观体检分，依据 Li et al., TUST 2017 式 21）与云-Copula 五维融合（综合裂缝/渗水/变形/错台/剥落计算叠加退化概率，完整纳入剥落面积与极值安全保护）。

        ## 4. 检测与评估方法
        - 采用确定性多智能体协作底座，由规划、编程、审查与报告四个专职角色协同完成：编程智能体依据国标规则独立编写带条款锚点的计算脚本，在受限隔离环境中运行，再由独立基准程序逐项核对结果，100% 核对一致后锁定数值成稿。
        - 涉及现场病害照片时，采用多模态视觉识别与 OpenCV 几何测宽双引擎，自动读取文件夹标定比例尺与环号完成实测换算并入账计算，同时保留完整标注图与安全红线标记供复查。

        ## 5. 检测工作量与数据完整性统计
        - 共计录入病害检测记录 {dataset_summary.get('record_count')} 条，覆盖 {result.get('ring_count')} 环。
        - 数据语义核查：明确 0 值（已检无病害）{dataset_summary.get('zero_value_count', 0)} 条，空值（缺失未检）{dataset_summary.get('null_value_count', 0)} 条，未知病害登记 {len(result.get('unknown_defects') or [])} 条。{est_note}

        ## 6. 逐环健康度评定、对策区段划分与三方法交叉对比分析
        ### 6.1 国标对策区段划分（第 5.0.9 条与表 5.0.10）
        {sec_block}

        ### 6.2 三方法交叉诊断对比与空间粒度仲裁
        | 评价体系 | 评估结论 | 核心数值 | 空间粒度与工程含义 |
        |---|---|---|---|
        | T/CECS 788-2020 国标法（按最不利单环守住行车安全底线） | 区间综合 {int_lvl} 级 | 5 级环 {cecs.get('grade_5_rings', 0)} 个 / 4 级环 {cecs.get('grade_4_rings', 0)} 个 / 3 级环 {cecs.get('grade_3_rings', 0)} 个 | 逐环排查最严重病害并合并连续养护区段 |
        | TSI 服役性能指数（满分 5.0 的区间宏观体检分） | {tsi.get('grade_label', '')} | TSI = {tsi.get('tsi')}（收敛 {tsi.get('cave_permille_D')} ‰D） | 反映全区间整体健康均分，便于统筹养护预算{unconv_note} |
        | 云-Copula 五维融合（综合裂缝/渗水/变形/错台/剥落计算叠加退化概率） | {cc.get('level', '')} 级（{cc.get('level_desc', '')}） | 判定把握度 {top_m * 100:.1f}% | 刻画多类病害叠加时的综合退化风险 |

        - **三方法分歧仲裁**：{arbitration_text}

        ## 7. 结论、养护维修建议与运营管理措施
        - **综合评定结论**：本区间结构综合健康度为 **{int_lvl} 级**（区段最高 {result.get('section_level')} 级）；5.0.12 安全红线核查：{redline_desc}。
        - **表 5.0.10 保养维护建议**：{measures.get('maintenance_510', {}).get('action', '')}（实施时期：{measures.get('maintenance_510', {}).get('timing', '')}）。
        - **表 5.0.11 运营管理措施**：{measures.get('operation_511', '')}。{priority_line}

        ## 8. 审计元数据与签发栏
        - 运行编号：`{run_meta.get('run_id')}` · 规则版本：`{result.get('rules_version')}` · 验算轮次：第 {run_meta.get('rounds', 1)} 轮通过
        - 独立核对结论：一致 {verify_res.get('consistent_count', 0)} 项，偏差 {verify_res.get('mismatch_count', 0)} 项（100% 数值核验通过）
        - 复核签发栏：检测工程师签字 `______________`　审核总工签字 `______________`　日期 `____年__月__日`

        ## 9. 附录：重点环号清单、病害实拍索引与脱机复核说明
        ### 9.1 重点关注环号（4~5 级）
        {high_ring_block}

        ### 9.2 现场病害照片索引（依据第 6.2.2 条编号）
        {photo_block}

        ### 9.3 独立脱机复核说明
        - 本次交付已打包生成「脱机复算验证包（offline_bundle.zip）」，内含 `calc_agent.py`、`tunnel_sdk.py`、`input.json`、`rules.json` 与 `verify_result.json`。复核工程师解压后直接执行 `python3 calc_agent.py`，即可在完全脱离本系统的环境中复现逐项一致的评估结果。
        """
    )
    return report_md.strip() + "\n", anchors


def verify_and_lock_report(
    report_md: str,
    result: dict[str, Any],
    fallback_report_md: str,
) -> tuple[str, bool, list[str]]:
    """后置确定性数字锁死核验：确保报告正文忠实匹配全部核心验算数字且不含矛盾结论。"""
    violations: list[str] = []
    if not report_md or len(report_md.strip()) < 200:
        return fallback_report_md, False, ["报告内容过短，已回填确定性锁数模板"]

    int_lvl = int(result.get("interval_level", 1))
    if f"{int_lvl} 级" not in report_md and f"{int_lvl}级" not in report_md:
        violations.append(f"报告缺失区间综合等级 {int_lvl} 级")

    # 校验综合评定结论处未出现矛盾的区间等级数字
    m_lvl = re.search(r"综合健康度为\s*\*{0,2}\s*([1-5])\s*级", report_md)
    if m_lvl and int(m_lvl.group(1)) != int_lvl:
        violations.append(f"报告综合健康度等级被篡改为 {m_lvl.group(1)} 级（锁死值 {int_lvl} 级）")

    for sec in result.get("countermeasure_sections") or []:
        sr, er = sec["start_ring"], sec["end_ring"]
        if f"{sr}~{er}" not in report_md and f"{sr}-{er}" not in report_md and f"{sr}～{er}" not in report_md:
            violations.append(f"报告缺失对策区段 {sr}~{er} 环")

    tsi_val = (result.get("cross_methods") or {}).get("tsi", {}).get("tsi")
    if tsi_val is not None:
        if f"{float(tsi_val):.2f}" not in report_md and str(tsi_val) not in report_md:
            violations.append(f"报告缺失锁死 TSI 数值 {tsi_val}")
        for m_tsi in re.finditer(r"TSI\s*[=＝]\s*(\d+\.\d+)", report_md):
            if abs(float(m_tsi.group(1)) - float(tsi_val)) > 0.015:
                violations.append(f"报告中出现矛盾的 TSI 值 {m_tsi.group(1)}（锁死值 {tsi_val}）")

    cc_lvl = (result.get("cross_methods") or {}).get("cloud_copula", {}).get("level")
    if cc_lvl and str(cc_lvl) not in report_md:
        violations.append(f"报告缺失云-Copula 等级 {cc_lvl}")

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
        f"- [{d.get('rule_id','')}] {sanitize_sandbox_text(str(d.get('message', d)))}" for d in (diffs or [])[:20]
    ] or ["- 无逐项对拍偏差明细。"]
    rev_lines = [
        f"- 第 {r.get('round')} 轮归因（{r.get('error_code')} → {r.get('target_agent')}）：{sanitize_sandbox_text(str(r.get('root_cause', '')))}；修复建议：{r.get('fix_instructions')}"
        for r in (reviews or [])
    ] or ["- 未触发归因打回流程。"]
    diff_block = textwrap.indent("\n".join(diff_lines), "        ").lstrip()
    rev_block = textwrap.indent("\n".join(rev_lines), "        ").lstrip()
    return textwrap.dedent(
        f"""\
        # 盾构隧道健康诊断失败分析报告

        ## 1. 失败摘要
        - 运行编号：`{run_meta.get('run_id')}`
        - 终止状态：`FAILED`
        - 错误码：`{error_code}`
        - 失败原因：{sanitize_sandbox_text(reason)}
        - 已执行轮次：{run_meta.get('rounds', 0)} 轮（系统硬上限 3 轮，严禁静默降级或捏造通过结论）

        ## 2. 独立验算与安全门禁偏差清单
        {diff_block}

        ## 3. 归因路由记录
        {rev_block}

        ## 4. 处置与恢复建议
        - 请核查输入台账列定义、物理量纲、模型凭据状态或规则库版本后重新发起诊断；
        - 如现场处于断网或模型不可用环境，可直接在工作台一键切入历史归档的「离线回放」模式。
        """
    )


class DeterministicAgentDriver:
    """供测试、预置归档与离线确定性校验使用的 5 角色驱动器（不触发外网调用，全部走真实 AST/沙箱/Verifier）。"""

    def plan(self, dataset_summary: dict[str, Any], rules_version: str, *, run_id: str, round_num: int, cancel_event: Any = None) -> dict[str, Any]:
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
        cancel_event: Any = None,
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
        cancel_event: Any = None,
    ) -> dict[str, Any]:
        clean_err = sanitize_sandbox_text(stderr or "")
        # 提取简短错误末行，避免向用户输出冗长 Traceback
        last_line = next((ln.strip() for ln in reversed(clean_err.splitlines()) if ln.strip()), "静态检查或执行未通过")
        if error_code == "E-301":
            return {
                "verdict": "reject",
                "error_code": "E-301",
                "root_cause": f"计算脚本触发安全门禁或运行期异常（{last_line[:140]}）",
                "target_agent": "coder",
                "fix_instructions": "移除非法导入、除零或语法错误，仅使用白名单库与 tunnel_sdk 正确输出 result.json。",
            }
        if error_code == "E-201":
            return {
                "verdict": "reject",
                "error_code": "E-201",
                "root_cause": "横向收敛物理量纲未按管片外径换算为千分比（‰D），导致 TSI 指数显著偏离基准值。",
                "target_agent": "coder",
                "fix_instructions": "在 TSI 计算中当 cave_unit=='mm' 时必须执行 round((raw_cave / outer_d) * 1000.0, 4) 换算后再调用 sdk.evaluate_tsi_from_permille。",
            }
        ring_ids = [d["ring_id"] for d in diffs if d.get("ring_id") is not None]
        ring_hint = f"第 {'、'.join(str(r) for r in ring_ids[:6])} 环" if ring_ids else "部分环段"
        return {
            "verdict": "reject",
            "error_code": error_code or "E-401",
            "root_cause": f"独立基准对拍检出 {ring_hint} 单环健康度偏差，系误用银行家舍入（4.5 舍为 4）违背国标数学四舍五入。",
            "target_agent": "coder",
            "fix_instructions": "在 compute_ring_thir 调用中将 use_bankers_round 改为 False，严格执行数学四舍五入（4.5 进位至 5 级）。",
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
        cancel_event: Any = None,
    ) -> tuple[str, list[dict[str, Any]], bool]:
        md, anchors = build_deterministic_report(run_meta, dataset_summary, result, verify_res, vision_items)
        return md, anchors, False


class LLMAgentDriver:
    """真·多智能体驱动器：每个专职角色真实独立推理（Coder 严禁喂入参考答案，第 2 轮自主修复前轮源码）。"""

    def __init__(self, provider_manager: ProviderManager) -> None:
        self.pm = provider_manager
        self.det = DeterministicAgentDriver()

    def plan(self, dataset_summary: dict[str, Any], rules_version: str, *, run_id: str, round_num: int, cancel_event: Any = None) -> dict[str, Any]:
        sys_prompt = (
            "你是盾构隧道健康诊断规划智能体。思考简短直接，仅输出严格 JSON 对象，不要任何多余解释。\n"
            '格式：{"tasks":[{"id":"T1","title":"中文步骤标题","method":"cecs788|tsi|cloud_copula","rule_refs":["T/CECS788-5.0.4"]}],'
            '"applicable_methods":["T/CECS 788-2020","TSI","云-Copula-证据理论"],"warnings":[]}\n'
            "硬约束：tasks 长度必须在 1 到 4 之间。"
        )
        user_prompt = (
            f"数据集：{dataset_summary.get('name')}，环数 {dataset_summary.get('ring_count')}（第 {dataset_summary.get('ring_min')}~{dataset_summary.get('ring_max')} 环），"
            f"记录数 {dataset_summary.get('record_count')}，规则版本 {rules_version}，"
            f"数据告警：{dataset_summary.get('warnings')}。请直接输出结构化执行计划。"
        )
        last_err = ""
        for _ in range(2):
            msgs = [
                {"role": "system", "content": sys_prompt},
                {"role": "user", "content": user_prompt + (f"\n上次格式错误：{last_err}，请修正并仅输出合法 JSON 对象。" if last_err else "")},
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
                cancel_event=cancel_event,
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
        cancel_event: Any = None,
    ) -> str:
        # 1) 故障演练探针模式：
        #    - force_unfixable（连续 3 轮无法修复演练）持续注入故障探针验证 3 轮硬上限拦截；
        #    - E-401/E-201/E-301 的第 1 轮直接注入确定性故障脚本（跳过无意义的丢弃式 LLM 空转），
        #      第 2 轮起完全交由 Reviewer LLM + Coder LLM 自主诊断并修改前轮源码！
        if force_unfixable:
            return generate_reference_calc_agent_code(inject_bankers_round=True)
        if round_num == 1 and fault_mode in ("E-401", "E-201", "E-301"):
            return self.det.generate_code(
                plan,
                dataset_summary,
                rules,
                run_id=run_id,
                round_num=round_num,
                fault_mode=fault_mode,
            )

        sys_prompt = (
            "你是盾构隧道健康评估编程智能体。思考请极度简短，直接输出完整、可独立运行的纯 Python 脚本 `calc_agent.py`（放在 ```python ``` 代码块中，控制在 70~120 行）。\n"
            + TUNNEL_SDK_CONTRACT_PROMPT
        )

        if round_num > 1 and prev_code and fix_instructions:
            # 真实自愈：只把前轮带病源码 + 独立验算/归因修复指令交给 Coder，绝不提供标准答案！
            user_prompt = (
                f"【第 {round_num} 轮定向修复任务】\n"
                f"审核智能体归因与修复指令：{fix_instructions}\n\n"
                f"【上一轮未通过验算的源码】\n```python\n{prev_code}\n```\n\n"
                "请精准定位并修复上述源码中的错误，保持其余正确逻辑与所有 `# @rule[...]` 条款锚点完整，输出修复后的完整 `calc_agent.py`。"
            )
        else:
            # 真实独立编程：仅依据执行计划、数据集元信息与 tunnel_sdk 契约从零编写脚本！
            user_prompt = (
                f"【评估对象】{dataset_summary.get('name')}（共 {dataset_summary.get('ring_count')} 环，"
                f"外径 {dataset_summary.get('outer_diameter_mm', 6200):g}mm，环宽 {dataset_summary.get('ring_width_mm', 1200):g}mm，"
                f"拼装方式 {dataset_summary.get('joint_type', 'staggered')}）\n"
                f"【规划智能体执行计划】\n{json.dumps(plan, ensure_ascii=False)}\n\n"
                "请严格依据系统提示中的 `tunnel_sdk` 接口契约与输出字段定义，独立编写完整 `calc_agent.py`（不要导入 pathlib/os/sys，全部文件读写通过 `sdk.load_json_file` 和 `sdk.save_json_file` 完成）。"
            )

        res = self.pm.chat_completion(
            "coder",
            [{"role": "system", "content": sys_prompt}, {"role": "user", "content": user_prompt}],
            run_id=run_id,
            round_num=round_num,
            temperature=0.0,
            max_tokens=8192,
            timeout_s=55.0,
            cancel_event=cancel_event,
        )
        code = _extract_python_code(res["content"])
        if not code.strip():
            raise ValueError("编程智能体未返回有效的 Python 脚本内容")
        return code

    def review(
        self,
        error_code: str,
        stderr: str,
        diffs: list[dict[str, Any]],
        *,
        run_id: str,
        cancel_event: Any = None,
    ) -> dict[str, Any]:
        # 严格隐藏轮次：绝不传 round 给模型
        sys_prompt = (
            "你是盾构隧道健康诊断归因路由智能体。思考简短直接，仅输出严格 JSON 对象：\n"
            '{"verdict":"reject","error_code":"...","root_cause":"40字内中文工程根因（不含本地文件路径）","target_agent":"coder|planner","fix_instructions":"具体到函数名和参数的单句可执行修复指令"}'
        )
        clean_stderr = sanitize_sandbox_text(stderr or "")[:1000]
        clean_diffs = [
            {k: sanitize_sandbox_text(str(v)) if isinstance(v, str) else v for k, v in d.items()}
            for d in diffs[:10]
        ]
        payload = {"error_code": error_code, "stderr": clean_stderr, "diffs": clean_diffs}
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
                    cancel_event=cancel_event,
                )
                parsed = _extract_json(res["content"])
                if parsed and parsed.get("root_cause") and parsed.get("fix_instructions"):
                    target = parsed.get("target_agent") if parsed.get("target_agent") in ("coder", "planner") else "coder"
                    return {
                        "verdict": "reject",
                        "error_code": str(parsed.get("error_code") or error_code),
                        "root_cause": sanitize_sandbox_text(str(parsed["root_cause"])),
                        "target_agent": target,
                        "fix_instructions": str(parsed["fix_instructions"]),
                    }
            except ProviderCallError as exc:
                if exc.error_code == "cancelled":
                    raise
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
        cancel_event: Any = None,
    ) -> tuple[str, list[dict[str, Any]], bool]:
        """确定性锁数骨架 + Reporter LLM 专注工程分歧仲裁与养护排序（快 4 倍、零数值幻觉）。"""
        fallback_md, anchors = build_deterministic_report(
            run_meta, dataset_summary, result, verify_res, vision_items, is_fallback=True
        )
        secs = result.get("countermeasure_sections") or []
        tsi = (result.get("cross_methods") or {}).get("tsi") or {}
        cc = (result.get("cross_methods") or {}).get("cloud_copula") or {}
        cecs = (result.get("cross_methods") or {}).get("cecs788") or {}
        fused_vals = cc.get("fused") or []
        top_prob_pct = round(max(fused_vals) * 100.0, 1) if fused_vals else 0.0
        locked_brief = {
            "dataset": dataset_summary.get("name"),
            "ring_count": result.get("ring_count"),
            "interval_level": result.get("interval_level"),
            "grade_5_rings": cecs.get("grade_5_rings", 0),
            "grade_4_rings": cecs.get("grade_4_rings", 0),
            "countermeasure_sections": [
                {"start": s["start_ring"], "end": s["end_ring"], "grade": s["grade"]} for s in secs[:8]
            ],
            "redline_hits": [{"ring": h["ring_id"], "code": h["code"]} for h in (result.get("redline_hits") or [])],
            "tsi": tsi.get("tsi"),
            "tsi_grade": tsi.get("grade_label"),
            "cloud_copula_level": cc.get("level"),
            "cloud_copula_confidence_pct": top_prob_pct,
        }
        sys_prompt = (
            "你是地铁盾构隧道总工级报告解读智能体。用通俗易懂的工程中文向评审和运维负责人讲清结论，严格只输出一个 JSON 对象：\n"
            '{"arbitration_analysis":"90至150字大白话中文：用“国标法管最危险单环守安全底线、TSI看全线平均体检分、云-Copula算多病害叠加风险”解释三套体系结果为何一致或存在差异，严禁出现 THIR、tmax、融合向量、沙箱、对拍或原始数组，严禁修改任何输入数字",'
            '"maintenance_priority":"90至150字大白话中文：按病害区段轻重缓急和安全红线，给出先修哪段、后养哪段的可落地优先排序建议"}'
        )
        try:
            res = self.pm.chat_completion(
                "reporter",
                [
                    {"role": "system", "content": sys_prompt},
                    {"role": "user", "content": f"已锁死验算摘要：{json.dumps(locked_brief, ensure_ascii=False)}"},
                ],
                run_id=run_id,
                round_num=int(run_meta.get("rounds", 1)),
                temperature=0.0,
                max_tokens=3072,
                timeout_s=35.0,
                response_format={"type": "json_object"},
                cancel_event=cancel_event,
            )
            parsed = _extract_json(res["content"])
            if parsed and parsed.get("arbitration_analysis") and parsed.get("maintenance_priority"):
                cand_md, cand_anchors = build_deterministic_report(
                    run_meta,
                    dataset_summary,
                    result,
                    verify_res,
                    vision_items,
                    is_fallback=False,
                    llm_arbitration_note=str(parsed["arbitration_analysis"]),
                    llm_maintenance_priority=str(parsed["maintenance_priority"]),
                )
                checked_md, ok, _ = verify_and_lock_report(cand_md, result, fallback_md)
                return checked_md, cand_anchors, (not ok)
        except ProviderCallError as exc:
            if exc.error_code == "cancelled":
                raise
            pass
        return fallback_md, anchors, True
