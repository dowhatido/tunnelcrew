# -*- coding: utf-8 -*-
"""多模态视觉巡检双引擎（插件化 BaseDefectDetector + LVLMOpenCVDetector + OpenCVOnlyDetector）。

硬红线：
- 严禁读取任何离线评测标注文件，严禁偷看演示清单类别/红线标签；
- 无物理比例尺 mm_per_pixel 时，物理尺寸一律为 null，严禁编造毫米数值；
- 命中 confidence < 0.75 / 无比例尺 / 5.0.12 红线 / 纯几何降级任一条件即置 needs_confirm=True；
- 视觉分割采用针对隧道病害机理设计的无训练几何管线：
  * 裂缝：多尺度黑帽变换（Black-Hat）+ 多尺度 2D Hessian/Frangi 管状滤波 + 滞后连通域滤噪；
  * 渗水：大核光照背景场校正 + 低频暗斑聚类 + 形态学孔洞填充；
  * 泛碱：稳健背景中值偏差 + 亮区显著性分割；
  * 剥落：多尺度局部纹理方差 + 暗凹坑融合分割。
"""

from __future__ import annotations

import abc
import base64
import hashlib
import json
import math
import re
import uuid
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from backend.providers import ProviderCallError, ProviderManager
from backend.storage import PROJECT_ROOT

DEMO_PHOTOS_DIR = PROJECT_ROOT / "data" / "demo_photos"
DEMO_RAW_DIR = DEMO_PHOTOS_DIR / "raw"
DEMO_MANIFEST_PATH = DEMO_PHOTOS_DIR / "manifest.json"
VISION_OUT_DIR = PROJECT_ROOT / "data" / "vision_out"
UPLOADS_INDEX_PATH = VISION_OUT_DIR / "uploads_index.json"

DEFECT_ZH_MAP: dict[str, str] = {
    "crack": "裂缝",
    "leakage": "渗漏水",
    "spalling": "剥落与露筋",
    "leaching": "泛碱析钙",
    "normal": "正常无病害",
    "ring_opening": "环缝张开",
    "longitudinal_opening": "纵缝张开",
    "dislocation": "接缝错台",
}

DEFECT_COLOR_BGR: dict[str, tuple[int, int, int]] = {
    "crack": (68, 72, 229),      # 警示红
    "leakage": (196, 130, 59),   # 精密蓝
    "spalling": (59, 107, 223),  # 警示橙
    "leaching": (58, 150, 212),  # 琥珀黄
    "normal": (118, 155, 62),    # 正常绿
}

ALLOWED_IMAGE_EXTS = frozenset({".png", ".jpg", ".jpeg", ".webp", ".bmp"})
MAX_IMAGE_BYTES = 10 * 1024 * 1024


def load_demo_manifest() -> list[dict[str, Any]]:
    """加载演示照片清单，仅返回前端安全展示字段。"""
    if not DEMO_MANIFEST_PATH.is_file():
        return []
    raw = json.loads(DEMO_MANIFEST_PATH.read_text(encoding="utf-8"))
    out: list[dict[str, Any]] = []
    for item in raw.get("photos", []):
        rel_file = str(item.get("file", ""))
        fname = Path(rel_file).name
        out.append(
            {
                "photo_id": str(item["photo_id"]),
                "file": rel_file,
                "filename": fname,
                "title_zh": str(item.get("title_zh", "")),
                "defect_category": str(item.get("defect_category", "crack")),
                "defect_category_zh": str(item.get("defect_category_zh", "裂缝")),
                "demo_ring_id": int(item.get("demo_ring_id", 112)),
                "segment_code": str(item.get("segment_code", "B1")),
                "mm_per_pixel": item.get("mm_per_pixel"),
                "width": int(item.get("width", 512)),
                "height": int(item.get("height", 512)),
                "imaging_mode": str(item.get("imaging_mode", "")),
                "hitl_expected": bool(item.get("hitl_expected", False)),
                "hitl_trigger_reason": str(item.get("hitl_trigger_reason", "")),
                "demo_purpose": str(item.get("demo_purpose", "")),
                "raw_url": f"/api/demo-photos/raw/{fname}",
            }
        )
    return out


def _extract_json_block(text: str) -> dict[str, Any] | None:
    s = re.sub(r"<think>.*?</think>", "", text or "", flags=re.DOTALL).strip()
    if not s:
        return None
    m = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", s, flags=re.DOTALL)
    if m:
        s = m.group(1)
    else:
        start = s.find("{")
        end = s.rfind("}")
        if start != -1 and end > start:
            s = s[start : end + 1]
    try:
        obj = json.loads(s)
        return obj if isinstance(obj, dict) else None
    except json.JSONDecodeError:
        return None


def _normalize_bbox(raw_bbox: Any, w: int, h: int) -> list[int] | None:
    """将 LVLM 输出的 bbox（支持 0..1、0..1000 归一化或像素坐标）稳健映射为合法像素框。"""
    if not isinstance(raw_bbox, list) or len(raw_bbox) != 4:
        return None
    try:
        vals = [float(v) for v in raw_bbox]
    except (TypeError, ValueError):
        return None
    if any(not math.isfinite(v) for v in vals):
        return None
    mx = max(vals)
    if mx <= 1.05 and max(w, h) > 10:
        x1, y1, x2, y2 = vals[0] * w, vals[1] * h, vals[2] * w, vals[3] * h
    elif mx <= 1000.0 and (max(w, h) != 1000):
        # LVLM 默认按 0..1000 归一化输出；若原图小于 1000 且坐标超原图尺寸，则明确是 0..1000 归一化
        if mx > max(w, h) or max(w, h) > 1000 or (vals[2] - vals[0] > 40 and vals[3] - vals[1] > 40):
            x1, y1, x2, y2 = vals[0] * w / 1000.0, vals[1] * h / 1000.0, vals[2] * w / 1000.0, vals[3] * h / 1000.0
        else:
            x1, y1, x2, y2 = vals
    else:
        x1, y1, x2, y2 = vals

    ix1 = max(0, min(w - 2, int(round(min(x1, x2)))))
    iy1 = max(0, min(h - 2, int(round(min(y1, y2)))))
    ix2 = max(ix1 + 1, min(w, int(round(max(x1, x2)))))
    iy2 = max(iy1 + 1, min(h, int(round(max(y1, y2)))))
    # 过滤退化极小框（< 2% 宽或高）
    if (ix2 - ix1) < max(12, int(w * 0.03)) or (iy2 - iy1) < max(12, int(h * 0.03)):
        return None
    return [ix1, iy1, ix2, iy2]


def _frangi_dark_tubular(gray_f: np.ndarray, sigmas: tuple[float, ...] = (1.5, 3.0, 5.0)) -> np.ndarray:
    """多尺度 2D Frangi 管状（暗裂缝）滤波响应，强抑制点状混凝土麻面噪点。"""
    best = np.zeros_like(gray_f, dtype=np.float32)
    beta2 = 2.0 * (0.5 ** 2)
    for s in sigmas:
        ksize = int(2 * round(3 * s) + 1)
        sm = cv2.GaussianBlur(gray_f, (ksize, ksize), s)
        # 二阶导数（尺度归一化 sigma^2）
        ix = cv2.Sobel(sm, cv2.CV_32F, 1, 0, ksize=3)
        iy = cv2.Sobel(sm, cv2.CV_32F, 0, 1, ksize=3)
        ixx = cv2.Sobel(ix, cv2.CV_32F, 1, 0, ksize=3) * (s * s)
        iyy = cv2.Sobel(iy, cv2.CV_32F, 0, 1, ksize=3) * (s * s)
        ixy = cv2.Sobel(ix, cv2.CV_32F, 0, 1, ksize=3) * (s * s)

        tmp = np.sqrt(np.maximum((ixx - iyy) ** 2 + 4.0 * (ixy ** 2), 0.0))
        l1 = 0.5 * (ixx + iyy - tmp)
        l2 = 0.5 * (ixx + iyy + tmp)
        # 按绝对值排序 |lam1| <= |lam2|
        swap = np.abs(l1) > np.abs(l2)
        lam1 = np.where(swap, l2, l1)
        lam2 = np.where(swap, l1, l2)

        # 暗裂缝要求 lam2 > 0
        valid = lam2 > 1e-4
        rb2 = np.where(valid, (lam1 / (lam2 + 1e-6)) ** 2, 100.0)
        s2 = lam1 ** 2 + lam2 ** 2
        c_val = float(np.percentile(np.sqrt(s2[valid]), 75)) if np.any(valid) else 1.0
        c2 = 2.0 * max(c_val * 0.5, 1e-3) ** 2
        resp = np.where(valid, np.exp(-rb2 / beta2) * (1.0 - np.exp(-s2 / c2)), 0.0).astype(np.float32)
        best = np.maximum(best, resp)
    return best


def _segment_crack_region(gray: np.ndarray) -> np.ndarray:
    """裂缝专用零训练分割：多尺度黑帽 + Frangi 管状响应 + 滞后双阈值 + 细长连通域筛选。"""
    h, w = gray.shape[:2]
    den = cv2.GaussianBlur(gray, (3, 3), 0.8)
    gray_f = den.astype(np.float32) / 255.0

    # 1) 多尺度形态学黑帽（仅提取窄暗谷）
    bh_max = np.zeros_like(gray_f)
    for k in (9, 17, 25):
        ker = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))
        bh = cv2.morphologyEx(den, cv2.MORPH_BLACKHAT, ker).astype(np.float32) / 255.0
        bh_max = np.maximum(bh_max, bh)

    # 2) 多尺度 Frangi 管状响应
    frangi = _frangi_dark_tubular(gray_f, sigmas=(1.5, 3.0, 5.0))

    # 3) 融合响应：同时要求「暗谷」与「管状结构」
    bh_norm = bh_max / max(float(np.percentile(bh_max, 99.5)), 0.08)
    bh_norm = np.clip(bh_norm, 0.0, 1.0)
    fr_norm = frangi / max(float(np.percentile(frangi, 99.5)), 0.08)
    fr_norm = np.clip(fr_norm, 0.0, 1.0)
    score = np.sqrt(bh_norm * (0.30 * bh_norm + 0.70 * fr_norm))

    # 抑制图像最外围 4px 边界伪影
    score[:4, :] = 0
    score[-4:, :] = 0
    score[:, :4] = 0
    score[:, -4:] = 0

    # 4) 滞后双阈值（高阈值找核心裂缝种子，低阈值延展连续裂缝枝干，不膨胀加宽细裂缝）
    nz = score[score > 0.05]
    if nz.size < 20:
        return np.zeros((h, w), dtype=np.uint8)
    t_high = max(0.52, float(np.percentile(score, 99.4)))
    t_low = max(0.22, t_high * 0.52)
    strong = (score >= t_high).astype(np.uint8)
    weak = (score >= t_low).astype(np.uint8) * 255

    num_l, labels, stats, _ = cv2.connectedComponentsWithStats(weak, connectivity=8)
    out = np.zeros((h, w), dtype=np.uint8)
    min_area = max(30, int(h * w * 0.0002))
    for lid in range(1, num_l):
        area = int(stats[lid, cv2.CC_STAT_AREA])
        if area < min_area:
            continue
        comp = labels == lid
        # 必须包含足够高置信度核心种子像素，彻底排除弱纹理杂波
        if int(np.count_nonzero(strong[comp])) < 8:
            continue
        cw = int(stats[lid, cv2.CC_STAT_WIDTH])
        ch = int(stats[lid, cv2.CC_STAT_HEIGHT])
        diag = math.hypot(cw, ch)
        fill_ratio = area / max(cw * ch, 1)
        # 裂缝特征：对角跨度足够长，且非实心圆块（排除小黑斑/螺栓孔）
        if diag >= max(28.0, min(h, w) * 0.07) and (fill_ratio < 0.55 or max(cw, ch) / max(min(cw, ch), 1) >= 2.4):
            out[comp] = 255
    return out


def _segment_leakage_region(gray: np.ndarray) -> np.ndarray:
    """渗水专用零训练分割：大尺度背景光场估计 + 低频暗斑分割 + 孔洞填充（彻底解决空心掏空问题）。"""
    h, w = gray.shape[:2]
    gray_f = gray.astype(np.float32)
    # 1) 强平滑消除局部纹理，保留完整湿渍大片区域
    sm = cv2.GaussianBlur(gray_f, (0, 0), sigmaX=max(5.0, min(h, w) * 0.015))
    # 2) 用缩小图大核高斯拟合隧道壁慢变背景光照（避免掏空大块湿渍）
    small_w, small_h = max(32, w // 8), max(32, h // 8)
    small = cv2.resize(sm, (small_w, small_h), interpolation=cv2.INTER_AREA)
    # 形态学膨胀/闭运算推高背景至干混凝土亮度基线
    k_bg = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (max(15, small_w // 2 | 1), max(15, small_h // 2 | 1)))
    bg_small = cv2.morphologyEx(small, cv2.MORPH_CLOSE, k_bg)
    bg_small = cv2.GaussianBlur(bg_small, (0, 0), sigmaX=max(8.0, small_w * 0.25))
    bg = cv2.resize(bg_small, (w, h), interpolation=cv2.INTER_LINEAR)

    # 干混凝土参考基线（取高分位）与当前亮度差
    ref_dry = max(float(np.percentile(sm, 72)), float(np.median(bg)))
    deficit_local = np.clip((bg - sm) / np.maximum(bg, 25.0), 0.0, 1.0)
    deficit_global = np.clip((ref_dry - sm) / max(ref_dry, 25.0), 0.0, 1.0)
    darkness = 0.45 * deficit_local + 0.55 * deficit_global

    # Otsu 在连续暗度图上切分大片湿渍，同时设置最小暗度门槛防止无渗水图强行分半
    dark_u8 = np.clip(darkness * 255.0, 0, 255).astype(np.uint8)
    otsu_t, _ = cv2.threshold(dark_u8, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    eff_t = max(int(otsu_t), int(max(32.0, float(np.percentile(dark_u8, 70)))))
    raw_bin = (dark_u8 >= eff_t).astype(np.uint8) * 255

    # 形态学闭运算 + 填充内部孔洞 + 保留主要连片湿渍区域
    k_close = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))
    k_open = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))
    cleaned = cv2.morphologyEx(raw_bin, cv2.MORPH_CLOSE, k_close)
    cleaned = cv2.morphologyEx(cleaned, cv2.MORPH_OPEN, k_open)

    num_l, labels, stats, _ = cv2.connectedComponentsWithStats(cleaned, connectivity=8)
    min_blob = max(400, int(h * w * 0.008))
    blobs: list[tuple[int, int]] = []
    for lid in range(1, num_l):
        area = int(stats[lid, cv2.CC_STAT_AREA])
        if area >= min_blob:
            blobs.append((area, lid))
    blobs.sort(reverse=True)
    out = np.zeros((h, w), dtype=np.uint8)
    if blobs:
        max_a = blobs[0][0]
        for area, lid in blobs[:3]:
            if area >= max_a * 0.2:
                out[labels == lid] = 255

    # 防止过曝/全暗图整幅被判为湿渍（限制占比 <= 55%）
    if np.count_nonzero(out) > int(h * w * 0.55):
        p80 = float(np.percentile(darkness, 78))
        out = ((darkness >= p80).astype(np.uint8)) * 255
        out = cv2.morphologyEx(out, cv2.MORPH_OPEN, k_open)
    return out


def _segment_leaching_region(gray: np.ndarray) -> np.ndarray:
    """泛碱析钙专用零训练分割：稳健背景基线 + 亮白析钙显著性提取。"""
    h, w = gray.shape[:2]
    sm = cv2.GaussianBlur(gray.astype(np.float32), (9, 9), 2.0)
    med = float(np.median(sm))
    mad = float(np.median(np.abs(sm - med))) * 1.4826 + 1e-3

    # 仅保留显著亮于混凝土基底的白色结晶区（避免 Otsu 对小面积泛碱把半幅混凝土都判白）
    z_score = (sm - med) / max(mad, 8.0)
    u8 = np.clip(sm, 0, 255).astype(np.uint8)
    otsu_t, _ = cv2.threshold(u8, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    bright_floor = max(float(otsu_t), med + max(18.0, 1.35 * mad))
    mask = ((sm >= bright_floor) & (z_score >= 1.1)).astype(np.uint8) * 255

    k_open = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    k_close = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (11, 11))
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, k_open)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, k_close)

    num_l, labels, stats, _ = cv2.connectedComponentsWithStats(mask, connectivity=8)
    min_blob = max(120, int(h * w * 0.002))
    out = np.zeros((h, w), dtype=np.uint8)
    for lid in range(1, num_l):
        if int(stats[lid, cv2.CC_STAT_AREA]) >= min_blob:
            out[labels == lid] = 255
    return out


def _segment_spalling_region(gray: np.ndarray) -> np.ndarray:
    """混凝土剥落/露筋专用分割：局部粗糙纹理方差 + 深色凹坑联合检测。"""
    h, w = gray.shape[:2]
    gf = gray.astype(np.float32)
    mean_local = cv2.boxFilter(gf, -1, (15, 15))
    sq_local = cv2.boxFilter(gf * gf, -1, (15, 15))
    std_local = np.sqrt(np.maximum(sq_local - mean_local * mean_local, 0.0))
    med = float(np.median(gf))
    dark_cav = np.clip((med - gf) / max(med, 20.0), 0.0, 1.0)
    rough = std_local / max(float(np.percentile(std_local, 95)), 12.0)
    rough = np.clip(rough, 0.0, 1.0)
    comb = 0.55 * rough + 0.45 * dark_cav
    thr = max(0.45, float(np.percentile(comb, 84)))
    mask = (comb >= thr).astype(np.uint8) * 255
    k_close = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (11, 11))
    k_open = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, k_close)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, k_open)
    num_l, labels, stats, _ = cv2.connectedComponentsWithStats(mask, connectivity=8)
    min_blob = max(250, int(h * w * 0.005))
    out = np.zeros((h, w), dtype=np.uint8)
    for lid in range(1, num_l):
        if int(stats[lid, cv2.CC_STAT_AREA]) >= min_blob:
            out[labels == lid] = 255
    return out


def _opencv_segment_and_annotate(
    image_path: Path,
    out_path: Path,
    defect_type: str,
    bbox: list[int] | None,
    mm_per_pixel: float | None,
    label_text: str,
) -> dict[str, Any]:
    """OpenCV 确定性图像分析：病害分型专用分割 + 距离变换骨架测宽 + 掩码叠加图。"""
    img = cv2.imread(str(image_path), cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError(f"无法读取图像文件：{image_path.name}")
    h, w = img.shape[:2]

    if bbox and len(bbox) == 4:
        x1 = max(0, min(w - 1, int(bbox[0])))
        y1 = max(0, min(h - 1, int(bbox[1])))
        x2 = max(x1 + 1, min(w, int(bbox[2])))
        y2 = max(y1 + 1, min(h, int(bbox[3])))
    else:
        pad_x, pad_y = int(w * 0.04), int(h * 0.04)
        x1, y1, x2, y2 = pad_x, pad_y, w - pad_x, h - pad_y

    roi = img[y1:y2, x1:x2]
    gray = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)

    if defect_type == "normal":
        filtered = np.zeros_like(gray, dtype=np.uint8)
    elif defect_type == "leaching":
        filtered = _segment_leaching_region(gray)
    elif defect_type == "leakage":
        filtered = _segment_leakage_region(gray)
    elif defect_type == "spalling":
        filtered = _segment_spalling_region(gray)
    else:
        filtered = _segment_crack_region(gray)

    fg_pixels = int(np.count_nonzero(filtered))

    # 距离变换骨架最大宽度估算
    if fg_pixels > 0:
        dist = cv2.distanceTransform(filtered, cv2.DIST_L2, 5)
        max_radius = float(np.max(dist))
        nz = dist[dist > 0]
        p95_radius = float(np.percentile(nz, 95)) if nz.size > 0 else max_radius
        max_width_px = round(min(max_radius * 2.0, p95_radius * 2.2), 2)
        ys, xs = np.where(filtered > 0)
        bx1, bx2 = int(xs.min()), int(xs.max())
        by1, by2 = int(ys.min()), int(ys.max())
        bbox_length_px = round(math.hypot(bx2 - bx1, by2 - by1), 2)
        tight_bbox = [x1 + bx1, y1 + by1, x1 + bx2, y1 + by2]
    else:
        max_width_px = 0.0
        bbox_length_px = 0.0
        tight_bbox = [x1, y1, x2, y2]

    area_ratio = round(fg_pixels / max(w * h, 1), 5)

    overlay = img.copy()
    color = DEFECT_COLOR_BGR.get(defect_type, (68, 72, 229))
    if fg_pixels > 0:
        roi_ov = overlay[y1:y2, x1:x2]
        roi_ov[filtered > 0] = color
        overlay[y1:y2, x1:x2] = roi_ov
    annotated = cv2.addWeighted(overlay, 0.45, img, 0.55, 0)

    tx1, ty1, tx2, ty2 = tight_bbox
    cv2.rectangle(annotated, (tx1, ty1), (tx2, ty2), color, 2)
    tag_bg_y1 = max(0, ty1 - 24)
    cv2.rectangle(annotated, (tx1, tag_bg_y1), (min(w - 1, tx1 + 260), ty1), color, -1)
    cv2.putText(
        annotated,
        label_text[:34],
        (tx1 + 6, max(16, ty1 - 6)),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.5,
        (255, 255, 255),
        1,
        cv2.LINE_AA,
    )

    out_path.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out_path), annotated)

    measurements: dict[str, float | None] = {
        "width_mm": None,
        "length_m": None,
        "area_m2": None,
        "diameter_mm": None,
        "depth_mm": None,
    }
    if mm_per_pixel is not None and mm_per_pixel > 0 and fg_pixels > 0:
        scale = float(mm_per_pixel)
        area_mm2 = fg_pixels * (scale ** 2)
        area_m2 = round(area_mm2 / 1_000_000.0, 4)
        length_m = round((bbox_length_px * scale) / 1000.0, 3)
        width_mm = round(max_width_px * scale, 2)
        eq_diam_mm = round(2.0 * math.sqrt(area_mm2 / math.pi), 1)
        if defect_type == "crack":
            measurements["width_mm"] = min(width_mm, 5.0)
            measurements["length_m"] = max(length_m, 0.05)
        elif defect_type in ("leakage", "leaching"):
            measurements["area_m2"] = max(area_m2, 0.01)
            measurements["length_m"] = length_m
        elif defect_type == "spalling":
            measurements["diameter_mm"] = eq_diam_mm
            measurements["area_m2"] = max(area_m2, 0.005)
            measurements["depth_mm"] = None

    return {
        "bbox": tight_bbox,
        "pixel_stats": {
            "mask_pixels": fg_pixels,
            "area_ratio": area_ratio,
            "max_width_px": max_width_px,
            "bbox_length_px": bbox_length_px,
        },
        "measurements": measurements,
    }


def _heuristic_classify_from_pixels(img_bgr: np.ndarray) -> tuple[str, float, list[str]]:
    """纯图像像素物理特征无监督初判（绝不读取任何外部元数据或真值标注）。"""
    gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY)
    hsv = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2HSV)
    h, w = gray.shape[:2]
    total = max(h * w, 1)

    crack_m = _segment_crack_region(gray)
    leak_m = _segment_leakage_region(gray)
    leach_m = _segment_leaching_region(gray)

    crack_ratio = float(np.count_nonzero(crack_m)) / total
    leak_ratio = float(np.count_nonzero(leak_m)) / total
    leach_ratio = float(np.count_nonzero(leach_m)) / total

    gf = gray.astype(np.float32)
    m_loc = cv2.boxFilter(gf, -1, (15, 15))
    s_loc = np.sqrt(np.maximum(cv2.boxFilter(gf * gf, -1, (15, 15)) - m_loc * m_loc, 0.0))
    rough_p90 = float(np.percentile(s_loc, 90))
    std_val = float(np.std(gf))
    med_val = float(np.median(gf))
    bright_p98 = float(np.percentile(gf, 98))
    dark_p10 = float(np.percentile(gf, 10))
    rust_ratio = float(np.mean(((hsv[:, :, 0] < 22) | (hsv[:, :, 0] > 165)) & (hsv[:, :, 1] > 35) & (hsv[:, :, 2] > 30)))

    # 1) 重度混凝土剥落/露筋：超高全局反差 + 高局部粗糙度 + 锈蚀/空腔特征
    if (std_val > 65.0 and rough_p90 > 28.0) or (rough_p90 > 46.0 and std_val > 52.0):
        flags = ["RL-1"] if (std_val > 68.0 and (rust_ratio > 0.015 or dark_p10 < 40.0)) else []
        return "spalling", 0.66, flags

    # 2) 泛碱析钙：存在高亮度白色结晶峰（p98 > 195）且亮斑显著大于暗湿渍
    if bright_p98 >= 195.0 and leach_ratio >= 0.05 and (bright_p98 - med_val) > 65.0 and leach_ratio >= leak_ratio * 0.6:
        return "leaching", 0.68, []

    # 3) 渗漏水：连片大面积暗斑且表面相对平滑（低粗糙度）
    if leak_ratio >= 0.07 and rough_p90 < 22.0 and crack_ratio < 0.012:
        return "leakage", 0.63, []

    # 4) 裂缝：清晰的管状黑帽线状特征
    if crack_ratio >= 0.0025:
        return "crack", 0.69, []

    if leak_ratio >= 0.05 and rough_p90 < 24.0:
        return "leakage", 0.61, []

    return "normal", 0.70, []


class BaseDefectDetector(abc.ABC):
    """插件化隧道病害视觉检测器基类（支持未来热插拔替换专用分割模型如 MobileSAM）。"""

    mode_id: str = "base"
    mode_zh: str = "基础检测器"

    @abc.abstractmethod
    def detect(
        self,
        image_path: Path,
        *,
        photo_id: str,
        ring_id: int,
        block_id: str,
        mm_per_pixel: float | None,
        run_id: str | None = None,
    ) -> dict[str, Any]:
        raise NotImplementedError


class OpenCVOnlyDetector(BaseDefectDetector):
    """零训练 OpenCV 确定性图像分析降级检测器（零作弊，绝不读取外部类别提示，强制人工复核）。"""

    mode_id = "opencv_only"
    mode_zh = "视觉几何分割降级（需人工复核）"

    def detect(
        self,
        image_path: Path,
        *,
        photo_id: str,
        ring_id: int,
        block_id: str,
        mm_per_pixel: float | None,
        run_id: str | None = None,
    ) -> dict[str, Any]:
        img = cv2.imread(str(image_path), cv2.IMREAD_COLOR)
        if img is None:
            raise ValueError(f"无法解析图像：{image_path.name}")

        defect_type, base_conf, redline_flags = _heuristic_classify_from_pixels(img)
        leakage_state = 3 if defect_type == "leakage" else (2 if defect_type == "leaching" else None)
        confidence = min(base_conf, 0.62 if mm_per_pixel is None else 0.71)

        out_fname = f"{photo_id}_annotated.png"
        out_path = VISION_OUT_DIR / out_fname
        scale_tag = f"{mm_per_pixel:g}mm/px" if mm_per_pixel else "NO_SCALE"
        cv_res = _opencv_segment_and_annotate(
            image_path,
            out_path,
            defect_type,
            None,
            mm_per_pixel,
            f"{photo_id} {defect_type.upper()} [{scale_tag}]",
        )

        reasons: list[str] = ["当前处于纯几何分割降级模式，须由工程师人工复核"]
        if confidence < 0.75:
            reasons.append(f"识别置信度 {confidence:.2f} 低于 0.75 门禁阈值")
        if mm_per_pixel is None and defect_type != "normal":
            reasons.append("缺少物理标定比例尺，物理尺寸留空待标定")
        if redline_flags:
            reasons.append(f"疑似命中第 5.0.12 条安全红线（{', '.join(redline_flags)}）")

        return {
            "detector_mode": self.mode_id,
            "detector_mode_zh": self.mode_zh,
            "defect_type": defect_type,
            "defect_type_zh": DEFECT_ZH_MAP.get(defect_type, defect_type),
            "leakage_state": leakage_state,
            "bbox": cv_res["bbox"],
            "confidence": round(confidence, 3),
            "redline_flags": redline_flags,
            "visual_summary": (
                f"几何分割提取异常像素占比 {cv_res['pixel_stats']['area_ratio']*100:.2f}%，"
                + (
                    "因缺少物理比例尺未换算毫米尺寸，请人工标定确认。"
                    if mm_per_pixel is None
                    else f"骨架最大像素宽 {cv_res['pixel_stats']['max_width_px']:.1f} 像素，待人工复核入账。"
                )
            ),
            "pixel_stats": cv_res["pixel_stats"],
            "measurements": cv_res["measurements"],
            "annotated_filename": out_fname,
            "needs_confirm": True,
            "confirm_reasons": reasons,
        }


class LVLMOpenCVDetector(BaseDefectDetector):
    """多模态视觉大模型（语义 + 归一化 bbox + 置信度 + 5.0.12 红线）+ OpenCV 确定性测量双引擎。"""

    mode_id = "lvlm_opencv"
    mode_zh = "多模态视觉 + 几何标尺测量"

    def __init__(self, provider_manager: ProviderManager | None = None) -> None:
        self.provider_manager = provider_manager
        self.fallback = OpenCVOnlyDetector()

    def _call_lvlm(
        self,
        image_path: Path,
        *,
        img_w: int,
        img_h: int,
        ring_id: int,
        block_id: str,
        mm_per_pixel: float | None,
        run_id: str | None = None,
    ) -> dict[str, Any] | None:
        if not self.provider_manager or not self.provider_manager.has_configured_route("vision"):
            return None
        route = self.provider_manager.resolve_route("vision")
        model_lower = str(route.get("model", "")).lower()
        if any(k in model_lower for k in ("deepseek-chat", "deepseek-reasoner", "deepseek-coder")):
            return None

        raw_bytes = image_path.read_bytes()
        b64 = base64.b64encode(raw_bytes).decode("ascii")
        ext = image_path.suffix.lower().lstrip(".")
        mime = "image/jpeg" if ext in ("jpg", "jpeg") else "image/png"

        prompt = (
            "你是盾构隧道结构病害视觉巡检专家，依据《T/CECS 788-2020》识别输入隧道照片。\n"
            f"图像分辨率：{img_w}×{img_h}；位置：第 {ring_id} 环 {block_id} 块；像元比例尺：{'未标定' if mm_per_pixel is None else f'{mm_per_pixel} mm/pixel'}。\n"
            "注意核查第 5.0.12 条安全红线：拱部混凝土大块剥离/露筋（RL-1）、连续线漏侵限（RL-2）、嵌缝悬垂>20cm（RL-3）、涌水涌砂（RL-4）、螺栓断裂（RL-5）、通道失稳（RL-6）。\n"
            "注意准确区分正常的预制管片拼缝、螺栓盒、电缆管线、消防管道与光照暗影，切勿将正常构件或管线暗影误判为真实渗漏水或裂缝；若画面中无明显结构病害请返回 defect_type=\"normal\"。\n"
            "请严格只输出一个 JSON 对象，bbox 使用 [0..1000] 归一化整数坐标 [x1,y1,x2,y2]：\n"
            '{"defect_type":"crack|leakage|spalling|leaching|normal",'
            '"leakage_state":null或1到5整数,'
            '"bbox":[x1,y1,x2,y2],'
            '"redline_flags":["RL-1"等，无则为空数组],'
            '"confidence":0.0到1.0浮点数,'
            '"visual_summary":"30字内中文工程描述"}'
        )
        messages = [
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": prompt},
                    {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{b64}"}},
                ],
            }
        ]
        try:
            res = self.provider_manager.chat_completion(
                "vision",
                messages,
                run_id=run_id,
                round_num=0,
                temperature=0.0,
                max_tokens=1536,
                timeout_s=25.0,
                max_retries=1,
                response_format={"type": "json_object"},
            )
            return _extract_json_block(res["content"])
        except ProviderCallError:
            return None

    def detect(
        self,
        image_path: Path,
        *,
        photo_id: str,
        ring_id: int,
        block_id: str,
        mm_per_pixel: float | None,
        run_id: str | None = None,
    ) -> dict[str, Any]:
        img = cv2.imread(str(image_path), cv2.IMREAD_COLOR)
        if img is None:
            raise ValueError(f"无法解析图像：{image_path.name}")
        img_h, img_w = img.shape[:2]

        lvlm_json = self._call_lvlm(
            image_path,
            img_w=img_w,
            img_h=img_h,
            ring_id=ring_id,
            block_id=block_id,
            mm_per_pixel=mm_per_pixel,
            run_id=run_id,
        )
        if not lvlm_json:
            return self.fallback.detect(
                image_path,
                photo_id=photo_id,
                ring_id=ring_id,
                block_id=block_id,
                mm_per_pixel=mm_per_pixel,
                run_id=run_id,
            )

        defect_type = str(lvlm_json.get("defect_type") or "crack").strip().lower()
        if defect_type not in DEFECT_ZH_MAP:
            defect_type = "crack"
        raw_conf = lvlm_json.get("confidence", 0.7)
        try:
            confidence = max(0.0, min(1.0, float(raw_conf)))
        except (TypeError, ValueError):
            confidence = 0.7

        leakage_state = lvlm_json.get("leakage_state")
        if leakage_state is not None:
            try:
                leakage_state = max(1, min(5, int(leakage_state)))
            except (TypeError, ValueError):
                leakage_state = None
        elif defect_type == "leakage":
            leakage_state = 3

        raw_flags = lvlm_json.get("redline_flags") or []
        redline_flags = [str(f).strip() for f in raw_flags if str(f).strip()]

        bbox = _normalize_bbox(lvlm_json.get("bbox"), img_w, img_h)
        visual_summary = str(lvlm_json.get("visual_summary") or "多模态视觉模型已完成病害语义定位与区域分割。")

        out_fname = f"{photo_id}_annotated.png"
        out_path = VISION_OUT_DIR / out_fname
        scale_tag = f"{mm_per_pixel:g}mm/px" if mm_per_pixel else "NO_SCALE"
        cv_res = _opencv_segment_and_annotate(
            image_path,
            out_path,
            defect_type,
            bbox,
            mm_per_pixel,
            f"{photo_id} {defect_type.upper()} {confidence:.2f} [{scale_tag}]",
        )

        reasons: list[str] = []
        if confidence < 0.75:
            reasons.append(f"识别置信度 {confidence:.2f} 低于 0.75 门禁阈值")
        if mm_per_pixel is None and defect_type != "normal":
            reasons.append("缺少物理标定比例尺，禁止编造毫米尺寸")
        if redline_flags:
            reasons.append(f"疑似命中第 5.0.12 条安全红线（{', '.join(redline_flags)}）")

        return {
            "detector_mode": self.mode_id,
            "detector_mode_zh": self.mode_zh,
            "defect_type": defect_type,
            "defect_type_zh": DEFECT_ZH_MAP.get(defect_type, defect_type),
            "leakage_state": leakage_state,
            "bbox": cv_res["bbox"],
            "confidence": round(confidence, 3),
            "redline_flags": redline_flags,
            "visual_summary": visual_summary,
            "pixel_stats": cv_res["pixel_stats"],
            "measurements": cv_res["measurements"],
            "annotated_filename": out_fname,
            "needs_confirm": len(reasons) > 0,
            "confirm_reasons": reasons,
        }


class VisionService:
    """管理精选照片与上传照片的视觉分析缓存、磁盘持久化与人工确认门禁对象。"""

    def __init__(self, provider_manager: ProviderManager | None = None, detector: BaseDefectDetector | None = None) -> None:
        self.provider_manager = provider_manager
        self.detector: BaseDefectDetector = detector or LVLMOpenCVDetector(provider_manager)
        VISION_OUT_DIR.mkdir(parents=True, exist_ok=True)
        self._items: dict[str, dict[str, Any]] = {}
        self._demo_map: dict[str, dict[str, Any]] = {p["photo_id"]: p for p in load_demo_manifest()}
        self._load_persisted_uploads()

    def _load_persisted_uploads(self) -> None:
        if not UPLOADS_INDEX_PATH.is_file():
            return
        try:
            data = json.loads(UPLOADS_INDEX_PATH.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                for pid, item in data.items():
                    if isinstance(item, dict) and str(pid).startswith("U"):
                        self._items[str(pid)] = item
        except Exception:
            pass

    def _save_persisted_uploads(self) -> None:
        uploads = {pid: item for pid, item in self._items.items() if str(pid).startswith("U")}
        try:
            UPLOADS_INDEX_PATH.write_text(json.dumps(uploads, ensure_ascii=False, indent=2), encoding="utf-8")
        except Exception:
            pass

    def list_demo_photos(self) -> list[dict[str, Any]]:
        return load_demo_manifest()

    def get_analyzed(self, photo_id: str) -> dict[str, Any] | None:
        return self._items.get(photo_id)

    def analyze_demo_photo(
        self,
        demo_photo_id: str,
        *,
        ring_id: int | None = None,
        block_id: str | None = None,
        mm_per_pixel: float | None = ...,  # type: ignore[assignment]
        run_id: str | None = None,
        use_lvlm: bool = True,
    ) -> dict[str, Any]:
        meta = self._demo_map.get(demo_photo_id)
        if not meta:
            raise KeyError(f"未找到精选实拍照片：{demo_photo_id}")
        img_path = DEMO_RAW_DIR / meta["filename"]
        if not img_path.is_file():
            raise FileNotFoundError(f"实拍照片文件缺失：{meta['filename']}")

        eff_ring = int(ring_id if ring_id is not None else meta["demo_ring_id"])
        eff_block = str(block_id or meta["segment_code"] or "B1")
        eff_scale = meta["mm_per_pixel"] if mm_per_pixel is ... else mm_per_pixel
        if eff_scale is not None and float(eff_scale) <= 0:
            raise ValueError("物理标定比例尺必须为大于 0 的正数")

        detector = self.detector if use_lvlm else OpenCVOnlyDetector()
        res = detector.detect(
            img_path,
            photo_id=demo_photo_id,
            ring_id=eff_ring,
            block_id=eff_block,
            mm_per_pixel=eff_scale,
            run_id=run_id,
        )
        img_sha = hashlib.sha256(img_path.read_bytes()).hexdigest()
        item = {
            "photo_id": demo_photo_id,
            "title_zh": meta["title_zh"],
            "image_sha256": img_sha,
            "ring_id": eff_ring,
            "block_id": eff_block,
            "mm_per_pixel": eff_scale,
            "raw_url": meta["raw_url"],
            "annotated_url": f"/api/vision/annotated/{res['annotated_filename']}",
            "detector_mode": res["detector_mode"],
            "detector_mode_zh": res["detector_mode_zh"],
            "defect_type": res["defect_type"],
            "defect_type_zh": res["defect_type_zh"],
            "leakage_state": res["leakage_state"],
            "bbox": res["bbox"],
            "confidence": res["confidence"],
            "redline_flags": res["redline_flags"],
            "visual_summary": res["visual_summary"],
            "pixel_stats": res["pixel_stats"],
            "measurements": res["measurements"],
            "needs_confirm": bool(res["needs_confirm"]),
            "confirm_reasons": list(res["confirm_reasons"]),
            "status": "PENDING_CONFIRM" if res["needs_confirm"] else "AUTO_ACCEPTED",
        }
        self._items[demo_photo_id] = item
        return item

    def analyze_upload(
        self,
        filename: str,
        content: bytes,
        *,
        ring_id: int,
        block_id: str = "B1",
        mm_per_pixel: float | None = None,
        run_id: str | None = None,
        use_lvlm: bool = True,
        auto_accept: bool = False,
    ) -> dict[str, Any]:
        if not content:
            raise ValueError("上传图像为空")
        if len(content) > MAX_IMAGE_BYTES:
            raise ValueError("单张图像大小不能超过 10MB")
        if mm_per_pixel is not None and float(mm_per_pixel) <= 0:
            raise ValueError("物理标定比例尺必须为大于 0 的正数")
        ext = Path(filename or "photo.png").suffix.lower()
        if ext not in ALLOWED_IMAGE_EXTS:
            raise ValueError("仅支持 JPG/PNG/WEBP 格式隧道病害照片")

        photo_id = f"U{uuid.uuid4().hex[:6].upper()}"
        raw_fname = f"{photo_id}_raw{ext}"
        raw_path = VISION_OUT_DIR / raw_fname
        raw_path.write_bytes(content)

        detector = self.detector if use_lvlm else OpenCVOnlyDetector()
        res = detector.detect(
            raw_path,
            photo_id=photo_id,
            ring_id=int(ring_id),
            block_id=str(block_id or "B1"),
            mm_per_pixel=mm_per_pixel,
            run_id=run_id,
        )
        img_sha = hashlib.sha256(content).hexdigest()
        confirm_reasons = list(res["confirm_reasons"])
        needs_confirm = False if auto_accept else bool(res["needs_confirm"])
        status = "AUTO_ACCEPTED" if auto_accept else ("PENDING_CONFIRM" if needs_confirm else "AUTO_ACCEPTED")
        review_notes = "；".join(str(r) for r in confirm_reasons) if (auto_accept and confirm_reasons) else ""
        item = {
            "photo_id": photo_id,
            "title_zh": Path(filename or photo_id).stem,
            "image_sha256": img_sha,
            "ring_id": int(ring_id),
            "block_id": str(block_id or "B1"),
            "mm_per_pixel": mm_per_pixel,
            "raw_url": f"/api/vision/annotated/{raw_fname}",
            "annotated_url": f"/api/vision/annotated/{res['annotated_filename']}",
            "detector_mode": res["detector_mode"],
            "detector_mode_zh": res["detector_mode_zh"],
            "defect_type": res["defect_type"],
            "defect_type_zh": res["defect_type_zh"],
            "leakage_state": res["leakage_state"],
            "bbox": res["bbox"],
            "confidence": res["confidence"],
            "redline_flags": res["redline_flags"],
            "visual_summary": res["visual_summary"],
            "pixel_stats": res["pixel_stats"],
            "measurements": res["measurements"],
            "needs_confirm": needs_confirm,
            "confirm_reasons": confirm_reasons,
            "review_notes": review_notes,
            "status": status,
        }
        self._items[photo_id] = item
        self._save_persisted_uploads()
        return item

    def resolve_photo_list(self, photo_ids: list[str], *, use_lvlm: bool = True) -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = []
        for pid in photo_ids:
            if pid in self._items:
                copy_item = json.loads(json.dumps(self._items[pid], ensure_ascii=False))
                copy_item["status"] = "PENDING_CONFIRM" if copy_item.get("needs_confirm") else "AUTO_ACCEPTED"
                out.append(copy_item)
            elif pid in self._demo_map:
                out.append(self.analyze_demo_photo(pid, use_lvlm=use_lvlm))
        return out
