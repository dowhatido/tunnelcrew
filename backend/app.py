# -*- coding: utf-8 -*-
"""TunnelCrew 本地桌面端 FastAPI 服务（仅监听 127.0.0.1:8000，强回环 CSRF 保护，全量入参校验 + REST/SSE + 静态托管）。"""

from __future__ import annotations

import asyncio
import json
import math
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, AsyncIterator
from urllib.parse import urlparse

import uvicorn
from fastapi import FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse, StreamingResponse
from starlette.middleware.base import BaseHTTPMiddleware

from backend import rules_loader, tunnel_sdk
from backend.dataset_loader import DatasetRepository, DatasetValidationError
from backend.orchestrator import ARTIFACT_WHITELIST, BusyRunError, Orchestrator
from backend.providers import ProviderManager
from backend.storage import AuditStorage, PROJECT_ROOT, TERMINAL_STATES
from backend.vision import DEMO_RAW_DIR, VISION_OUT_DIR, VisionService

WEB_DIST_DIR = PROJECT_ROOT / "web" / "dist"
LANDING_DIST_DIR = PROJECT_ROOT / "landing" / "dist"
EVIDENCE_DIR = PROJECT_ROOT / "landing" / "public" / "evidence"
LOOPBACK_HOSTS = frozenset({"127.0.0.1", "localhost", "::1", "[::1]", "testserver"})


def _is_loopback_host(host_header: str) -> bool:
    if not host_header:
        return False
    h = host_header.strip().lower()
    if h.startswith("["):
        host_only = h.split("]")[0] + "]"
    else:
        host_only = h.split(":")[0]
    return host_only in LOOPBACK_HOSTS


def _is_loopback_origin(origin_header: str) -> bool:
    if not origin_header:
        return True
    parsed = urlparse(origin_header.strip())
    if parsed.scheme not in ("http", "https"):
        return False
    hostname = (parsed.hostname or "").lower()
    return hostname in ("127.0.0.1", "localhost", "::1", "testserver")


def _clean_key_err(exc: KeyError) -> str:
    return str(exc.args[0]) if exc.args else str(exc)


async def _parse_json_object(request: Request) -> dict[str, Any]:
    """严格解析请求体 JSON 对象，拦截非法格式与非对象载荷，返回中文 HTTP 400（杜绝 500）。"""
    try:
        body = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="请求内容不是合法的数据结构，请检查输入后重试")
    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="请求体必须为键值对象")
    return body


def _parse_positive_scale(raw: Any) -> float | None:
    if raw is None or str(raw).strip() == "":
        return None
    try:
        val = float(raw)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="物理标定比例尺必须为大于 0 的数字")
    if not math.isfinite(val) or val <= 0:
        raise HTTPException(status_code=400, detail="物理标定比例尺必须为大于 0 的正数")
    return val


def _parse_ring_id(raw: Any, default: int | None = None) -> int | None:
    if raw is None or str(raw).strip() == "":
        return default
    try:
        val = int(str(raw).strip())
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="管片环号必须为正整数")
    if val < 0:
        raise HTTPException(status_code=400, detail="管片环号不能为负数")
    return val


class LoopbackCSRFMiddleware(BaseHTTPMiddleware):
    """防跨站请求伪造（CSRF）中间件：写接口强校验 Host 与 Origin 必须为本机回环地址。"""

    async def dispatch(self, request: Request, call_next: Any) -> Any:
        host = request.headers.get("host", "")
        origin = request.headers.get("origin", "")
        referer = request.headers.get("referer", "")

        if not _is_loopback_host(host):
            return JSONResponse(
                status_code=403,
                content={"detail": "安全策略拦截：仅允许本机回环地址访问"},
            )

        if request.method in ("POST", "PUT", "DELETE", "PATCH"):
            if origin and not _is_loopback_origin(origin):
                return JSONResponse(
                    status_code=403,
                    content={"detail": "安全策略拦截：拒绝非本机回环来源的写操作"},
                )
            if not origin and referer and not _is_loopback_origin(referer):
                return JSONResponse(
                    status_code=403,
                    content={"detail": "安全策略拦截：拒绝非本机回环来源的写操作"},
                )

        return await call_next(request)


def create_app(
    *,
    db_path: Path | None = None,
    runs_dir: Path | None = None,
    uploaded_dir: Path | None = None,
    providers_config_path: Path | None = None,
    providers_secrets_path: Path | None = None,
    dotenv_path: Path | None = None,
    seed_presets: bool = True,
) -> FastAPI:
    storage = AuditStorage(db_path=db_path)
    providers = ProviderManager(
        storage=storage,
        config_path=providers_config_path,
        secrets_path=providers_secrets_path,
        dotenv_path=dotenv_path,
    )
    datasets = DatasetRepository(uploaded_dir=uploaded_dir)
    vision = VisionService(provider_manager=providers)
    orchestrator = Orchestrator(
        storage=storage,
        providers=providers,
        datasets=datasets,
        vision=vision,
        runs_dir=runs_dir,
    )

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        rules_loader.load_rules("cecs788_v1.0")
        storage.recover_interrupted_runs()
        if seed_presets:
            orchestrator.seed_preset_runs()
        yield

    app = FastAPI(title="TunnelCrew 盾构隧道确定性多智能体健康诊断系统", version="3.0.0", lifespan=lifespan)
    app.add_middleware(LoopbackCSRFMiddleware)

    app.state.storage = storage
    app.state.providers = providers
    app.state.datasets = datasets
    app.state.vision = vision
    app.state.orchestrator = orchestrator

    # ---------------- 健康检查 ----------------
    @app.get("/api/health")
    def api_health() -> dict[str, Any]:
        return {
            "ok": True,
            "rules_version": "cecs788_v1.0",
            "active_run_id": orchestrator.active_run_id,
            "run_count": storage.count_runs(),
        }

    # ---------------- 1. 多供应商与分角色配置 ----------------
    @app.get("/api/providers")
    def api_get_providers() -> dict[str, Any]:
        return providers.get_public_state()

    @app.post("/api/providers")
    async def api_update_providers(request: Request) -> dict[str, Any]:
        body = await _parse_json_object(request)
        try:
            return providers.update_provider(body)
        except (ValueError, TypeError) as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @app.post("/api/providers/probe")
    async def api_probe_provider(request: Request) -> dict[str, Any]:
        body = await _parse_json_object(request)
        try:
            return providers.probe_provider(body)
        except (ValueError, TypeError) as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    # ---------------- 2. 版本化国标规则库 ----------------
    @app.get("/api/rules")
    def api_get_rules(version: str = Query(default="cecs788_v1.0")) -> dict[str, Any]:
        try:
            rules = rules_loader.load_rules(version)
        except rules_loader.RuleValidationError as exc:
            raise HTTPException(
                status_code=400,
                detail={"error_code": exc.error_code, "rule_path": exc.rule_path, "message": str(exc)},
            )
        return {
            "version": rules["version"],
            "title": rules["title"],
            "source": rules["source"],
            "versions": rules_loader.list_rule_versions(),
            "geometry_defaults": rules["geometry_defaults"],
            "clauses": rules["clauses"],
            "defect_tables": rules["defect_tables"],
            "thir": rules["thir"],
            "measures": rules["measures"],
            "redlines_5012": rules["redlines_5012"],
        }

    # ---------------- 3. 数据集管理与上传校验 ----------------
    @app.get("/api/datasets")
    def api_list_datasets() -> dict[str, Any]:
        return {"datasets": datasets.list_datasets()}

    @app.post("/api/datasets")
    async def api_upload_dataset(
        file: UploadFile = File(...),
        name: str | None = Form(default=None),
        outer_diameter_mm: float = Form(default=6200.0),
        joint_type: str = Form(default="staggered"),
    ) -> dict[str, Any]:
        if not math.isfinite(outer_diameter_mm) or outer_diameter_mm < 1000 or outer_diameter_mm > 25000:
            raise HTTPException(status_code=400, detail={"error_code": "E-104", "message": "管片外径参数超出合理范围（1000~25000 mm）", "errors": []})
        if joint_type not in ("staggered", "straight"):
            raise HTTPException(status_code=400, detail={"error_code": "E-104", "message": "拼装方式仅支持错缝（staggered）或通缝（straight）", "errors": []})
        content = await file.read()
        try:
            bundle = datasets.ingest_upload(
                file.filename or "upload.csv",
                content,
                name=name,
                outer_diameter_mm=outer_diameter_mm,
                joint_type=joint_type,
            )
            return {"dataset": bundle["summary"]}
        except DatasetValidationError as exc:
            raise HTTPException(
                status_code=400,
                detail={"error_code": exc.error_code, "message": exc.message, "errors": exc.errors},
            )

    # ---------------- 4. 演示照片与视觉双引擎 ----------------
    @app.get("/api/demo-photos")
    def api_list_demo_photos() -> dict[str, Any]:
        return {"photos": vision.list_demo_photos()}

    @app.get("/api/demo-photos/raw/{filename}")
    def api_get_demo_raw(filename: str) -> FileResponse:
        safe_name = Path(filename).name
        fp = (DEMO_RAW_DIR / safe_name).resolve()
        if not fp.is_relative_to(DEMO_RAW_DIR.resolve()) or not fp.is_file():
            raise HTTPException(status_code=404, detail="精选实拍图像不存在")
        return FileResponse(fp, headers={"X-Content-Type-Options": "nosniff"})

    @app.get("/api/vision/annotated/{filename}")
    def api_get_vision_annotated(filename: str) -> FileResponse:
        safe_name = Path(filename).name
        fp = (VISION_OUT_DIR / safe_name).resolve()
        if not fp.is_relative_to(VISION_OUT_DIR.resolve()) or not fp.is_file():
            raise HTTPException(status_code=404, detail="视觉标注图像不存在")
        return FileResponse(fp, headers={"X-Content-Type-Options": "nosniff"})

    @app.post("/api/vision/analyze")
    async def api_vision_analyze(request: Request) -> dict[str, Any]:
        ctype = (request.headers.get("content-type") or "").lower()
        if "multipart/form-data" in ctype:
            form = await request.form()
            demo_pid = form.get("demo_photo_id")
            ring_raw = form.get("ring_id")
            block_id = str(form.get("block_id") or "B1").strip() or "B1"
            scale_raw = form.get("mm_per_pixel")
            mm_per_px = _parse_positive_scale(scale_raw)
            if demo_pid:
                ring_id = _parse_ring_id(ring_raw, default=None)
                try:
                    return vision.analyze_demo_photo(
                        str(demo_pid),
                        ring_id=ring_id,
                        block_id=block_id,
                        mm_per_pixel=mm_per_px if scale_raw is not None else ...,  # type: ignore[arg-type]
                    )
                except KeyError as exc:
                    raise HTTPException(status_code=400, detail=_clean_key_err(exc))
                except (FileNotFoundError, ValueError) as exc:
                    raise HTTPException(status_code=400, detail=str(exc))

            up = form.get("file")
            if up is None or not hasattr(up, "read"):
                raise HTTPException(status_code=400, detail="请上传隧道病害图像或指定精选影像")
            content = await up.read()  # type: ignore[union-attr]
            ring_id_u = _parse_ring_id(ring_raw, default=112)
            assert ring_id_u is not None
            auto_accept_raw = str(form.get("auto_accept") or "").strip().lower()
            auto_accept = auto_accept_raw in ("true", "1", "yes")
            try:
                return vision.analyze_upload(
                    getattr(up, "filename", "upload.png") or "upload.png",
                    content,
                    ring_id=ring_id_u,
                    block_id=block_id,
                    mm_per_pixel=mm_per_px,
                    auto_accept=auto_accept,
                )
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc))

        body = await _parse_json_object(request)
        demo_pid = body.get("demo_photo_id")
        if not demo_pid:
            raise HTTPException(status_code=400, detail="请指定需要分析的病害影像编号")
        kwargs: dict[str, Any] = {}
        if body.get("ring_id") is not None:
            kwargs["ring_id"] = _parse_ring_id(body["ring_id"])
        if body.get("block_id"):
            kwargs["block_id"] = str(body["block_id"]).strip()
        if "mm_per_pixel" in body:
            kwargs["mm_per_pixel"] = _parse_positive_scale(body["mm_per_pixel"])
        try:
            return vision.analyze_demo_photo(str(demo_pid), **kwargs)
        except KeyError as exc:
            raise HTTPException(status_code=400, detail=_clean_key_err(exc))
        except (FileNotFoundError, ValueError) as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    # ---------------- 5. 运行管理、双运行对比、视觉确认与取消 ----------------
    @app.get("/api/runs")
    def api_list_runs(include_archived: bool = Query(default=False)) -> dict[str, Any]:
        return {
            "runs": storage.list_runs(include_archived=include_archived),
            "active_run_id": orchestrator.active_run_id,
        }

    @app.post("/api/runs")
    async def api_create_run(request: Request) -> dict[str, Any]:
        body = await _parse_json_object(request)
        dataset_id = str(body.get("dataset_id") or "case1_cecs81").strip()
        rules_version = str(body.get("rules_version") or "cecs788_v1.0").strip()
        photo_ids_raw = body.get("photo_ids")
        if photo_ids_raw is None:
            photo_ids: list[str] = []
        elif isinstance(photo_ids_raw, list):
            photo_ids = [str(p).strip() for p in photo_ids_raw if p is not None and str(p).strip()]
        else:
            raise HTTPException(status_code=400, detail="挂接影像编号列表格式有误")
        fault_mode = body.get("fault_mode")
        if fault_mode is not None and not isinstance(fault_mode, str):
            raise HTTPException(status_code=400, detail="故障演练模式参数必须为文本")
        # 仅允许测试环境显式传 use_deterministic，防止生产界面绕过真实大模型调用
        host_hdr = (request.headers.get("host") or "").split(":")[0].lower()
        use_det = bool(body.get("use_deterministic", False)) and host_hdr == "testserver"
        force_unfix = bool(body.get("force_unfixable", False))
        auto_accept_vision = bool(body.get("auto_accept_vision", False))
        try:
            return orchestrator.start_run(
                dataset_id,
                rules_version=rules_version,
                photo_ids=photo_ids,
                fault_mode=fault_mode,
                use_deterministic=use_det,
                force_unfixable=force_unfix,
                auto_accept_vision=auto_accept_vision,
                blocking=False,
            )
        except BusyRunError as exc:
            raise HTTPException(status_code=409, detail=str(exc))
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=_clean_key_err(exc))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @app.get("/api/runs/compare")
    def api_compare_runs(run_a: str = Query(...), run_b: str = Query(...)) -> dict[str, Any]:
        try:
            return orchestrator.compare_runs(run_a, run_b)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=_clean_key_err(exc))

    @app.post("/api/runs/stability-benchmark")
    async def api_stability_benchmark(request: Request) -> dict[str, Any]:
        body = await _parse_json_object(request)
        dataset_id = str(body.get("dataset_id") or "case1_cecs81").strip()
        rules_version = str(body.get("rules_version") or "cecs788_v1.0").strip()
        raw_rep = body.get("repeats", 3)
        try:
            repeats = int(raw_rep)
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="重复压测次数必须为 2~5 的整数")
        if repeats < 2 or repeats > 5:
            raise HTTPException(status_code=400, detail="重复压测次数仅允许设置在 2~5 轮之间")
        try:
            return orchestrator.run_stability_benchmark(
                dataset_id=dataset_id,
                rules_version=rules_version,
                repeats=repeats,
            )
        except BusyRunError as exc:
            raise HTTPException(status_code=409, detail=str(exc))
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=_clean_key_err(exc))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @app.post("/api/methods/tsi-pls-refit")
    async def api_tsi_pls_refit(request: Request) -> dict[str, Any]:
        """动态将当前隧道区间作为第 41 组样本并入 Li et al. (2017) 40 组实测，执行 NIPALS PLS1 系数重拟合。"""
        body = await _parse_json_object(request)
        rules_version = str(body.get("rules_version") or "cecs788_v1.0").strip()
        try:
            rules = rules_loader.load_rules(rules_version)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"加载规则库失败：{exc}")

        tsi_cfg = rules["tsi"]
        table3 = [list(r) for r in tsi_cfg["paper_table3"]]

        extra_tsr_raw = body.get("extra_tsr")
        extra_tsr: float | None = None
        if extra_tsr_raw is not None and str(extra_tsr_raw).strip() != "":
            try:
                extra_tsr = float(extra_tsr_raw)
            except (TypeError, ValueError):
                raise HTTPException(status_code=400, detail="实测 TSR 评分必须为 1.0~5.0 之间的数字")
            if not math.isfinite(extra_tsr) or extra_tsr < 1.0 or extra_tsr > 5.0:
                raise HTTPException(status_code=400, detail="实测 TSR 评分必须在 1.0~5.0 之间")

        # 优先从显式 inputs、其次 run_id 的结果、其次 dataset_id 提取 6 项物理量
        tsi_inputs: dict[str, float] | None = None
        if isinstance(body.get("inputs"), dict):
            raw_in = body["inputs"]
            try:
                tsi_inputs = {
                    "save": float(raw_in.get("save", 0.0)),
                    "sdiff_ave": float(raw_in.get("sdiff_ave", 0.0)),
                    "cave_permille_D": float(raw_in.get("cave_permille_D", 0.0)),
                    "dl": float(raw_in.get("dl", 0.0)),
                    "dc": float(raw_in.get("dc", 0.0)),
                    "ds": float(raw_in.get("ds", 0.0)),
                }
            except (TypeError, ValueError):
                raise HTTPException(status_code=400, detail="TSI 物理输入参数格式无效")
        elif body.get("run_id"):
            try:
                det = orchestrator.load_run_detail(str(body["run_id"]).strip())
                res_tsi = ((det.get("result") or {}).get("cross_methods") or {}).get("tsi") or {}
                in_dict = res_tsi.get("inputs") or {}
                if in_dict:
                    tsi_inputs = {k: float(in_dict.get(k, 0.0)) for k in ("save", "sdiff_ave", "cave_permille_D", "dl", "dc", "ds")}
            except KeyError as exc:
                raise HTTPException(status_code=404, detail=_clean_key_err(exc))
        elif body.get("dataset_id"):
            try:
                ds_bundle = datasets.get_dataset(str(body["dataset_id"]).strip())
                payload = ds_bundle["payload"]
                outer_d = float(payload.get("outer_diameter_mm") or 6200.0)
                records = payload.get("records") or []
                ring_ids = payload.get("all_rings") or sorted(
                    {int(rec["ring_id"]) for rec in records if rec.get("ring_id") is not None}
                )
                sm = payload.get("summary_metrics") or tunnel_sdk.derive_summary_metrics(
                    [{"ring_id": r} for r in ring_ids],
                    records,
                    outer_d,
                )
                raw_t = sm.get("tsi") or sm.get("tsi_inputs") or {}
                cave_raw = float(raw_t.get("cave", 0.0))
                cave_u = str(raw_t.get("cave_unit") or "permille_D")
                cave_p = round((cave_raw / outer_d) * 1000.0, 4) if cave_u == "mm" else cave_raw
                tsi_inputs = {
                    "save": float(raw_t.get("save", 0.0)),
                    "sdiff_ave": float(raw_t.get("sdiff_ave", 0.0)),
                    "cave_permille_D": cave_p,
                    "dl": float(raw_t.get("dl", 0.0)),
                    "dc": float(raw_t.get("dc", 0.0)),
                    "ds": float(raw_t.get("ds", 0.0)),
                }
            except KeyError as exc:
                raise HTTPException(status_code=404, detail=_clean_key_err(exc))

        baseline_40 = tunnel_sdk.fit_pls_nipals(table3, n_components=6)
        feature_meta = [
            {"key": "save", "label": "平均沉降", "unit": "mm"},
            {"key": "sdiff_ave", "label": "差异沉降", "unit": "mm/100m"},
            {"key": "cave_permille_D", "label": "横向收敛", "unit": "‰D"},
            {"key": "dl", "label": "渗漏面积", "unit": "m²/100环"},
            {"key": "dc", "label": "裂缝长度", "unit": "m/100环"},
            {"key": "ds", "label": "剥落面积", "unit": "m²/100环"},
        ]

        refit_41: dict[str, Any] | None = None
        if extra_tsr is not None and tsi_inputs is not None:
            rows_41 = list(table3) + [
                [
                    len(table3) + 1,
                    extra_tsr,
                    tsi_inputs["save"],
                    tsi_inputs["sdiff_ave"],
                    tsi_inputs["cave_permille_D"],
                    tsi_inputs["dl"],
                    tsi_inputs["dc"],
                    tsi_inputs["ds"],
                ]
            ]
            refit_41 = tunnel_sdk.fit_pls_nipals(rows_41, n_components=6)

        def _predict(fit_obj: dict[str, Any], inp: dict[str, float] | None) -> float | None:
            if not inp:
                return None
            vec = [inp["save"], inp["sdiff_ave"], inp["cave_permille_D"], inp["dl"], inp["dc"], inp["ds"]]
            val = float(fit_obj["intercept"]) + sum(float(c) * v for c, v in zip(fit_obj["coef"], vec))
            return round(max(1.0, min(5.0, val)), 3)

        rows_out = []
        for idx, fm in enumerate(feature_meta):
            c40 = float(baseline_40["coef"][idx])
            c41 = float(refit_41["coef"][idx]) if refit_41 else None
            rows_out.append(
                {
                    **fm,
                    "input_val": round(tsi_inputs[fm["key"]], 4) if tsi_inputs else None,
                    "coef_40": c40,
                    "coef_41": c41,
                    "delta_coef": round(c41 - c40, 4) if c41 is not None else None,
                }
            )

        return {
            "rules_version": rules_version,
            "extra_tsr": extra_tsr,
            "inputs": tsi_inputs,
            "baseline_40": baseline_40,
            "refit_41": refit_41,
            "predicted_tsi_40": _predict(baseline_40, tsi_inputs),
            "predicted_tsi_41": _predict(refit_41, tsi_inputs) if refit_41 else None,
            "delta_r2": round(float(refit_41["r2"]) - float(baseline_40["r2"]), 4) if refit_41 else None,
            "delta_intercept": round(float(refit_41["intercept"]) - float(baseline_40["intercept"]), 4) if refit_41 else None,
            "features": rows_out,
        }

    @app.get("/api/runs/{run_id}/detail")
    def api_run_detail(run_id: str) -> dict[str, Any]:
        try:
            return orchestrator.load_run_detail(run_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=_clean_key_err(exc))

    @app.post("/api/runs/{run_id}/confirm-vision")
    async def api_confirm_vision(run_id: str, request: Request) -> dict[str, Any]:
        body = await _parse_json_object(request)
        decisions = body.get("decisions")
        if not isinstance(decisions, list) or not all(isinstance(d, dict) for d in decisions):
            raise HTTPException(status_code=400, detail="人工复核决策列表格式无效")
        try:
            return orchestrator.confirm_vision(run_id, decisions)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=_clean_key_err(exc))
        except (ValueError, TypeError) as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @app.post("/api/runs/{run_id}/cancel")
    def api_cancel_run(run_id: str) -> dict[str, Any]:
        try:
            return orchestrator.cancel_run(run_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=_clean_key_err(exc))

    @app.post("/api/runs/{run_id}/archive")
    async def api_archive_run(run_id: str, request: Request) -> dict[str, Any]:
        body = await _parse_json_object(request)
        archived = bool(body.get("archived", True))
        ok = storage.set_archived(run_id, archived)
        if not ok:
            raise HTTPException(status_code=404, detail="未找到指定运行记录")
        return {"run_id": run_id, "is_archived": archived}

    # ---------------- 6. SSE 实时事件流（支持 Last-Event-ID 断线续传）与离线回放 ----------------
    @app.get("/api/runs/{run_id}/events")
    async def api_run_events(
        run_id: str,
        request: Request,
        last_event_id: int | None = Query(default=None),
    ) -> StreamingResponse:
        run = storage.get_run(run_id)
        if not run:
            raise HTTPException(status_code=404, detail="未找到指定运行记录")

        hdr_id = request.headers.get("last-event-id")
        cursor = 0
        if last_event_id is not None:
            cursor = max(0, int(last_event_id))
        elif hdr_id and hdr_id.isdigit():
            cursor = int(hdr_id)

        async def event_gen() -> AsyncIterator[str]:
            nonlocal cursor
            while True:
                if await request.is_disconnected():
                    break
                evts = storage.list_events(run_id, after_seq=cursor)
                for ev in evts:
                    cursor = ev["seq"]
                    yield f"id: {ev['seq']}\nevent: {ev['type']}\ndata: {json.dumps(ev, ensure_ascii=False)}\n\n"
                cur_run = storage.get_run(run_id)
                if cur_run and cur_run["status"] in TERMINAL_STATES:
                    tail = storage.list_events(run_id, after_seq=cursor)
                    for ev in tail:
                        cursor = ev["seq"]
                        yield f"id: {ev['seq']}\nevent: {ev['type']}\ndata: {json.dumps(ev, ensure_ascii=False)}\n\n"
                    break
                await asyncio.sleep(0.15)

        return StreamingResponse(
            event_gen(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
                "X-Accel-Buffering": "no",
            },
        )

    @app.get("/api/runs/{run_id}/replay")
    async def api_run_replay(
        run_id: str,
        request: Request,
        speed: str = Query(default="1"),
    ) -> StreamingResponse:
        run = storage.get_run(run_id)
        if not run:
            raise HTTPException(status_code=404, detail="未找到可回放的历史运行记录")
        events = storage.list_events(run_id)
        if not events:
            raise HTTPException(status_code=404, detail="该历史运行记录暂无可回放事件流")

        if speed in ("instant", "0", "fast"):
            delay_s = 0.0
        elif speed == "2":
            delay_s = 0.14
        else:
            delay_s = 0.28

        async def replay_gen() -> AsyncIterator[str]:
            last_seq = 0
            for idx, ev in enumerate(events):
                if await request.is_disconnected():
                    break
                payload = dict(ev.get("payload") or {})
                payload["replay"] = True
                out_ev = {**ev, "payload": payload}
                last_seq = int(out_ev.get("seq", idx + 1))
                yield f"id: {last_seq}\nevent: {out_ev['type']}\ndata: {json.dumps(out_ev, ensure_ascii=False)}\n\n"
                if delay_s > 0 and idx < len(events) - 1:
                    await asyncio.sleep(delay_s)
            last_type = events[-1].get("type") if events else ""
            if not await request.is_disconnected() and last_type not in ("deliver.done", "run.failed", "run.cancelled"):
                done_ev = {
                    "seq": last_seq + 1,
                    "run_id": run_id,
                    "type": "replay.done",
                    "state": run["status"],
                    "round": run.get("rounds", 0),
                    "ts": run.get("ended_at") or run.get("started_at"),
                    "payload": {"replay": True, "final_status": run["status"]},
                    "msg": "历史归档回放完成",
                }
                yield f"id: {done_ev['seq']}\nevent: replay.done\ndata: {json.dumps(done_ev, ensure_ascii=False)}\n\n"

        return StreamingResponse(
            replay_gen(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
                "X-Accel-Buffering": "no",
            },
        )

    # ---------------- 7. 四级溯源、轮次 Diff 与白名单产物下载 ----------------
    @app.get("/api/runs/{run_id}/trace")
    def api_run_trace(run_id: str) -> dict[str, Any]:
        try:
            return orchestrator.load_run_trace(run_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=_clean_key_err(exc))

    @app.get("/api/runs/{run_id}/diff")
    def api_run_diff(run_id: str) -> dict[str, Any]:
        try:
            return orchestrator.load_run_diff(run_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=_clean_key_err(exc))

    @app.get("/api/runs/{run_id}/artifacts/{name}")
    def api_download_artifact(run_id: str, name: str) -> FileResponse:
        if name not in ARTIFACT_WHITELIST:
            raise HTTPException(status_code=404, detail="不支持下载该文件名（仅允许白名单归档产物）")
        try:
            fp = orchestrator.get_artifact_path(run_id, name)
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc))
        return FileResponse(
            fp,
            filename=name,
            headers={
                "X-Content-Type-Options": "nosniff",
                "Content-Disposition": f'attachment; filename="{name}"',
            },
        )

    # ---------------- 8. 统一 SPA 静态托管（web/dist 承载 / 与 /app/）与实拍证据静态目录 ----------------
    def _build_static_headers(rel_path: str) -> dict[str, str]:
        headers = {"X-Content-Type-Options": "nosniff"}
        if rel_path.startswith("assets/"):
            headers["Cache-Control"] = "public, max-age=31536000, immutable"
        elif rel_path.startswith(("evidence/", "media/")):
            headers["Cache-Control"] = "public, max-age=86400"
        return headers

    def _serve_spa_dir(
        dist_dir: Path,
        sub_path: str,
        *,
        empty_message: str,
        empty_status: int = 200,
    ) -> Any:
        if dist_dir.is_dir():
            rel = sub_path.lstrip("/")
            if rel:
                cand = (dist_dir / rel).resolve()
                if cand.is_relative_to(dist_dir.resolve()) and cand.is_file():
                    return FileResponse(cand, headers=_build_static_headers(rel))
                # 缺失的静态资产文件显式返回 404，绝不静默返回 200 HTML
                if (
                    rel.startswith(("assets/", "evidence/", "media/"))
                    or "." in Path(rel).name
                ):
                    raise HTTPException(status_code=404, detail="请求的静态资源不存在")
            index_fp = dist_dir / "index.html"
            if index_fp.is_file():
                return FileResponse(
                    index_fp,
                    headers={
                        "Cache-Control": "no-cache, must-revalidate",
                        "X-Content-Type-Options": "nosniff",
                    },
                )
        return JSONResponse({"status": "ready", "message": empty_message}, status_code=empty_status)

    @app.get("/evidence/{file_path:path}")
    def serve_evidence(file_path: str) -> FileResponse:
        rel = file_path.lstrip("/")
        if not rel or not EVIDENCE_DIR.is_dir():
            raise HTTPException(status_code=404, detail="请求的实拍证据影像不存在")
        cand = (EVIDENCE_DIR / rel).resolve()
        if not cand.is_relative_to(EVIDENCE_DIR.resolve()) or not cand.is_file():
            raise HTTPException(status_code=404, detail="请求的实拍证据影像不存在")
        return FileResponse(
            cand,
            headers={
                "Cache-Control": "public, max-age=86400",
                "X-Content-Type-Options": "nosniff",
            },
        )

    @app.get("/landing")
    def redirect_landing_root(request: Request) -> RedirectResponse:
        target = f"/?{request.url.query}" if request.url.query else "/"
        return RedirectResponse(url=target, status_code=307)

    @app.get("/landing/{sub_path:path}")
    def redirect_landing_sub(sub_path: str, request: Request) -> RedirectResponse:
        clean_sub = sub_path.lstrip("/")
        base_target = f"/{clean_sub}" if clean_sub else "/"
        target = f"{base_target}?{request.url.query}" if request.url.query else base_target
        return RedirectResponse(url=target, status_code=307)

    @app.get("/app")
    def serve_workbench_root() -> Any:
        return _serve_spa_dir(
            WEB_DIST_DIR,
            "",
            empty_message="后端服务运行中，前端静态资源待构建",
            empty_status=200,
        )

    @app.get("/app/{sub_path:path}")
    def serve_workbench(sub_path: str) -> Any:
        return _serve_spa_dir(
            WEB_DIST_DIR,
            sub_path,
            empty_message="后端服务运行中，前端静态资源待构建",
            empty_status=200,
        )

    @app.get("/{full_path:path}")
    def serve_unified_spa(full_path: str, request: Request) -> Any:
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="请求的服务路径不存在")
        # 兼容旧版工作台直达链接 /?preset=... 或 /?tab=... -> 自动跳转至 /app/
        if full_path == "" and ("preset" in request.query_params or "tab" in request.query_params):
            return RedirectResponse(url=f"/app/?{request.url.query}", status_code=307)
        return _serve_spa_dir(
            WEB_DIST_DIR,
            full_path,
            empty_message="后端服务运行中，前端静态资源待构建",
            empty_status=200,
        )

    return app


app = create_app()


if __name__ == "__main__":
    uvicorn.run("backend.app:app", host="127.0.0.1", port=8000, reload=False)
