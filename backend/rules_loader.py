# -*- coding: utf-8 -*-
"""版本化国标规则库加载与强校验器（E-001 门禁）。"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

RULES_DIR = Path(__file__).resolve().parent / "rules"


class RuleValidationError(ValueError):
    """规则库不合规异常（固定错误码 E-001）。"""

    def __init__(self, message: str, rule_path: str = "") -> None:
        super().__init__(message)
        self.error_code = "E-001"
        self.rule_path = rule_path


def validate_rules_dict(rules: dict[str, Any]) -> dict[str, Any]:
    """强校验规则字典：单调无重叠无断档、单位非空、条款出处齐全。"""
    if not isinstance(rules, dict):
        raise RuleValidationError("规则文件根节点必须为对象", "root")

    for req_key in ("version", "title", "source", "geometry_defaults", "clauses", "defect_tables", "thir", "measures", "redlines_5012", "tsi", "cloud_copula"):
        if req_key not in rules or not rules[req_key]:
            raise RuleValidationError(f"缺少必填规则字段：{req_key}", req_key)

    # 校验 clauses 出处
    clauses = rules["clauses"]
    if not isinstance(clauses, dict) or len(clauses) < 5:
        raise RuleValidationError("条款目录不完整", "clauses")
    for cid, cval in clauses.items():
        if not isinstance(cval, dict) or not str(cval.get("source", "")).strip():
            raise RuleValidationError(f"条款 {cid} 缺少非空 source 出处", f"clauses.{cid}.source")
        if not str(cval.get("page", "")).strip():
            raise RuleValidationError(f"条款 {cid} 缺少印刷页码 page", f"clauses.{cid}.page")

    # 校验单一病害区间表：单调递增、无重叠、无断档、单位非空、source 非空
    defect_tables = rules["defect_tables"]
    if not isinstance(defect_tables, dict) or not defect_tables:
        raise RuleValidationError("defect_tables 为空", "defect_tables")

    for tname, table in defect_tables.items():
        prefix = f"defect_tables.{tname}"
        if not str(table.get("source", "")).strip():
            raise RuleValidationError(f"规则表 {tname} 缺少 source 条款出处", f"{prefix}.source")
        if not str(table.get("unit", "")).strip():
            raise RuleValidationError(f"规则表 {tname} 缺少 unit 单位声明", f"{prefix}.unit")
        intervals = table.get("intervals")
        if not isinstance(intervals, list) or len(intervals) < 2:
            raise RuleValidationError(f"规则表 {tname} 区间数量不足", f"{prefix}.intervals")

        prev_max: float | None = None
        prev_grade: int = 0
        prev_max_inc: bool = False
        for idx, iv in enumerate(intervals):
            iv_path = f"{prefix}.intervals[{idx}]"
            grade = iv.get("grade")
            lo = iv.get("min")
            hi = iv.get("max")
            lo_inc = bool(iv.get("min_inc", True))
            hi_inc = bool(iv.get("max_inc", False))

            if not isinstance(grade, int) or grade <= prev_grade or grade > 5:
                raise RuleValidationError(
                    f"规则表 {tname} 第 {idx} 项等级不满足严格递增（{prev_grade} -> {grade}）",
                    f"{iv_path}.grade",
                )
            if lo is None or not isinstance(lo, (int, float)):
                raise RuleValidationError(f"规则表 {tname} 第 {idx} 项缺少下界 min", f"{iv_path}.min")
            if hi is not None:
                if not isinstance(hi, (int, float)):
                    raise RuleValidationError(f"规则表 {tname} 第 {idx} 项上界 max 类型非法", f"{iv_path}.max")
                if hi <= lo:
                    raise RuleValidationError(
                        f"规则表 {tname} 第 {idx} 项上下界倒置（min={lo}, max={hi}）",
                        iv_path,
                    )
            else:
                if idx != len(intervals) - 1:
                    raise RuleValidationError(f"规则表 {tname} 非末级区间不允许开放上界", iv_path)

            if prev_max is not None:
                if abs(float(lo) - float(prev_max)) > 1e-9:
                    raise RuleValidationError(
                        f"规则表 {tname} 相邻区间存在断档或重叠（上一上界 {prev_max} vs 当前下界 {lo}）",
                        iv_path,
                    )
                if prev_max_inc and lo_inc:
                    raise RuleValidationError(
                        f"规则表 {tname} 相邻区间端点 {lo} 同时闭区间重叠",
                        iv_path,
                    )
                if (not prev_max_inc) and (not lo_inc):
                    raise RuleValidationError(
                        f"规则表 {tname} 相邻区间端点 {lo} 同时开区间遗漏",
                        iv_path,
                    )
            prev_max = None if hi is None else float(hi)
            prev_max_inc = hi_inc
            prev_grade = grade

    # 校验 THIR / measures / redlines / tsi / cloud_copula 的 source
    for sec in ("thir", "redlines_5012", "tsi", "cloud_copula"):
        if not str(rules[sec].get("source", "")).strip():
            raise RuleValidationError(f"规则节 {sec} 缺少 source 条款出处", f"{sec}.source")
    for mkey, mval in rules["measures"].items():
        if not str(mval.get("source", "")).strip():
            raise RuleValidationError(f"措施表 {mkey} 缺少 source 条款出处", f"measures.{mkey}.source")

    # 校验云-Copula 11 项指标含 X51/X52
    cc_inds = rules["cloud_copula"].get("indicators", {})
    for ind_key, ind_spec in cc_inds.items():
        ex = ind_spec.get("ex", [])
        en = ind_spec.get("en", [])
        if len(ex) != 5 or len(en) != 5 or any(v <= 0 for v in en):
            raise RuleValidationError(f"云模型指标 {ind_key} 参数长度或熵值非法", f"cloud_copula.indicators.{ind_key}")
        desc = bool(ind_spec.get("descending", False))
        for i in range(4):
            if (not desc and ex[i] >= ex[i + 1]) or (desc and ex[i] <= ex[i + 1]):
                raise RuleValidationError(
                    f"云模型指标 {ind_key} 期望值 Ex 不满足单调性：{ex}",
                    f"cloud_copula.indicators.{ind_key}.ex",
                )

    return rules


def list_rule_versions() -> list[dict[str, str]]:
    """列出 rules/ 目录下可用规则版本。"""
    out: list[dict[str, str]] = []
    if not RULES_DIR.exists():
        return out
    for fp in sorted(RULES_DIR.glob("*.json")):
        with fp.open("r", encoding="utf-8") as fh:
            data = json.load(fh)
        out.append({
            "version": str(data.get("version", fp.stem)),
            "title": str(data.get("title", fp.stem)),
            "file": fp.name,
            "source": str(data.get("source", "")),
        })
    return out


def load_rules(version: str = "cecs788_v1.0", custom_path: Path | None = None) -> dict[str, Any]:
    """加载并强校验指定版本规则库。"""
    if custom_path is not None:
        fp = custom_path
    else:
        candidates = [
            RULES_DIR / f"{version}.json",
            RULES_DIR / "cecs788_v1.json",
        ]
        fp = next((c for c in candidates if c.is_file()), RULES_DIR / "cecs788_v1.json")
        if version != "cecs788_v1.0" and not (RULES_DIR / f"{version}.json").is_file():
            # 按文件内容 version 字段精确匹配
            matched = None
            for p in RULES_DIR.glob("*.json"):
                with p.open("r", encoding="utf-8") as fh:
                    d = json.load(fh)
                if d.get("version") == version:
                    matched = p
                    break
            if matched is None:
                raise RuleValidationError(f"未找到指定规则版本：{version}", "version")
            fp = matched

    if not fp.is_file():
        raise RuleValidationError(f"规则文件不存在：{fp.name}", "file")
    with fp.open("r", encoding="utf-8") as fh:
        raw = json.load(fh)
    return validate_rules_dict(raw)
