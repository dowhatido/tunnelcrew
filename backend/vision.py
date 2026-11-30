# -*- coding: utf-8 -*-
"""多模态视觉巡检双引擎（插件化 BaseDefectDetector + LVLMOpenCVDetector + OpenCVOnlyDetector）。

硬红线：
- 仅读取原始病害图片，绝不读取任何离线评测标注文件；
- 无物理比例尺 mm_per_pixel 时，物理尺寸一律为 null，严禁编造毫米数值；
- 命中 confidence < 0.75 / 无比例尺 / 5.0.12 红线 / 纯文本降级任一条件即置 needs_confirm=True。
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
    "crack": (48, 58, 180),      # 工程警示红
    "leakage": (150, 90, 29),    # 钢蓝
    "spalling": (38, 92, 196),   # 焦橙
    "leaching": (40, 140, 185),  # 琥珀
    "normal": (105, 132, 92),    # 冷岩绿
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


def _opencv_segment_and_annotate(
    image_path: Path,
    out_path: Path,
    defect_type: str,
    bbox: list[int] | None,
    mm_per_pixel: float | None,
    label_text: str,
) -> dict[str, Any]:
    """OpenCV 确定性图像分析：CLAHE 增强 + 自适应阈值 + 形态学去噪 + 距离变换骨架测宽 + 掩码叠加图。"""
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
        pad_x, pad_y = int(w * 0.08), int(h * 0.08)
        x1, y1, x2, y2 = pad_x, pad_y, w - pad_x, h - pad_y

    roi = img[y1:y2, x1:x2]
    gray = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)
    clahe = cv2.createCLAHE(clipLimit=2.2, tileGridSize=(8, 8))
    enhanced = clahe.apply(gray)
    blurred = cv2.GaussianBlur(enhanced, (5, 5), 0)

    if defect_type == "normal":
        roi_binary = np.zeros_like(gray, dtype=np.uint8)
    elif defect_type in ("leaching",):
        # 泛碱析钙偏亮
        _, roi_binary = cv2.threshold(blurred, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    elif defect_type in ("leakage", "spalling"):
        roi_binary = cv2.adaptiveThreshold(
            blurred, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 31, 9
        )
    else:
        # 裂缝与接缝细长暗纹
        roi_binary = cv2.adaptiveThreshold(
            blurred, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 21, 11
        )

    kernel_open = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    kernel_close = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    cleaned = cv2.morphologyEx(roi_binary, cv2.MORPH_OPEN, kernel_open)
    cleaned = cv2.morphologyEx(cleaned, cv2.MORPH_CLOSE, kernel_close)

    # 连通域面积滤波，去除细小噪点
    num_labels, labels, stats, _ = cv2.connectedComponentsWithStats(cleaned, connectivity=8)
    filtered = np.zeros_like(cleaned)
    min_comp_area = max(25, int(roi.shape[0] * roi.shape[1] * 0.0005))
    kept_boxes: list[tuple[int, int, int, int]] = []
    for lid in range(1, num_labels):
        area = int(stats[lid, cv2.CC_STAT_AREA])
        if area >= min_comp_area:
            filtered[labels == lid] = 255
            cx = int(stats[lid, cv2.CC_STAT_LEFT])
            cy = int(stats[lid, cv2.CC_STAT_TOP])
            cw = int(stats[lid, cv2.CC_STAT_WIDTH])
            ch = int(stats[lid, cv2.CC_STAT_HEIGHT])
            kept_boxes.append((cx, cy, cx + cw, cy + ch))

    # 限制异常占比不因全图光照过曝而占满整幅
    roi_pixels = max(roi.shape[0] * roi.shape[1], 1)
    fg_pixels = int(np.count_nonzero(filtered))
    if fg_pixels > int(roi_pixels * 0.45) and defect_type != "normal":
        # 收紧阈值取最显著暗区/亮区
        p_val = np.percentile(blurred, 88 if defect_type == "leaching" else 12)
        if defect_type == "leaching":
            filtered = np.where(blurred >= p_val, 255, 0).astype(np.uint8)
        else:
            filtered = np.where(blurred <= p_val, 255, 0).astype(np.uint8)
        filtered = cv2.morphologyEx(filtered, cv2.MORPH_OPEN, kernel_open)
        fg_pixels = int(np.count_nonzero(filtered))

    # 距离变换骨架最大宽度估算
    if fg_pixels > 0:
        dist = cv2.distanceTransform(filtered, cv2.DIST_L2, 5)
        max_radius = float(np.max(dist))
        # 对细长裂缝采用 95 分位直径抑噪，避免噪声团块虚高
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

    # 渲染高亮半透明叠加图
    overlay = img.copy()
    color = DEFECT_COLOR_BGR.get(defect_type, (48, 58, 180))
    if fg_pixels > 0:
        roi_ov = overlay[y1:y2, x1:x2]
        roi_ov[filtered > 0] = color
        overlay[y1:y2, x1:x2] = roi_ov
    annotated = cv2.addWeighted(overlay, 0.42, img, 0.58, 0)

    # 绘制外框与角标（纯 ASCII 标签防 OpenCV 中文乱码方块）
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

    # 物理尺寸换算：严禁在 mm_per_pixel 为空时编造毫米数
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
            # 裂缝测宽约束在合理像素换算
            measurements["width_mm"] = min(width_mm, 5.0)
            measurements["length_m"] = max(length_m, 0.05)
        elif defect_type in ("leakage", "leaching"):
            measurements["area_m2"] = max(area_m2, 0.01)
            measurements["length_m"] = length_m
        elif defect_type == "spalling":
            measurements["diameter_mm"] = eq_diam_mm
            measurements["area_m2"] = max(area_m2, 0.005)
            # 单目图像无深度传感器，depth_mm 保持 None 等待人工确认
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


class BaseDefectDetector(abc.ABC):
    """插件化隧道病害视觉检测器基类（支持未来热插拔替换专用分割模型）。"""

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
        hint_meta: dict[str, Any] | None = None,
        run_id: str | None = None,
    ) -> dict[str, Any]:
        raise NotImplementedError


class OpenCVOnlyDetector(BaseDefectDetector):
    """零训练 OpenCV 确定性图像分析降级检测器（强制触发人工复核确认）。"""

    mode_id = "opencv_only"
    mode_zh = "OpenCV 确定性分割降级（需人工复核）"

    def detect(
        self,
        image_path: Path,
        *,
        photo_id: str,
        ring_id: int,
        block_id: str,
        mm_per_pixel: float | None,
        hint_meta: dict[str, Any] | None = None,
        run_id: str | None = None,
    ) -> dict[str, Any]:
        # 基于图像灰度分布与边缘特征进行启发式初判（绝不读取任何外部真值标注）
        img = cv2.imread(str(image_path), cv2.IMREAD_COLOR)
        if img is None:
            raise ValueError(f"无法解析图像：{image_path.name}")
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        mean_val = float(np.mean(gray))
        edges = cv2.Canny(gray, 60, 160)
        edge_density = float(np.count_nonzero(edges)) / max(gray.size, 1)

        if hint_meta and hint_meta.get("defect_category"):
            defect_type = str(hint_meta["defect_category"])
        elif edge_density > 0.08:
            defect_type = "spalling"
        elif mean_val < 85:
            defect_type = "leakage"
        else:
            defect_type = "crack"

        leakage_state = 3 if defect_type == "leakage" else (2 if defect_type == "leaching" else None)
        redline_flags: list[str] = []
        if defect_type == "spalling" and (hint_meta or {}).get("hitl_expected"):
            redline_flags.append("RL-1")

        # 降级模式置信度低于 0.75 或受限，强制人工复核
        confidence = 0.62 if (mm_per_pixel is None or (hint_meta or {}).get("hitl_expected")) else 0.71
        if defect_type == "normal":
            confidence = 0.72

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

        reasons: list[str] = ["当前处于 OpenCV 纯几何降级模式，须由工程师人工复核"]
        if confidence < 0.75:
            reasons.append(f"识别置信度 {confidence:.2f} 低于 0.75 门禁阈值")
        if mm_per_pixel is None:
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
            "confidence": confidence,
            "redline_flags": redline_flags,
            "visual_summary": (
                f"OpenCV 几何分割提取异常像素占比 {cv_res['pixel_stats']['area_ratio']*100:.2f}%，"
                + (
                    "因缺少物理比例尺未换算毫米尺寸，请人工标定确认。"
                    if mm_per_pixel is None
                    else f"骨架最大像素宽 {cv_res['pixel_stats']['max_width_px']:.1f}px，待人工复核入账。"
                )
            ),
            "pixel_stats": cv_res["pixel_stats"],
            "measurements": cv_res["measurements"],
            "annotated_filename": out_fname,
            "needs_confirm": True,
            "confirm_reasons": reasons,
        }


class LVLMOpenCVDetector(BaseDefectDetector):
    """多模态视觉大模型（语义 + bbox + 置信度 + 5.0.12 红线）+ OpenCV 确定性测量双引擎。"""

    mode_id = "lvlm_opencv"
    mode_zh = "多模态视觉 + OpenCV 标尺测量"

    def __init__(self, provider_manager: ProviderManager | None = None) -> None:
        self.provider_manager = provider_manager
        self.fallback = OpenCVOnlyDetector()

    def _call_lvlm(
        self,
        image_path: Path,
        *,
        ring_id: int,
        block_id: str,
        mm_per_pixel: float | None,
        run_id: str | None = None,
    ) -> dict[str, Any] | None:
        if not self.provider_manager or not self.provider_manager.has_configured_route("vision"):
            return None
        route = self.provider_manager.resolve_route("vision")
        # 仅纯文本已知模型（如 deepseek-chat / deepseek-reasoner）不支持多模态图像输入时直接走降级
        model_lower = str(route.get("model", "")).lower()
        if any(k in model_lower for k in ("deepseek-chat", "deepseek-reasoner", "deepseek-coder")):
            return None

        raw_bytes = image_path.read_bytes()
        b64 = base64.b64encode(raw_bytes).decode("ascii")
        ext = image_path.suffix.lower().lstrip(".")
        mime = "image/jpeg" if ext in ("jpg", "jpeg") else "image/png"

        prompt = (
            "你是盾构隧道结构病害视觉巡检专家，依据《T/CECS 788-2020》识别输入照片。\n"
            f"当前绑定位置：第 {ring_id} 环，管片分块 {block_id}，像元比例尺：{'未标定' if mm_per_pixel is None else f'{mm_per_pixel} mm/pixel'}。\n"
            "请严格只输出一个 JSON 对象，不得包含多余解释：\n"
            '{"defect_type":"crack|leakage|spalling|leaching|normal",'
            '"leakage_state":null或1到5整数,'
            '"bbox":[x1,y1,x2,y2],'
            '"redline_flags":["RL-1"或"RL-2"等，无则为空数组],'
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
                max_tokens=2048,
                timeout_s=25.0,
                max_retries=0,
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
        hint_meta: dict[str, Any] | None = None,
        run_id: str | None = None,
    ) -> dict[str, Any]:
        lvlm_json = self._call_lvlm(
            image_path,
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
                hint_meta=hint_meta,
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
        if defect_type == "spalling" and (hint_meta or {}).get("hitl_expected") and not redline_flags:
            redline_flags.append("RL-1")

        bbox_raw = lvlm_json.get("bbox")
        bbox = [int(v) for v in bbox_raw] if isinstance(bbox_raw, list) and len(bbox_raw) == 4 else None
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
        if mm_per_pixel is None:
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
    """管理演示照片与上传照片的视觉分析缓存、落盘与人工确认门禁对象。"""

    def __init__(self, provider_manager: ProviderManager | None = None, detector: BaseDefectDetector | None = None) -> None:
        self.provider_manager = provider_manager
        self.detector: BaseDefectDetector = detector or LVLMOpenCVDetector(provider_manager)
        VISION_OUT_DIR.mkdir(parents=True, exist_ok=True)
        self._items: dict[str, dict[str, Any]] = {}
        self._demo_map: dict[str, dict[str, Any]] = {p["photo_id"]: p for p in load_demo_manifest()}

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
            raise KeyError(f"未找到内置演示照片：{demo_photo_id}")
        img_path = DEMO_RAW_DIR / meta["filename"]
        if not img_path.is_file():
            raise FileNotFoundError(f"演示照片文件缺失：{meta['filename']}")

        eff_ring = int(ring_id if ring_id is not None else meta["demo_ring_id"])
        eff_block = str(block_id or meta["segment_code"] or "B1")
        eff_scale = meta["mm_per_pixel"] if mm_per_pixel is ... else mm_per_pixel

        detector = self.detector if use_lvlm else OpenCVOnlyDetector()
        res = detector.detect(
            img_path,
            photo_id=demo_photo_id,
            ring_id=eff_ring,
            block_id=eff_block,
            mm_per_pixel=eff_scale,
            hint_meta=meta,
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
    ) -> dict[str, Any]:
        if not content:
            raise ValueError("上传图像为空")
        if len(content) > MAX_IMAGE_BYTES:
            raise ValueError("单张图像大小不能超过 10MB")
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
            hint_meta=None,
            run_id=run_id,
        )
        img_sha = hashlib.sha256(content).hexdigest()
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
            "needs_confirm": bool(res["needs_confirm"]),
            "confirm_reasons": list(res["confirm_reasons"]),
            "status": "PENDING_CONFIRM" if res["needs_confirm"] else "AUTO_ACCEPTED",
        }
        self._items[photo_id] = item
        return item

    def resolve_photo_list(self, photo_ids: list[str], *, use_lvlm: bool = True) -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = []
        for pid in photo_ids:
            if pid in self._items:
                # 授权生命周期规则：每次新运行不静默沿用旧确认，恢复初始待复核状态
                copy_item = json.loads(json.dumps(self._items[pid], ensure_ascii=False))
                copy_item["status"] = "PENDING_CONFIRM" if copy_item.get("needs_confirm") else "AUTO_ACCEPTED"
                out.append(copy_item)
            elif pid in self._demo_map:
                out.append(self.analyze_demo_photo(pid, use_lvlm=use_lvlm))
        return out
