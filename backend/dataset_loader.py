# -*- coding: utf-8 -*-
"""多源数据接入、黄金算例加载、0/空值区分与物理量纲守卫（E-104 / E-201）。"""

from __future__ import annotations

import csv
import hashlib
import io
import json
import math
import uuid
import zipfile
from pathlib import Path
from typing import Any

import openpyxl

from backend.storage import PROJECT_ROOT

DATASETS_DIR = PROJECT_ROOT / "data" / "datasets"
UPLOADED_DIR = PROJECT_ROOT / "data" / "uploads"

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB
MAX_XLSX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024  # 50 MB 防压缩炸弹

REQUIRED_COLUMNS = ("ring_id", "defect_type")
MEASUREMENT_COLUMNS = (
    "width_mm",
    "depth_mm",
    "length_m",
    "area_m2",
    "diameter_mm",
    "convergence_val",
    "opening_mm",
    "dislocation_mm",
    "leakage_state",
)
KNOWN_DEFECT_TYPES = frozenset(
    {
        "convergence", "收敛变形", "横向收敛",
        "crack", "裂缝",
        "leakage", "渗漏水", "渗水",
        "spalling", "剥落", "剥落剥离", "剥落与露筋", "压溃",
        "ring_opening", "环缝张开",
        "longitudinal_opening", "纵缝张开",
        "dislocation", "错台", "接缝错台",
        "leaching", "泛碱", "泛碱析钙",
        "normal", "无病害", "正常",
    }
)
BUILTIN_IDS = ("case1_cecs81", "case2_shanghai582", "case3_boundary_redline")
PHOTO_ONLY_DATASET_ID = "photo_only_clean"


def build_photo_only_dataset() -> dict[str, Any]:
    """纯净无历史病害的 20 环标准盾构区段，专供「仅上传现场照片」独立诊断，绝不混入国标例题旧病害。"""
    all_rings = list(range(1, 21))
    canonical_payload = {
        "dataset_id": PHOTO_ONLY_DATASET_ID,
        "name": "现场实拍影像独立评估",
        "outer_diameter_mm": 6200.0,
        "inner_diameter_mm": 5500.0,
        "ring_width_mm": 1200.0,
        "joint_type": "staggered",
        "all_rings": all_rings,
        "records": [],
        "summary_metrics": None,
    }
    canonical_bytes = json.dumps(canonical_payload, sort_keys=True, ensure_ascii=False).encode("utf-8")
    input_sha256 = hashlib.sha256(canonical_bytes).hexdigest()
    summary = {
        "dataset_id": PHOTO_ONLY_DATASET_ID,
        "name": "现场实拍影像独立评估",
        "description": "纯净标准盾构隧道区段（无历史病害记录），仅依据本次上传的现场病害照片执行视觉测宽、定级与三维定位。",
        "source": "用户现场实拍影像",
        "is_builtin": True,
        "ring_count": len(all_rings),
        "ring_min": all_rings[0],
        "ring_max": all_rings[-1],
        "all_rings": all_rings,
        "record_count": 0,
        "outer_diameter_mm": 6200.0,
        "ring_width_mm": 1200.0,
        "joint_type": "staggered",
        "input_sha256": input_sha256,
        "has_summary_metrics": False,
        "zero_value_count": 0,
        "null_value_count": 0,
        "missing_rate": 0.0,
        "unknown_defect_count": 0,
        "unknown_defects": [],
        "warnings": [],
    }
    return {"summary": summary, "payload": canonical_payload}


class DatasetValidationError(ValueError):
    """数据接入校验异常（携带标准错误码 E-104 / E-201 与详细错误行）。"""

    def __init__(self, error_code: str, message: str, errors: list[dict[str, Any]] | None = None) -> None:
        super().__init__(message)
        self.error_code = error_code
        self.message = message
        self.errors = errors or []


def _parse_float_cell(raw: Any, row_no: int, col: str) -> float | None:
    if raw is None:
        return None
    s = str(raw).strip()
    if s == "" or s.lower() in ("null", "none", "na", "n/a", "-"):
        return None
    try:
        val = float(s)
    except ValueError:
        raise DatasetValidationError(
            "E-104",
            f"第 {row_no} 行列 {col} 存在无法解析的非数值：{s!r}",
            [{"row": row_no, "column": col, "value": s, "reason": "非数值"}],
        )
    if not math.isfinite(val):
        raise DatasetValidationError(
            "E-104",
            f"第 {row_no} 行列 {col} 含非法非有限数值（NaN/Inf）",
            [{"row": row_no, "column": col, "value": s, "reason": "NaN/Inf"}],
        )
    if val < 0:
        raise DatasetValidationError(
            "E-201",
            f"第 {row_no} 行列 {col} 存在负物理量（{val}），已拦截",
            [{"row": row_no, "column": col, "value": val, "reason": "负物理量"}],
        )
    return val


def _parse_int_cell(raw: Any, row_no: int, col: str) -> int | None:
    f = _parse_float_cell(raw, row_no, col)
    if f is None:
        return None
    return int(round(f))


def _decode_csv_bytes(data: bytes) -> str:
    for enc in ("utf-8-sig", "utf-8", "gb18030", "gbk"):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    raise DatasetValidationError("E-104", "CSV 文件编码无法识别（仅支持 UTF-8 或 GBK）")


def _read_xlsx_rows(data: bytes) -> tuple[list[str], list[dict[str, Any]]]:
    bio = io.BytesIO(data)
    try:
        with zipfile.ZipFile(bio) as zf:
            total_uncompressed = sum(info.file_size for info in zf.infolist())
            if total_uncompressed > MAX_XLSX_UNCOMPRESSED_BYTES:
                raise DatasetValidationError(
                    "E-104",
                    f"XLSX 解压体积超出 50MB 安全上限（{total_uncompressed // (1024*1024)} MB），疑似压缩炸弹已拦截",
                )
    except zipfile.BadZipFile:
        raise DatasetValidationError("E-104", "上传的 XLSX 文件结构损坏或并非有效工作簿")

    bio.seek(0)
    wb = openpyxl.load_workbook(bio, read_only=True, data_only=True)
    ws = wb.active
    rows_iter = ws.iter_rows(values_only=True)
    try:
        raw_headers = next(rows_iter)
    except StopIteration:
        raise DatasetValidationError("E-104", "上传的工作表为空")
    headers = [str(h).strip() if h is not None else "" for h in raw_headers]
    rows: list[dict[str, Any]] = []
    for raw_row in rows_iter:
        if all(cell is None or str(cell).strip() == "" for cell in raw_row):
            continue
        item = {}
        for idx, h in enumerate(headers):
            if h:
                item[h] = raw_row[idx] if idx < len(raw_row) else None
        rows.append(item)
    wb.close()
    return [h for h in headers if h], rows


def _read_csv_rows(data: bytes) -> tuple[list[str], list[dict[str, Any]]]:
    text = _decode_csv_bytes(data)
    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        raise DatasetValidationError("E-104", "CSV 缺少表头行")
    headers = [str(h).strip() for h in reader.fieldnames if h is not None and str(h).strip()]
    rows = []
    for raw in reader:
        cleaned = {str(k).strip(): v for k, v in raw.items() if k is not None and str(k).strip()}
        if all(v is None or str(v).strip() == "" for v in cleaned.values()):
            continue
        rows.append(cleaned)
    return headers, rows


def parse_and_validate_rows(
    headers: list[str],
    raw_rows: list[dict[str, Any]],
    *,
    dataset_id: str,
    name: str,
    description: str = "",
    source: str = "用户上传",
    is_builtin: bool = False,
    outer_diameter_mm: float = 6200.0,
    inner_diameter_mm: float = 5500.0,
    ring_width_mm: float = 1200.0,
    joint_type: str = "staggered",
    summary_metrics: dict[str, Any] | None = None,
    strict_unit_guard: bool = True,
) -> dict[str, Any]:
    """统一校验表头、区分 0 与 null、执行物理量纲守卫并输出标准 payload + 摘要。"""
    header_set = set(headers)
    missing_cols = [c for c in REQUIRED_COLUMNS if c not in header_set]
    if missing_cols:
        raise DatasetValidationError(
            "E-104",
            f"数据表缺少必选监测列：{', '.join(missing_cols)}",
            [{"column": c, "reason": "缺少必选列"} for c in missing_cols],
        )
    if not any(c in header_set for c in MEASUREMENT_COLUMNS):
        raise DatasetValidationError(
            "E-104",
            "数据表缺少核心监测物理量列（需至少包含裂缝宽度、收敛、渗漏状态或接缝监测列之一）",
            [{"column": "measurement_columns", "reason": "缺少监测物理量列"}],
        )
    if not raw_rows:
        raise DatasetValidationError("E-104", "数据表无有效检测数据行")

    records: list[dict[str, Any]] = []
    all_rings: set[int] = set()
    zero_count = 0
    null_count = 0
    expected_measurement_slots = 0
    unknown_defects: list[dict[str, Any]] = []
    warnings: list[str] = []
    unit_errors: list[dict[str, Any]] = []

    for idx, raw in enumerate(raw_rows, start=2):
        rid = _parse_int_cell(raw.get("ring_id"), idx, "ring_id")
        if rid is None:
            raise DatasetValidationError(
                "E-104",
                f"第 {idx} 行缺少环号 ring_id",
                [{"row": idx, "column": "ring_id", "reason": "空值"}],
            )
        dtype = str(raw.get("defect_type") or "").strip()
        if not dtype:
            raise DatasetValidationError(
                "E-104",
                f"第 {idx} 行缺少病害类型 defect_type",
                [{"row": idx, "column": "defect_type", "reason": "空值"}],
            )
        all_rings.add(rid)
        if dtype.lower() not in KNOWN_DEFECT_TYPES:
            unknown_defects.append({"row": idx, "ring_id": rid, "defect_type": dtype})

        width_mm = _parse_float_cell(raw.get("width_mm"), idx, "width_mm")
        depth_mm = _parse_float_cell(raw.get("depth_mm"), idx, "depth_mm")
        length_m = _parse_float_cell(raw.get("length_m"), idx, "length_m")
        area_m2 = _parse_float_cell(raw.get("area_m2"), idx, "area_m2")
        diameter_mm = _parse_float_cell(raw.get("diameter_mm"), idx, "diameter_mm")
        conv_val = _parse_float_cell(raw.get("convergence_val"), idx, "convergence_val")
        conv_unit = str(raw.get("convergence_unit") or "permille_D").strip() or "permille_D"
        opening_mm = _parse_float_cell(raw.get("opening_mm"), idx, "opening_mm")
        dislocation_mm = _parse_float_cell(raw.get("dislocation_mm"), idx, "dislocation_mm")
        leakage_state = _parse_int_cell(raw.get("leakage_state"), idx, "leakage_state")
        explicit_grade = _parse_int_cell(raw.get("explicit_grade"), idx, "explicit_grade")

        # 统计 0（已检无病害）与 null（缺失未检）
        dl = dtype.lower()
        primary_val: Any = None
        if dl in ("crack", "裂缝"):
            expected_measurement_slots += 1
            primary_val = width_mm
        elif dl in ("convergence", "收敛变形", "横向收敛"):
            expected_measurement_slots += 1
            primary_val = conv_val
        elif dl in ("leakage", "渗漏水", "渗水"):
            expected_measurement_slots += 1
            primary_val = leakage_state if leakage_state is not None else area_m2
        elif dl in ("spalling", "剥落", "剥落剥离", "剥落与露筋", "压溃"):
            expected_measurement_slots += 1
            primary_val = diameter_mm if diameter_mm is not None else (depth_mm if depth_mm is not None else area_m2)
        elif dl in ("ring_opening", "环缝张开", "longitudinal_opening", "纵缝张开"):
            expected_measurement_slots += 1
            primary_val = opening_mm
        elif dl in ("dislocation", "错台", "接缝错台"):
            expected_measurement_slots += 1
            primary_val = dislocation_mm
        else:
            expected_measurement_slots += 1
            primary_val = next(
                (v for v in (width_mm, conv_val, opening_mm, dislocation_mm, area_m2, leakage_state) if v is not None),
                None,
            )

        if primary_val is None:
            null_count += 1
        elif float(primary_val) == 0.0:
            zero_count += 1

        # 物理量纲守卫（E-201）
        if strict_unit_guard:
            if conv_val is not None:
                if conv_unit == "permille_D" and conv_val > 30.0:
                    unit_errors.append(
                        {
                            "row": idx,
                            "ring_id": rid,
                            "column": "convergence_val",
                            "value": conv_val,
                            "unit": conv_unit,
                            "reason": f"横向收敛标注为 ‰D 但数值 {conv_val} > 30（疑似将 mm 误标为 ‰D，按外径 {outer_diameter_mm:g}mm 换算应为 {conv_val / outer_diameter_mm * 1000.0:.3f} ‰D）",
                        }
                    )
                elif conv_unit not in ("permille_D", "mm"):
                    unit_errors.append(
                        {
                            "row": idx,
                            "ring_id": rid,
                            "column": "convergence_unit",
                            "value": conv_unit,
                            "reason": f"不支持的收敛单位 {conv_unit!r}，仅允许 permille_D 或 mm",
                        }
                    )
            if width_mm is not None and width_mm > 50.0:
                unit_errors.append(
                    {
                        "row": idx,
                        "ring_id": rid,
                        "column": "width_mm",
                        "value": width_mm,
                        "reason": f"裂缝宽度 {width_mm} mm 超过 50 mm 合理物理上限（疑似微米/毫米量纲错位 1000 倍）",
                    }
                )
            if leakage_state is not None and not (1 <= leakage_state <= 5):
                unit_errors.append(
                    {
                        "row": idx,
                        "ring_id": rid,
                        "column": "leakage_state",
                        "value": leakage_state,
                        "reason": f"渗漏水状态等级必须为 1~5，收到 {leakage_state}",
                    }
                )

        # mm 自动换算为 permille_D 并保留原始值备注
        conv_norm = conv_val
        conv_unit_norm = conv_unit
        if conv_val is not None and conv_unit == "mm":
            conv_norm = round((conv_val / outer_diameter_mm) * 1000.0, 4)
            conv_unit_norm = "permille_D"

        rec = {
            "ring_id": rid,
            "block_id": str(raw.get("block_id") or "B1").strip() or "B1",
            "defect_type": dtype,
            "width_mm": width_mm,
            "depth_mm": depth_mm,
            "length_m": length_m,
            "area_m2": area_m2,
            "diameter_mm": diameter_mm,
            "convergence_val": conv_norm,
            "convergence_unit": conv_unit_norm,
            "raw_convergence_val": conv_val,
            "raw_convergence_unit": conv_unit,
            "opening_mm": opening_mm,
            "dislocation_mm": dislocation_mm,
            "leakage_state": leakage_state,
            "redline_code": (str(raw.get("redline_code") or "").strip() or None),
            "photo_id": (str(raw.get("photo_id") or "").strip() or None),
            "note": str(raw.get("note") or "").strip(),
        }
        if explicit_grade is not None:
            rec["explicit_grade"] = explicit_grade
        records.append(rec)

    if unit_errors:
        raise DatasetValidationError(
            "E-201",
            unit_errors[0]["reason"],
            unit_errors,
        )

    if unknown_defects:
        types_str = "、".join(sorted({str(u["defect_type"]) for u in unknown_defects}))
        warnings.append(f"检出 {len(unknown_defects)} 条未知病害类型（{types_str}），已显式登记待复核而不静默丢弃")
    if null_count > 0:
        warnings.append(f"存在 {null_count} 条核心监测值缺失（未检），已与 {zero_count} 条明确 0 值（已检无病害）区分登记")

    sorted_rings = sorted(all_rings)
    canonical_payload = {
        "dataset_id": dataset_id,
        "name": name,
        "outer_diameter_mm": float(outer_diameter_mm),
        "inner_diameter_mm": float(inner_diameter_mm),
        "ring_width_mm": float(ring_width_mm),
        "joint_type": joint_type,
        "all_rings": sorted_rings,
        "records": records,
        "summary_metrics": summary_metrics,
    }
    canonical_bytes = json.dumps(canonical_payload, sort_keys=True, ensure_ascii=False).encode("utf-8")
    input_sha256 = hashlib.sha256(canonical_bytes).hexdigest()

    missing_rate = round(null_count / max(expected_measurement_slots, 1), 4)
    summary = {
        "dataset_id": dataset_id,
        "name": name,
        "description": description,
        "source": source,
        "is_builtin": is_builtin,
        "ring_count": len(sorted_rings),
        "ring_min": sorted_rings[0] if sorted_rings else 0,
        "ring_max": sorted_rings[-1] if sorted_rings else 0,
        "all_rings": sorted_rings,
        "record_count": len(records),
        "outer_diameter_mm": float(outer_diameter_mm),
        "ring_width_mm": float(ring_width_mm),
        "joint_type": joint_type,
        "input_sha256": input_sha256,
        "has_summary_metrics": bool(summary_metrics),
        "zero_value_count": zero_count,
        "null_value_count": null_count,
        "missing_rate": missing_rate,
        "unknown_defect_count": len(unknown_defects),
        "unknown_defects": unknown_defects,
        "warnings": warnings,
    }
    return {"summary": summary, "payload": canonical_payload}


class DatasetRepository:
    """管理 3 套内置黄金算例与用户上传 CSV/XLSX 数据集。"""

    def __init__(self, datasets_dir: Path | None = None, uploaded_dir: Path | None = None) -> None:
        self.datasets_dir = datasets_dir or DATASETS_DIR
        self.uploaded_dir = uploaded_dir or UPLOADED_DIR
        self.uploaded_dir.mkdir(parents=True, exist_ok=True)
        self._uploaded_cache: dict[str, dict[str, Any]] = {}
        self._load_existing_uploads()

    def _load_existing_uploads(self) -> None:
        for fp in sorted(self.uploaded_dir.glob("*.json")):
            try:
                bundle = json.loads(fp.read_text(encoding="utf-8"))
                did = bundle.get("summary", {}).get("dataset_id")
                if did:
                    self._uploaded_cache[did] = bundle
            except (OSError, json.JSONDecodeError):
                continue

    def _find_meta_path(self, dataset_id: str) -> Path | None:
        for candidate in (
            self.datasets_dir / f"{dataset_id}.meta.json",
            self.datasets_dir / f"{dataset_id}_meta.json",
        ):
            if candidate.is_file():
                return candidate
        return None

    def load_builtin(self, dataset_id: str) -> dict[str, Any]:
        csv_path = self.datasets_dir / f"{dataset_id}.csv"
        if not csv_path.is_file():
            raise FileNotFoundError(f"内置黄金算例不存在：{dataset_id}")
        meta: dict[str, Any] = {}
        meta_path = self._find_meta_path(dataset_id)
        if meta_path:
            meta = json.loads(meta_path.read_text(encoding="utf-8"))

        headers, rows = _read_csv_rows(csv_path.read_bytes())
        return parse_and_validate_rows(
            headers,
            rows,
            dataset_id=dataset_id,
            name=str(meta.get("name") or dataset_id),
            description=str(meta.get("description") or ""),
            source=str(meta.get("source") or "内置权威算例"),
            is_builtin=True,
            outer_diameter_mm=float(meta.get("outer_diameter_mm", 6200.0)),
            inner_diameter_mm=float(meta.get("inner_diameter_mm", 5500.0)),
            ring_width_mm=float(meta.get("ring_width_mm", 1200.0)),
            joint_type=str(meta.get("joint_type", "staggered")),
            summary_metrics=meta.get("summary_metrics"),
            strict_unit_guard=True,
        )

    def list_datasets(self) -> list[dict[str, Any]]:
        items: list[dict[str, Any]] = [build_photo_only_dataset()["summary"]]
        for did in BUILTIN_IDS:
            if (self.datasets_dir / f"{did}.csv").is_file():
                items.append(self.load_builtin(did)["summary"])
        for did, bundle in self._uploaded_cache.items():
            items.append(bundle["summary"])
        return items

    def get_dataset(self, dataset_id: str) -> dict[str, Any]:
        if dataset_id == PHOTO_ONLY_DATASET_ID:
            return build_photo_only_dataset()
        if dataset_id in self._uploaded_cache:
            return self._uploaded_cache[dataset_id]
        if (self.datasets_dir / f"{dataset_id}.csv").is_file():
            return self.load_builtin(dataset_id)
        raise KeyError(f"未找到指定数据集：{dataset_id}")

    def ingest_upload(
        self,
        filename: str,
        content: bytes,
        *,
        name: str | None = None,
        outer_diameter_mm: float = 6200.0,
        joint_type: str = "staggered",
    ) -> dict[str, Any]:
        if not content:
            raise DatasetValidationError("E-104", "上传文件为空")
        if len(content) > MAX_UPLOAD_BYTES:
            raise DatasetValidationError("E-104", f"上传文件超过 10MB 限制（当前 {len(content) // (1024*1024)} MB）")

        suffix = Path(filename or "").suffix.lower()
        if suffix == ".xls":
            raise DatasetValidationError("E-104", "不支持旧版 .xls 格式，请先另存为 .xlsx 或 .csv 后重新上传")
        if suffix == ".xlsx":
            headers, rows = _read_xlsx_rows(content)
        elif suffix == ".csv":
            headers, rows = _read_csv_rows(content)
        else:
            raise DatasetValidationError("E-104", f"仅支持上传 .csv 或 .xlsx 文件，收到 {suffix or '未知格式'}")

        dataset_id = f"upload_{uuid.uuid4().hex[:8]}"
        display_name = (name or Path(filename).stem or dataset_id).strip()
        bundle = parse_and_validate_rows(
            headers,
            rows,
            dataset_id=dataset_id,
            name=display_name,
            description=f"用户上传检测台账（{Path(filename).name}）",
            source=f"本地上传文件：{Path(filename).name}",
            is_builtin=False,
            outer_diameter_mm=outer_diameter_mm,
            joint_type=joint_type,
            strict_unit_guard=True,
        )
        self._uploaded_cache[dataset_id] = bundle
        out_path = self.uploaded_dir / f"{dataset_id}.json"
        out_path.write_text(json.dumps(bundle, ensure_ascii=False), encoding="utf-8")
        return bundle
