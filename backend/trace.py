# -*- coding: utf-8 -*-
"""四级溯源解析器：扫描 calc_agent.py 的 # @rule[条款ID] 锚点，产出算式/国标条款/代码行/Diff/日志/照片全链路映射。"""

from __future__ import annotations

import re
from typing import Any

ANCHOR_PATTERN = re.compile(r"#\s*@rule\[([^\]]+)\]")


def extract_rule_anchors(code_text: str) -> list[dict[str, Any]]:
    """解析脚本中全部 # @rule[条款ID] 锚点及对应代码块起止行号。"""
    lines = code_text.splitlines()
    raw_hits: list[tuple[int, str]] = []
    for idx, line in enumerate(lines, start=1):
        for m in ANCHOR_PATTERN.finditer(line):
            raw_hits.append((idx, m.group(1).strip()))

    anchors: list[dict[str, Any]] = []
    for i, (start_line, rule_id) in enumerate(raw_hits):
        next_start = raw_hits[i + 1][0] - 1 if i + 1 < len(raw_hits) else len(lines)
        end_line = min(next_start, start_line + 26, len(lines))
        # 去除尾部空行
        while end_line > start_line and not lines[end_line - 1].strip():
            end_line -= 1
        snippet = "\n".join(lines[start_line - 1 : end_line])
        anchors.append(
            {
                "rule_id": rule_id,
                "start_line": start_line,
                "end_line": end_line,
                "snippet": snippet,
            }
        )
    return anchors


def _find_anchor(anchors: list[dict[str, Any]], preferred_ids: list[str], fallback_code: str) -> dict[str, Any]:
    for pid in preferred_ids:
        for a in anchors:
            if a["rule_id"] == pid:
                return a
    if anchors:
        return anchors[0]
    lines = fallback_code.splitlines()
    return {
        "rule_id": preferred_ids[0] if preferred_ids else "T/CECS788-5.0.4",
        "start_line": 1,
        "end_line": min(len(lines), 20),
        "snippet": "\n".join(lines[:20]),
    }


def _clause_info(rules: dict[str, Any], rule_id: str) -> dict[str, str]:
    clauses = rules.get("clauses") or {}
    c = clauses.get(rule_id)
    if isinstance(c, dict):
        return {
            "rule_id": rule_id,
            "rule_title": str(c.get("title", rule_id)),
            "rule_source": str(c.get("source", "")),
            "rule_page": str(c.get("page", "")),
            "rule_excerpt": str(c.get("excerpt", "")),
        }
    return {
        "rule_id": rule_id,
        "rule_title": rule_id,
        "rule_source": str(rules.get("source", "T/CECS 788-2020")),
        "rule_page": "详见规范",
        "rule_excerpt": "按版本化国标规则库执行确定性评定。",
    }


def build_trace_index(
    run_id: str,
    rules: dict[str, Any],
    result: dict[str, Any] | None,
    revisions: list[dict[str, Any]],
    llm_calls: list[dict[str, Any]],
    events: list[dict[str, Any]],
    vision_items: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """构建完整四级溯源索引，支持 3D 环、对策区段与报告关键指标点击穿透。"""
    latest_rev = revisions[-1] if revisions else None
    code_text = latest_rev["code_text"] if latest_rev else ""
    anchors = extract_rule_anchors(code_text)
    round_diff = ""
    for rev in reversed(revisions):
        if rev.get("diff_from_prev"):
            round_diff = rev["diff_from_prev"]
            break

    llm_call_ids = [str(c["call_id"]) for c in llm_calls]
    event_seqs = [int(e["seq"]) for e in events]
    photos_by_ring: dict[int, list[dict[str, Any]]] = {}
    for p in vision_items or []:
        if p.get("status") != "REJECTED":
            rid = int(p.get("ring_id", 0))
            photos_by_ring.setdefault(rid, []).append(p)

    traces: dict[str, dict[str, Any]] = {}
    if not isinstance(result, dict):
        return {
            "run_id": run_id,
            "rules_version": str(rules.get("version", "")),
            "traces": traces,
            "code_lines": code_text.splitlines(),
            "anchors": anchors,
        }

    # 1. 每环四级溯源：ring:{ring_id}
    anchor_thir = _find_anchor(anchors, ["T/CECS788-5.0.4", "T/CECS788-B.0.8"], code_text)
    anchor_redline = _find_anchor(anchors, ["T/CECS788-5.0.12", "T/CECS788-5.0.4"], code_text)
    for ring in result.get("ring_results") or []:
        rid = int(ring["ring_id"])
        is_rl = bool(ring.get("redline_triggered"))
        rule_id = "T/CECS788-5.0.12" if is_rl else "T/CECS788-5.0.4"
        anchor = anchor_redline if is_rl else anchor_thir
        cinfo = _clause_info(rules, rule_id)
        defect_lines = [f"{d.get('block_id','B1')}块 {d.get('detail','')}" for d in ring.get("defects") or []]
        formula_full = str(ring.get("formula", ""))
        if defect_lines:
            formula_full = f"{formula_full}；病害明细：{'；'.join(defect_lines[:6])}"
        traces[f"ring:{rid}"] = {
            "trace_id": f"ring:{rid}",
            "scope": "ring",
            "ring_id": rid,
            "label": f"第 {rid} 环健康度 {ring['thir']} 级",
            "value": f"{ring['thir']} 级",
            "formula": formula_full,
            **cinfo,
            "code_start_line": anchor["start_line"],
            "code_end_line": anchor["end_line"],
            "code_snippet": anchor["snippet"],
            "round_diff": round_diff,
            "llm_call_ids": llm_call_ids,
            "llm_calls": llm_calls,
            "event_seqs": event_seqs,
            "photos": photos_by_ring.get(rid, []),
            "defects": ring.get("defects") or [],
            "redlines": ring.get("redlines") or [],
        }

    # 2. 对策区段四级溯源：section:{start}-{end}
    anchor_sec = _find_anchor(anchors, ["T/CECS788-5.0.9", "T/CECS788-5.0.10"], code_text)
    cinfo_sec = _clause_info(rules, "T/CECS788-5.0.9")
    grade_5_secs: list[dict[str, Any]] = []
    geom = rules.get("geometry_defaults") or {}
    outer_d = float(result.get("outer_diameter_mm") or geom.get("outer_diameter_mm", 6200.0))
    ring_w = float(result.get("ring_width_mm") or geom.get("ring_width_mm", 1200.0))
    merge_rings = int(outer_d // max(ring_w, 1.0))
    for sec in result.get("countermeasure_sections") or []:
        sr, er, gr = int(sec["start_ring"]), int(sec["end_ring"]), int(sec["grade"])
        if gr == 5:
            grade_5_secs.append(sec)
        sec_photos: list[dict[str, Any]] = []
        for rr in range(sr, er + 1):
            sec_photos.extend(photos_by_ring.get(rr, []))
        tid = f"section:{sr}-{er}"
        traces[tid] = {
            "trace_id": tid,
            "scope": "section",
            "start_ring": sr,
            "end_ring": er,
            "label": f"{sr}~{er} 环对策区段（{gr} 级）",
            "value": f"{gr} 级 · {sec['ring_count']} 环",
            "formula": f"按 1 倍洞径（{outer_d:g}mm/{ring_w:g}mm={merge_rings} 环）同级合并并向两端延伸 2 环 → {sr}~{er} 环（{sec.get('maintenance_action', '')}）",
            **cinfo_sec,
            "code_start_line": anchor_sec["start_line"],
            "code_end_line": anchor_sec["end_line"],
            "code_snippet": anchor_sec["snippet"],
            "round_diff": round_diff,
            "llm_call_ids": llm_call_ids,
            "llm_calls": llm_calls,
            "event_seqs": event_seqs,
            "photos": sec_photos[:6],
        }

    # 3. 顶层五大 KPI 锚点
    int_lvl = int(result.get("interval_level", 1))
    rl_hit = bool(result.get("redline_triggered"))
    cinfo_int = _clause_info(rules, "T/CECS788-5.0.12" if rl_hit else "T/CECS788-5.0.11")
    traces["metric:interval_level"] = {
        "trace_id": "metric:interval_level",
        "scope": "metric",
        "label": f"区间综合健康度 {int_lvl} 级",
        "value": f"{int_lvl} 级",
        "formula": f"区间健康度 = max(各对策区段等级={result.get('section_level')}, 5.0.12红线约束={'4' if rl_hit else '无'}) = {int_lvl} 级",
        **cinfo_int,
        "code_start_line": anchor_sec["start_line"],
        "code_end_line": anchor_sec["end_line"],
        "code_snippet": anchor_sec["snippet"],
        "round_diff": round_diff,
        "llm_call_ids": llm_call_ids,
        "llm_calls": llm_calls,
        "event_seqs": event_seqs,
        "photos": [],
    }

    if grade_5_secs:
        g5_desc = "、".join(f"{s['start_ring']}~{s['end_ring']} 环" for s in grade_5_secs)
    else:
        g5_desc = "无 5 级对策环段"
    traces["metric:grade_5_section"] = {
        "trace_id": "metric:grade_5_section",
        "scope": "metric",
        "label": f"5 级对策环段（{g5_desc}）",
        "value": g5_desc,
        "formula": f"依据第 5.0.9 条高危优先合并与两端各延伸 2 环，确定 5 级大修段：{g5_desc}",
        **cinfo_sec,
        "code_start_line": anchor_sec["start_line"],
        "code_end_line": anchor_sec["end_line"],
        "code_snippet": anchor_sec["snippet"],
        "round_diff": round_diff,
        "llm_call_ids": llm_call_ids,
        "llm_calls": llm_calls,
        "event_seqs": event_seqs,
        "photos": [],
    }

    tsi = (result.get("cross_methods") or {}).get("tsi") or {}
    anchor_tsi = _find_anchor(anchors, ["TSI-2017-Eq21"], code_text)
    cinfo_tsi = _clause_info(rules, "TSI-2017-Eq21")
    tsi_in = tsi.get("inputs") or {}
    unconv_note = (
        f"（未换算毫米直接代入对照警示值：{tsi['unconverted_warning_tsi']}）"
        if tsi.get("unconverted_warning_tsi") is not None
        else ""
    )
    traces["metric:tsi"] = {
        "trace_id": "metric:tsi",
        "scope": "metric",
        "label": f"TSI 服役性能指数 {tsi.get('tsi')}",
        "value": f"{tsi.get('tsi')}（{tsi.get('grade_label', '')}）",
        "formula": (
            f"TSI = 5.23 - 0.16√{tsi_in.get('save',0)} - 0.01×{tsi_in.get('sdiff_ave',0)} "
            f"- 0.09×{tsi_in.get('cave_permille_D',0)}(‰D) - 0.08×{tsi_in.get('dl',0)} "
            f"- 0.05×{tsi_in.get('dc',0)} - 0.50×{tsi_in.get('ds',0)} = {tsi.get('tsi')}{unconv_note}"
        ),
        **cinfo_tsi,
        "code_start_line": anchor_tsi["start_line"],
        "code_end_line": anchor_tsi["end_line"],
        "code_snippet": anchor_tsi["snippet"],
        "round_diff": round_diff,
        "llm_call_ids": llm_call_ids,
        "llm_calls": llm_calls,
        "event_seqs": event_seqs,
        "photos": [],
    }

    cc = (result.get("cross_methods") or {}).get("cloud_copula") or {}
    anchor_cc = _find_anchor(anchors, ["ZHAO-2021-Ch4"], code_text)
    cinfo_cc = _clause_info(rules, "ZHAO-2021-Ch4")
    fused = cc.get("fused") or []
    top_m = max(fused) if fused else 0.0
    traces["metric:cloud_copula"] = {
        "trace_id": "metric:cloud_copula",
        "scope": "metric",
        "label": f"云-Copula-证据理论 {cc.get('level', '')}级",
        "value": f"{cc.get('level', '')}级（主隶属度 {top_m:.4f}）",
        "formula": f"11 项指标正态云（含 X5 剥落，En=0.0333，最差级尾端截断）→ Gaussian Copula → D-S 融合向量 {fused}",
        **cinfo_cc,
        "code_start_line": anchor_cc["start_line"],
        "code_end_line": anchor_cc["end_line"],
        "code_snippet": anchor_cc["snippet"],
        "round_diff": round_diff,
        "llm_call_ids": llm_call_ids,
        "llm_calls": llm_calls,
        "event_seqs": event_seqs,
        "photos": [],
    }

    return {
        "run_id": run_id,
        "rules_version": str(rules.get("version", "")),
        "traces": traces,
        "code_lines": code_text.splitlines(),
        "anchors": anchors,
    }
