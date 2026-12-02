# -*- coding: utf-8 -*-
"""TunnelCrew 确定性数学原语 SDK（纯 Python 标准库，供沙箱脚本与独立 Oracle 共用）。"""

from __future__ import annotations

import json
import math
from decimal import Decimal, ROUND_HALF_UP
from typing import Any

_SQRT2 = math.sqrt(2.0)
_ALLOWED_SANDBOX_FILES = frozenset({"input.json", "rules.json", "result.json"})


def load_json_file(filename: str) -> dict[str, Any]:
    """受控沙箱只读接口：仅允许读取当前工作目录下的 input.json 或 rules.json。"""
    from pathlib import Path

    name = str(filename or "").strip()
    if name not in ("input.json", "rules.json"):
        raise PermissionError(f"沙箱仅允许读取 input.json 或 rules.json，拒绝访问：{name!r}")
    fp = (Path.cwd() / name).resolve()
    if not fp.is_relative_to(Path.cwd().resolve()):
        raise PermissionError(f"路径越界拒绝访问：{name!r}")
    return json.loads(fp.read_text(encoding="utf-8"))


def save_json_file(filename: str, data: dict[str, Any]) -> None:
    """受控沙箱写入接口：仅允许写入当前工作目录下的 result.json。"""
    from pathlib import Path

    name = str(filename or "").strip()
    if name != "result.json":
        raise PermissionError(f"沙箱仅允许写入 result.json，拒绝写入：{name!r}")
    fp = (Path.cwd() / name).resolve()
    if not fp.is_relative_to(Path.cwd().resolve()):
        raise PermissionError(f"路径越界拒绝写入：{name!r}")
    fp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def round_half_up(value: float, digits: int = 0) -> float:
    """严格数学四舍五入（4.5 -> 5），禁用 Python 默认银行家舍入。"""
    if not math.isfinite(value):
        raise ValueError(f"无法对非有限数值取整：{value!r}")
    q = Decimal("1") if digits == 0 else Decimal(f"1e-{digits}")
    d = Decimal(str(value)).quantize(q, rounding=ROUND_HALF_UP)
    return float(d) if digits > 0 else float(int(d))


def classify_interval(value: float, intervals: list[dict[str, Any]]) -> int:
    """按版本化规则表中的区间列表定级（1~5）。"""
    if not math.isfinite(value) or value < 0:
        raise ValueError(f"监测值必须为非负有限实数，收到：{value!r}")
    for iv in intervals:
        lo = float(iv["min"])
        hi = None if iv.get("max") is None else float(iv["max"])
        lo_ok = value >= lo if iv.get("min_inc", True) else value > lo
        if hi is None:
            hi_ok = True
        else:
            hi_ok = value <= hi if iv.get("max_inc", False) else value < hi
        if lo_ok and hi_ok:
            return int(iv["grade"])
    return int(intervals[-1]["grade"])


def compute_ring_thir(
    instance_grades: list[int],
    wi_map: dict[str, float | None],
    use_bankers_round: bool = False,
) -> dict[str, Any]:
    """T/CECS 788-2020 第 5.0.4 条单环健康度 THIR 计算。

    参数 use_bankers_round 仅用于故障四（E-401）注入演示，正常计算恒为 False。
    """
    if not instance_grades:
        return {"tmax": 1, "add_value": 0.0, "raw": 1.0, "thir": 1, "formula": "无病害记录 → THIR = 1"}
    grades = [int(g) for g in instance_grades]
    tmax = max(grades)
    if tmax >= 5:
        # 计算其余实例附加值供展示，但任一 5 级强制 THIR = 5
        rest = list(grades)
        rest.remove(tmax)
        add_val = round(sum(float(wi_map[str(g)]) for g in rest if wi_map.get(str(g)) is not None), 4)
        return {
            "tmax": 5,
            "add_value": add_val,
            "raw": 5.0 + add_val,
            "thir": 5,
            "formula": f"含 5 级单病害（tmax=5，其余附加 {add_val:g}）→ 短路强制 THIR = 5",
        }
    rest = list(grades)
    rest.remove(tmax)
    add_val = round(sum(float(wi_map[str(g)]) for g in rest if wi_map.get(str(g)) is not None), 4)
    raw = round(tmax + add_val, 6)
    if raw > 5.0:
        thir = 5
    elif use_bankers_round:
        thir = min(5, max(1, int(round(raw))))
    else:
        thir = min(5, max(1, int(round_half_up(raw, 0))))
    return {
        "tmax": tmax,
        "add_value": add_val,
        "raw": raw,
        "thir": thir,
        "formula": f"THIR = {tmax} + {add_val:g} = {raw:g} → 四舍五入 = {thir} 级",
    }


def merge_countermeasure_sections(
    ring_grades: list[tuple[int, int]],
    outer_diameter_mm: float = 6200.0,
    ring_width_mm: float = 1200.0,
    merge_max_diameters: float = 1.0,
    extend_rings: int = 2,
) -> list[dict[str, Any]]:
    """T/CECS 788-2020 第 5.0.9 条对策区段合并划分（精确复现条文说明表 2）。"""
    if not ring_grades:
        return []
    ordered = sorted(ring_grades, key=lambda x: x[0])
    ring_ids = [r for r, _ in ordered]
    idx_of = {r: i for i, r in enumerate(ring_ids)}
    n = len(ordered)
    max_gap = int(math.floor((outer_diameter_mm * merge_max_diameters) / ring_width_mm))

    assigned_grade: list[int | None] = [None] * n
    sections: list[dict[str, Any]] = []

    for g in (5, 4, 3, 2, 1):
        # 找出所有当前等级为 g 且尚未被更高等级认领的环下标
        indices = [i for i, (_, gr) in enumerate(ordered) if gr == g and assigned_grade[i] is None]
        if not indices:
            continue

        # 合并真实环号间距 <= max_gap 且中间未被更高等级阻断的同级环段
        clusters: list[list[int]] = [[indices[0], indices[0]]]
        for cur in indices[1:]:
            prev_end = clusters[-1][1]
            gap = ring_ids[cur] - ring_ids[prev_end] - 1
            blocked = any(assigned_grade[k] is not None for k in range(prev_end + 1, cur))
            if gap <= max_gap and not blocked:
                clusters[-1][1] = cur
            else:
                clusters.append([cur, cur])

        # 向两端延伸 extend_rings 环（不越界、不跨断号、不侵占已认领的高等级段）
        extended: list[list[int]] = []
        for lo, hi in clusters:
            ext_lo = lo
            steps = 0
            while (
                steps < extend_rings
                and ext_lo > 0
                and assigned_grade[ext_lo - 1] is None
                and (ring_ids[ext_lo] - ring_ids[ext_lo - 1] == 1)
            ):
                ext_lo -= 1
                steps += 1
            ext_hi = hi
            steps = 0
            while (
                steps < extend_rings
                and ext_hi < n - 1
                and assigned_grade[ext_hi + 1] is None
                and (ring_ids[ext_hi + 1] - ring_ids[ext_hi] == 1)
            ):
                ext_hi += 1
                steps += 1
            if extended and (
                ext_lo <= extended[-1][1]
                or (
                    ext_lo == extended[-1][1] + 1
                    and ring_ids[ext_lo] - ring_ids[extended[-1][1]] == 1
                )
            ):
                extended[-1][1] = max(extended[-1][1], ext_hi)
            else:
                extended.append([ext_lo, ext_hi])

        for lo, hi in extended:
            for k in range(lo, hi + 1):
                assigned_grade[k] = g
            sections.append({
                "start_ring": ring_ids[lo],
                "end_ring": ring_ids[hi],
                "ring_count": hi - lo + 1,
                "grade": g,
            })

    # 若仍有未认领零散环（例如极端低等级夹缝），按真实连续段归并
    i = 0
    while i < n:
        if assigned_grade[i] is None:
            j = i
            mx = ordered[i][1]
            while j + 1 < n and assigned_grade[j + 1] is None and (ring_ids[j + 1] - ring_ids[j] == 1):
                j += 1
                mx = max(mx, ordered[j][1])
            for k in range(i, j + 1):
                assigned_grade[k] = mx
            sections.append({
                "start_ring": ring_ids[i],
                "end_ring": ring_ids[j],
                "ring_count": j - i + 1,
                "grade": mx,
            })
            i = j + 1
        else:
            i += 1

    sections.sort(key=lambda s: s["start_ring"])
    # 合并真实环号相邻且等级相同的区段
    merged: list[dict[str, Any]] = []
    for sec in sections:
        if merged and merged[-1]["grade"] == sec["grade"] and sec["start_ring"] == merged[-1]["end_ring"] + 1:
            merged[-1]["end_ring"] = sec["end_ring"]
            merged[-1]["ring_count"] += sec["ring_count"]
        else:
            merged.append(dict(sec))
    return merged


# ---------------------------------------------------------------------------
# 正态分布与二维 Gaussian Copula
# ---------------------------------------------------------------------------
def norm_cdf(x: float) -> float:
    return 0.5 * (1.0 + math.erf(x / _SQRT2))


def norm_ppf(p: float) -> float:
    if not (0.0 < p < 1.0):
        raise ValueError(f"norm_ppf 定义域为 (0, 1)，收到 {p!r}")
    a = (
        -3.969683028665376e01,
        2.209460984245205e02,
        -2.759285104469687e02,
        1.383577518672690e02,
        -3.066479806614716e01,
        2.506628277459239e00,
    )
    b = (
        -5.447609879822406e01,
        1.615858368580409e02,
        -1.556989798598866e02,
        6.680131188771972e01,
        -1.328068155288572e01,
    )
    c = (
        -7.784894002430293e-03,
        -3.223964580411365e-01,
        -2.400758277161838e00,
        -2.549732539343734e00,
        4.374664141464968e00,
        2.938163982698783e00,
    )
    d = (
        7.784695709041462e-03,
        3.224671290700398e-01,
        2.445134137142996e00,
        3.754408661907416e00,
    )
    plow, phigh = 0.02425, 1.0 - 0.02425
    if p < plow:
        q = math.sqrt(-2.0 * math.log(p))
        x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / (
            ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1.0)
        )
    elif p > phigh:
        q = math.sqrt(-2.0 * math.log(1.0 - p))
        x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / (
            ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1.0)
        )
    else:
        q = p - 0.5
        r = q * q
        x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (
            ((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1.0
        )
    err = norm_cdf(x) - p
    u = err * math.sqrt(2.0 * math.pi) * math.exp(0.5 * x * x)
    return x - u / (1.0 + 0.5 * x * u)


def _gauss_legendre(n: int) -> tuple[list[float], list[float]]:
    nodes, weights = [], []
    for i in range(1, n + 1):
        x = math.cos(math.pi * (i - 0.25) / (n + 0.5))
        for _ in range(100):
            p0, p1 = 1.0, x
            for k in range(2, n + 1):
                p0, p1 = p1, ((2 * k - 1) * x * p1 - (k - 1) * p0) / k
            dp = n * (x * p1 - p0) / (x * x - 1.0)
            dx = -p1 / dp
            x += dx
            if abs(dx) < 1e-15:
                break
        nodes.append(x)
        weights.append(2.0 / ((1.0 - x * x) * dp * dp))
    return nodes, weights


_GL24 = _gauss_legendre(24)


def bvn_cdf(h: float, k: float, rho: float = 0.0) -> float:
    if abs(rho) >= 1.0:
        raise ValueError(f"相关系数 rho 必须位于 (-1, 1)，收到 {rho!r}")
    base = norm_cdf(h) * norm_cdf(k)
    if abs(rho) < 1e-12:
        return base
    nodes, weights = _GL24
    total = 0.0
    for xi, wi in zip(nodes, weights):
        u = 0.5 * (xi + 1.0)
        t = rho * u
        om = 1.0 - t * t
        exponent = -(h * h - 2.0 * t * h * k + k * k) / (2.0 * om)
        density = math.exp(exponent) / (2.0 * math.pi * math.sqrt(om))
        total += wi * density
    return base + total * (0.5 * rho)


def gaussian_cdf_2d(u_row: list[float], v_row: list[float], rho: float) -> list[list[float]]:
    x = [norm_ppf(p) if 0.0 < p < 1.0 else None for p in u_row]
    y = [norm_ppf(p) if 0.0 < p < 1.0 else None for p in v_row]
    out: list[list[float]] = []
    for i, ui in enumerate(u_row):
        row: list[float] = []
        for j, vj in enumerate(v_row):
            if ui <= 0.0 or vj <= 0.0:
                row.append(0.0)
            elif ui >= 1.0 and vj >= 1.0:
                row.append(1.0)
            elif ui >= 1.0:
                row.append(vj)
            elif vj >= 1.0:
                row.append(ui)
            else:
                row.append(max(0.0, min(1.0, bvn_cdf(x[i], y[j], rho))))
        out.append(row)
    return out


def gaussian_cdf_independent(vectors: list[list[float]]) -> list[tuple[tuple[int, ...], float]]:
    n = len(vectors[0])
    result: list[tuple[tuple[int, ...], float]] = []

    def rec(idx: int, level_acc: list[int], prod: float) -> None:
        if idx == len(vectors):
            result.append((tuple(level_acc), prod))
            return
        for k in range(n):
            v = vectors[idx][k]
            if v <= 0.0:
                continue
            level_acc.append(k + 1)
            rec(idx + 1, level_acc, prod * v)
            level_acc.pop()

    rec(0, [], 1.0)
    return result


# ---------------------------------------------------------------------------
# 正态云隶属度（含最差级半正态尾端截断，杜绝极危超限归零误判）
# ---------------------------------------------------------------------------
def cloud_membership(
    value: float,
    ex: list[float],
    en: list[float],
    zero_absent: bool = False,
    descending: bool = False,
    clamp_worst_tail: bool = True,
) -> list[float]:
    if zero_absent and value == 0.0:
        return [0.0] * len(ex)
    vec = [math.exp(-((value - e) ** 2) / (2.0 * (s ** 2))) for e, s in zip(ex, en)]
    if clamp_worst_tail:
        if (not descending) and value >= ex[-1]:
            vec = [0.0] * (len(ex) - 1) + [1.0]
        elif descending and value <= ex[-1]:
            vec = [0.0] * (len(ex) - 1) + [1.0]
    return [0.0 if v < 1e-12 else round(v, 8) for v in vec]


def fold_level(levels: list[int], table: list[list[int]]) -> int:
    cur = levels[0]
    for nxt in levels[1:]:
        cur = table[cur - 1][nxt - 1]
    return cur


def accumulate_evidence(cells: list[tuple[tuple[int, ...], float]], table: list[list[int]], n_levels: int = 5) -> list[float]:
    acc = [0.0] * n_levels
    for lvs, w in cells:
        if abs(w) < 1e-15:
            continue
        lv = fold_level(list(lvs), table)
        acc[lv - 1] += w
    return acc


def secondary_mass(acc: list[float]) -> tuple[list[float], float]:
    total = sum(acc)
    if total <= 0.0:
        return [0.0] * len(acc), 1.0
    if total > 1.0:
        return [v / total for v in acc], 0.0
    return list(acc), 1.0 - total


def dempster_pair(m1: list[float], m2: list[float]) -> tuple[list[float], float]:
    n = len(m1) - 1
    new = [0.0] * (n + 1)
    compatible = 0.0
    for i in range(n + 1):
        if m1[i] <= 0.0:
            continue
        for j in range(n + 1):
            if m2[j] <= 0.0:
                continue
            w = m1[i] * m2[j]
            if i == n and j == n:
                new[n] += w
                compatible += w
            elif i == n:
                new[j] += w
                compatible += w
            elif j == n:
                new[i] += w
                compatible += w
            elif i == j:
                new[i] += w
                compatible += w
    if compatible <= 1e-15:
        # 极端完全冲突时使用加权平均回退并标记 K=1.0
        avg = [(a + b) * 0.5 for a, b in zip(m1, m2)]
        return avg, 1.0
    return [w / compatible for w in new], round(1.0 - compatible, 6)


def dempster_fuse(masses: list[list[float]]) -> tuple[list[float], list[float]]:
    cur = list(masses[0])
    ks: list[float] = []
    for nxt in masses[1:]:
        cur, k = dempster_pair(cur, nxt)
        ks.append(k)
    return cur, ks


def normalize_singletons(mass: list[float]) -> list[float]:
    body = mass[:-1]
    total = sum(body)
    if total <= 1e-15:
        raise ValueError("证据融合后单点概率全为 0，无法定级")
    return [v / total for v in body]


# ---------------------------------------------------------------------------
# TSI 公式与 NIPALS PLS1 回归
# ---------------------------------------------------------------------------
def predict_tsi_formula(
    save_mm: float,
    sdiff_ave: float,
    cave_permille_d: float,
    dl: float,
    dc: float,
    ds: float,
    tsi_cfg: dict[str, Any],
) -> float:
    if save_mm < 0:
        raise ValueError("累计沉降 save_mm 不能为负")
    c = tsi_cfg["coef"]
    val = (
        float(tsi_cfg["intercept"])
        + float(c["sqrt_save"]) * math.sqrt(save_mm)
        + float(c["sdiff_ave"]) * sdiff_ave
        + float(c["cave"]) * cave_permille_d
        + float(c["dl"]) * dl
        + float(c["dc"]) * dc
        + float(c["ds"]) * ds
    )
    return round(val, 4)


def fit_pls_nipals(table3_rows: list[list[float]], n_components: int = 6) -> dict[str, Any]:
    """对 40 组（或含新 TSR 的 41 组）样本执行标准 NIPALS PLS1 回归。"""
    xs = [[math.sqrt(r[2]), r[3], r[4], r[5], r[6], r[7]] for r in table3_rows]
    ys = [float(r[1]) for r in table3_rows]
    n = len(xs)
    p = len(xs[0])
    k = min(n_components, p)

    x_mean = [sum(row[j] for row in xs) / n for j in range(p)]
    x_std = [
        math.sqrt(sum((row[j] - x_mean[j]) ** 2 for row in xs) / max(n - 1, 1)) or 1.0
        for j in range(p)
    ]
    y_mean = sum(ys) / n
    y_std = math.sqrt(sum((y - y_mean) ** 2 for y in ys) / max(n - 1, 1)) or 1.0

    E = [[(row[j] - x_mean[j]) / x_std[j] for j in range(p)] for row in xs]
    f = [(y - y_mean) / y_std for y in ys]

    W: list[list[float]] = []
    P: list[list[float]] = []
    q_list: list[float] = []

    for _ in range(k):
        w = [sum(E[i][j] * f[i] for i in range(n)) for j in range(p)]
        wn = math.sqrt(sum(v * v for v in w))
        if wn < 1e-12:
            break
        w = [v / wn for v in w]
        t = [sum(E[i][j] * w[j] for j in range(p)) for i in range(n)]
        tt = sum(v * v for v in t)
        if tt < 1e-12:
            break
        p_vec = [sum(E[i][j] * t[i] for i in range(n)) / tt for j in range(p)]
        q_val = sum(f[i] * t[i] for i in range(n)) / tt
        for i in range(n):
            for j in range(p):
                E[i][j] -= t[i] * p_vec[j]
            f[i] -= t[i] * q_val
        W.append(w)
        P.append(p_vec)
        q_list.append(q_val)

    m = len(W)
    # B_std = W (P^T W)^(-1) q
    ptw = [[sum(P[a][j] * W[b][j] for j in range(p)) for b in range(m)] for a in range(m)]
    # 高斯消元求 (P^T W) * z = q
    aug = [ptw[r][:] + [q_list[r]] for r in range(m)]
    for col in range(m):
        piv = max(range(col, m), key=lambda r: abs(aug[r][col]))
        aug[col], aug[piv] = aug[piv], aug[col]
        pv = aug[col][col]
        aug[col] = [v / pv for v in aug[col]]
        for r in range(m):
            if r != col:
                fac = aug[r][col]
                aug[r] = [rv - fac * cv for rv, cv in zip(aug[r], aug[col])]
    z = [row[-1] for row in aug]
    beta_std = [sum(W[b][j] * z[b] for b in range(m)) for j in range(p)]
    coef_orig = [beta_std[j] * (y_std / x_std[j]) for j in range(p)]
    intercept_orig = y_mean - sum(coef_orig[j] * x_mean[j] for j in range(p))

    preds = [intercept_orig + sum(coef_orig[j] * row[j] for j in range(p)) for row in xs]
    ss_res = sum((ys[i] - preds[i]) ** 2 for i in range(n))
    ss_tot = sum((ys[i] - y_mean) ** 2 for i in range(n))
    r2 = 1.0 - ss_res / ss_tot if ss_tot > 0 else 1.0
    return {
        "n_samples": n,
        "n_components": m,
        "intercept": round(intercept_orig, 4),
        "coef": [round(v, 4) for v in coef_orig],
        "r2": round(r2, 4),
    }


# ---------------------------------------------------------------------------
# 国标与三方法高层确定性原语（供 calc_oracle 与 LLM 独立生成脚本共用）
# ---------------------------------------------------------------------------
def grade_single_defect(
    rec: dict[str, Any],
    rules: dict[str, Any],
    joint_type: str = "staggered",
    outer_d_mm: float = 6200.0,
) -> tuple[int, str, str]:
    """按 T/CECS 788-2020 附录 B 对单条病害记录进行确定性定级，返回 (grade, rule_id, detail)。"""
    tables = rules["defect_tables"]
    dt = str(rec.get("defect_type", "")).strip().lower()
    explicit = rec.get("explicit_grade")

    if dt in ("convergence", "收敛变形", "横向收敛"):
        val = rec.get("convergence_val")
        unit = str(rec.get("convergence_unit") or "permille_D").strip()
        if val is not None:
            v = float(val)
            val_permille = (v / outer_d_mm) * 1000.0 if unit == "mm" else v
            tbl_key = "convergence_staggered" if joint_type == "staggered" else "convergence_straight"
            g = classify_interval(val_permille, tables[tbl_key]["intervals"])
            return g, tables[tbl_key]["rule_id"], f"收敛 {val_permille:.2f} ‰D → {g} 级"
        if explicit is not None:
            return int(explicit), "T/CECS788-B.0.8", f"收敛（显式 {explicit} 级）"
        return 1, "T/CECS788-B.0.8", "收敛未检出异常"

    if dt in ("crack", "裂缝"):
        w = rec.get("width_mm")
        if w is not None:
            g = classify_interval(float(w), tables["crack_width"]["intervals"])
            return g, "T/CECS788-B.0.1", f"裂缝宽 {float(w):.2f} mm → {g} 级"
        if explicit is not None:
            return int(explicit), "T/CECS788-B.0.1", f"裂缝（显式 {explicit} 级）"
        return 1, "T/CECS788-B.0.1", "裂缝宽缺失待复核"

    if dt in ("leakage", "渗漏水", "渗水"):
        st = rec.get("leakage_state")
        if st is not None:
            g = max(1, min(5, int(st)))
            return g, "T/CECS788-B.0.2", f"渗漏状态 {g} 级"
        if explicit is not None:
            return int(explicit), "T/CECS788-B.0.2", f"渗漏水（显式 {explicit} 级）"
        return 2, "T/CECS788-B.0.2", "渗漏水（默认湿渍 2 级）"

    if dt in ("spalling", "剥落", "剥落剥离", "剥落与露筋", "压溃"):
        grades: list[int] = []
        if rec.get("diameter_mm") is not None and float(rec["diameter_mm"]) > 0:
            grades.append(classify_interval(float(rec["diameter_mm"]), tables["spalling_diameter"]["intervals"]))
        if rec.get("depth_mm") is not None and float(rec["depth_mm"]) > 0:
            grades.append(classify_interval(float(rec["depth_mm"]), tables["spalling_depth"]["intervals"]))
        if rec.get("area_m2") is not None and float(rec["area_m2"]) > 0:
            grades.append(classify_interval(float(rec["area_m2"]), tables["spalling_area"]["intervals"]))
        if grades:
            g = max(grades)
            return g, "T/CECS788-B.0.3", f"剥落就高定级 → {g} 级"
        if explicit is not None:
            return int(explicit), "T/CECS788-B.0.3", f"剥落（显式 {explicit} 级）"
        has_explicit_zero = any(
            rec.get(k) is not None and float(rec[k]) == 0.0
            for k in ("diameter_mm", "depth_mm", "area_m2")
        )
        if has_explicit_zero:
            return 1, "T/CECS788-B.0.3", "已检无剥落（0.0）→ 1 级"
        return 2, "T/CECS788-B.0.3", "剥落（默认 2 级）"

    if dt in ("ring_opening", "环缝张开"):
        op = rec.get("opening_mm")
        if op is not None:
            g = classify_interval(float(op), tables["ring_opening_ec"]["intervals"])
            return g, "T/CECS788-B.0.9", f"环缝张开 {float(op):.2f} mm → {g} 级"
        return int(explicit or 1), "T/CECS788-B.0.9", "环缝张开"

    if dt in ("longitudinal_opening", "纵缝张开"):
        op = rec.get("opening_mm")
        if op is not None:
            g = classify_interval(float(op), tables["longitudinal_opening_ep"]["intervals"])
            return g, "T/CECS788-B.0.9", f"纵缝张开 {float(op):.2f} mm → {g} 级"
        return int(explicit or 1), "T/CECS788-B.0.9", "纵缝张开"

    if dt in ("dislocation", "错台", "接缝错台"):
        dis = rec.get("dislocation_mm")
        if dis is not None:
            g = classify_interval(float(dis), tables["dislocation_f"]["intervals"])
            return g, "T/CECS788-B.0.9", f"接缝错台 {float(dis):.2f} mm → {g} 级"
        return int(explicit or 1), "T/CECS788-B.0.9", "接缝错台"

    if dt in ("leaching", "泛碱", "泛碱析钙"):
        g = int(explicit) if explicit is not None else 2
        return g, "T/CECS788-B.0.2", f"渗水伴生泛碱 → {g} 级"

    if dt in ("normal", "正常", "正常无病害", "无病害"):
        return 1, "T/CECS788-5.0.4", "已检无病害 → 1 级"

    return int(explicit or 1), "T/CECS788-UNKNOWN", f"未知病害类型({dt})"


def derive_summary_metrics(
    ring_results: list[dict[str, Any]],
    records: list[dict[str, Any]],
    outer_d_mm: float = 6200.0,
) -> dict[str, Any]:
    """当台账未附带区间沉降汇总时，按公开透明规则从逐环记录聚合 TSI 与云-Copula 输入向量，并标记估算项。"""
    n_rings = max(len(ring_results), 1)
    conv_permille: list[float] = []
    crack_widths: list[float] = []
    crack_lengths: list[float] = []
    leak_areas: list[float] = []
    spall_diams: list[float] = []
    spall_depths: list[float] = []
    spall_areas: list[float] = []
    leak_states: list[int] = []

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
        "is_estimated": True,
        "estimated_fields": ["save", "sdiff_ave", "X11", "X12"],
        "estimation_note": "输入台账未含纵向沉降监测列，TSI 与云-Copula 的累计/差异沉降按当前收敛工况采用公开缺省参数估算",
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


def evaluate_tsi_from_permille(
    tsi_inputs: dict[str, Any],
    cave_permille: float,
    rules: dict[str, Any],
) -> dict[str, Any]:
    """根据已完成外径换算的 cave_permille_D 计算 TSI 分值、等级与 40 组 PLS 回归。"""
    cfg = rules["tsi"]
    save = float(tsi_inputs.get("save", 0.0) or 0.0)
    sdiff = float(tsi_inputs.get("sdiff_ave", 0.0) or 0.0)
    raw_cave = float(tsi_inputs.get("cave", 0.0) or 0.0)
    cave_unit = str(tsi_inputs.get("cave_unit") or "permille_D").strip()
    dl = float(tsi_inputs.get("dl", 0.0) or 0.0)
    dc = float(tsi_inputs.get("dc", 0.0) or 0.0)
    ds = float(tsi_inputs.get("ds", 0.0) or 0.0)

    unconv = round(predict_tsi_formula(save, sdiff, raw_cave, dl, dc, ds, cfg), 2) if cave_unit == "mm" else None
    val = round(predict_tsi_formula(save, sdiff, cave_permille, dl, dc, ds, cfg), 2)
    if val >= 4.5:
        lbl = "1 级（极佳）"
    elif val >= 3.5:
        lbl = "2 级（良好）"
    elif val >= 2.5:
        lbl = "3 级（中等）"
    elif val >= 1.5:
        lbl = "4 级（较差）"
    else:
        lbl = "5 级（危急）"

    pls_rows = [list(r) for r in cfg["paper_table3"]]
    if tsi_inputs.get("TSR") is not None:
        pls_rows.append([len(pls_rows) + 1, float(tsi_inputs["TSR"]), save, sdiff, cave_permille, dl, dc, ds])
    return {
        "tsi": val,
        "grade_label": lbl,
        "cave_permille_D": cave_permille,
        "cave_input": raw_cave,
        "cave_unit": cave_unit,
        "unconverted_warning_tsi": unconv,
        "pls_refit": fit_pls_nipals(pls_rows, 6),
        "inputs": {"save": save, "sdiff_ave": sdiff, "cave_permille_D": cave_permille, "dl": dl, "dc": dc, "ds": ds},
    }


def evaluate_cloud_copula_bundle(cc_inputs: dict[str, Any], rules: dict[str, Any]) -> dict[str, Any]:
    """完整执行正态云（含 X5 剥落与最差级尾端截断）+ Gaussian Copula + D-S 证据融合。"""
    cfg = rules["cloud_copula"]
    levels, table, specs = cfg["levels"], cfg["accumulation_table"], cfg["indicators"]
    mems = {
        k: cloud_membership(
            float(cc_inputs.get(k, 0.0) or 0.0),
            sp["ex"],
            sp["en"],
            bool(sp.get("zero_absent")),
            bool(sp.get("descending")),
            True,
        )
        for k, sp in specs.items()
    }
    sec_out: dict[str, Any] = {}
    masses: list[list[float]] = []
    for sec in cfg["secondary"]:
        vecs = [mems[k] for k in sec["indicators"]]
        if len(vecs) == 1:
            cells = [((i + 1,), vecs[0][i]) for i in range(5)]
        elif len(vecs) == 2 and sec["copula"] == "gaussian" and abs(float(sec["theta"])) > 1e-12:
            mat = gaussian_cdf_2d(vecs[0], vecs[1], float(sec["theta"]))
            cells = [((i + 1, j + 1), mat[i][j]) for i in range(5) for j in range(5)]
        elif len(vecs) == 2:
            cells = [((i + 1, j + 1), vecs[0][i] * vecs[1][j]) for i in range(5) for j in range(5)]
        else:
            cells = gaussian_cdf_independent(vecs)
        mass, th = secondary_mass(accumulate_evidence(cells, table, 5))
        sec_out[sec["key"]] = {
            "name": sec["name"],
            "indicators": sec["indicators"],
            "mass": [round(v, 4) for v in mass],
            "theta_mass": round(th, 4),
        }
        masses.append(mass + [th])
    fused_raw, ks = dempster_fuse(masses)
    fused = normalize_singletons(fused_raw)
    best = max(range(len(fused)), key=lambda i: fused[i])
    return {
        "inputs": {k: float(cc_inputs.get(k, 0.0) or 0.0) for k in specs},
        "memberships": {k: [round(v, 4) for v in v_l] for k, v_l in mems.items()},
        "secondary": sec_out,
        "fused": [round(v, 4) for v in fused],
        "level_index": best + 1,
        "level": levels[best],
        "level_desc": cfg["level_desc"][levels[best]],
        "conflicts": [round(k, 4) for k in ks],
        "high_conflict_warning": (max(ks) if ks else 0.0) > 0.5,
    }
