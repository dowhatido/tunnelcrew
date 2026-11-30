# -*- coding: utf-8 -*-
"""TunnelCrew 本地桌面端 FastAPI 服务（仅监听 127.0.0.1:8000，强回环 CSRF 保护，全量 REST + SSE + 静态托管）。"""

from __future__ import annotations

import asyncio
import json
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, AsyncIterator
from urllib.parse import urlparse

import uvicorn
from fastapi import FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.base import BaseHTTPMiddleware

from backend import rules_loader
from backend.dataset_loader import DatasetRepository, DatasetValidationError
from backend.orchestrator import ARTIFACT_WHITELIST, BusyRunError, Orchestrator
from backend.providers import ProviderManager
from backend.storage import AuditStorage, PROJECT_ROOT, TERMINAL_STATES
from backend.vision import DEMO_RAW_DIR, VISION_OUT_DIR, VisionService

WEB_DIST_DIR = PROJECT_ROOT / "web" / "dist"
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
                    content={"detail": "安全策略拦截：拒绝非本机回环 Origin 的写请求"},
                )
            if not origin and referer and not _is_loopback_origin(referer):
                return JSONResponse(
                    status_code=403,
                    content={"detail": "安全策略拦截：拒绝非本机回环来源的写请求"},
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
        # 启动强校验国标规则库（非法规则直接抛 E-001 拒绝启动）
        rules_loader.load_rules("cecs788_v1.0")
        storage.recover_interrupted_runs()
        if seed_presets:
            orchestrator.seed_preset_runs()
        yield

    app = FastAPI(title="TunnelCrew 盾构隧道确定性多智能体健康诊断系统", version="1.0.0", lifespan=lifespan)
    app.add_middleware(LoopbackCSRFMiddleware)

    # 将核心组件挂在 app.state 便于测试访问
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
        body = await request.json()
        try:
            return providers.update_provider(body)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @app.post("/api/providers/probe")
    async def api_probe_provider(request: Request) -> dict[str, Any]:
        body = await request.json()
        try:
            return providers.probe_provider(body)
        except ValueError as exc:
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
        if not str(fp).startswith(str(DEMO_RAW_DIR.resolve())) or not fp.is_file():
            raise HTTPException(status_code=404, detail="演示照片不存在")
        return FileResponse(fp, headers={"X-Content-Type-Options": "nosniff"})

    @app.get("/api/vision/annotated/{filename}")
    def api_get_vision_annotated(filename: str) -> FileResponse:
        safe_name = Path(filename).name
        fp = (VISION_OUT_DIR / safe_name).resolve()
        if not str(fp).startswith(str(VISION_OUT_DIR.resolve())) or not fp.is_file():
            raise HTTPException(status_code=404, detail="视觉标注图不存在")
        return FileResponse(fp, headers={"X-Content-Type-Options": "nosniff"})

    @app.post("/api/vision/analyze")
    async def api_vision_analyze(request: Request) -> dict[str, Any]:
        ctype = (request.headers.get("content-type") or "").lower()
        if "multipart/form-data" in ctype:
            form = await request.form()
            demo_pid = form.get("demo_photo_id")
            ring_raw = form.get("ring_id")
            block_id = str(form.get("block_id") or "B1")
            scale_raw = form.get("mm_per_pixel")
            mm_per_px: float | None = None
            if scale_raw is not None and str(scale_raw).strip() != "":
                try:
                    mm_per_px = float(str(scale_raw))
                except ValueError:
                    raise HTTPException(status_code=400, detail="物理比例尺 mm_per_pixel 必须为正数")
            if demo_pid:
                try:
                    ring_id = int(str(ring_raw)) if ring_raw not in (None, "") else None
                    return vision.analyze_demo_photo(
                        str(demo_pid),
                        ring_id=ring_id,
                        block_id=block_id,
                        mm_per_pixel=mm_per_px if scale_raw is not None else ...,  # type: ignore[arg-type]
                    )
                except (KeyError, FileNotFoundError, ValueError) as exc:
                    raise HTTPException(status_code=400, detail=str(exc))

            up = form.get("file")
            if up is None or not hasattr(up, "read"):
                raise HTTPException(status_code=400, detail="请上传隧道病害图像或指定内置演示照片")
            content = await up.read()  # type: ignore[union-attr]
            ring_id = int(str(ring_raw)) if ring_raw not in (None, "") else 112
            try:
                return vision.analyze_upload(
                    getattr(up, "filename", "upload.png") or "upload.png",
                    content,
                    ring_id=ring_id,
                    block_id=block_id,
                    mm_per_pixel=mm_per_px,
                )
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc))

        body = await request.json()
        demo_pid = body.get("demo_photo_id")
        if not demo_pid:
            raise HTTPException(status_code=400, detail="缺少 demo_photo_id")
        try:
            kwargs: dict[str, Any] = {}
            if body.get("ring_id") is not None:
                kwargs["ring_id"] = int(body["ring_id"])
            if body.get("block_id"):
                kwargs["block_id"] = str(body["block_id"])
            if "mm_per_pixel" in body:
                kwargs["mm_per_pixel"] = None if body["mm_per_pixel"] in (None, "") else float(body["mm_per_pixel"])
            return vision.analyze_demo_photo(str(demo_pid), **kwargs)
        except (KeyError, FileNotFoundError, ValueError) as exc:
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
        body = await request.json()
        dataset_id = str(body.get("dataset_id") or "case1_cecs81").strip()
        rules_version = str(body.get("rules_version") or "cecs788_v1.0").strip()
        photo_ids = body.get("photo_ids") or []
        fault_mode = body.get("fault_mode")
        use_det = bool(body.get("use_deterministic", False))
        try:
            return orchestrator.start_run(
                dataset_id,
                rules_version=rules_version,
                photo_ids=[str(p) for p in photo_ids],
                fault_mode=fault_mode,
                use_deterministic=use_det,
                blocking=False,
            )
        except BusyRunError as exc:
            raise HTTPException(status_code=409, detail=str(exc))
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc))

    @app.get("/api/runs/compare")
    def api_compare_runs(run_a: str = Query(...), run_b: str = Query(...)) -> dict[str, Any]:
        try:
            return orchestrator.compare_runs(run_a, run_b)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc))

    @app.get("/api/runs/{run_id}/detail")
    def api_run_detail(run_id: str) -> dict[str, Any]:
        try:
            return orchestrator.load_run_detail(run_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc))

    @app.post("/api/runs/{run_id}/confirm-vision")
    async def api_confirm_vision(run_id: str, request: Request) -> dict[str, Any]:
        body = await request.json()
        decisions = body.get("decisions") or []
        try:
            return orchestrator.confirm_vision(run_id, decisions)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @app.post("/api/runs/{run_id}/cancel")
    def api_cancel_run(run_id: str) -> dict[str, Any]:
        try:
            return orchestrator.cancel_run(run_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc))

    @app.post("/api/runs/{run_id}/archive")
    async def api_archive_run(run_id: str, request: Request) -> dict[str, Any]:
        body = await request.json()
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
                    # 再刷一次确保无遗漏尾事件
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
            for idx, ev in enumerate(events):
                if await request.is_disconnected():
                    break
                payload = dict(ev.get("payload") or {})
                payload["replay"] = True
                out_ev = {**ev, "payload": payload}
                yield f"id: {out_ev['seq']}\nevent: {out_ev['type']}\ndata: {json.dumps(out_ev, ensure_ascii=False)}\n\n"
                if delay_s > 0 and idx < len(events) - 1:
                    await asyncio.sleep(delay_s)

        return StreamingResponse(
            replay_gen(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
                "X-Accel-Buffering": "no",
            },
        )

    # ---------------- 7. 四级溯源、轮次 Diff 与四类白名单产物下载 ----------------
    @app.get("/api/runs/{run_id}/trace")
    def api_run_trace(run_id: str) -> dict[str, Any]:
        try:
            return orchestrator.load_run_trace(run_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc))

    @app.get("/api/runs/{run_id}/diff")
    def api_run_diff(run_id: str) -> dict[str, Any]:
        try:
            return orchestrator.load_run_diff(run_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc))

    @app.get("/api/runs/{run_id}/artifacts/{name}")
    def api_download_artifact(run_id: str, name: str) -> FileResponse:
        if name not in ARTIFACT_WHITELIST:
            raise HTTPException(status_code=404, detail="不支持下载该文件名（仅允许四类归档产物）")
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

    # ---------------- 8. 静态托管前端构建产物 web/dist/ ----------------
    if (WEB_DIST_DIR / "assets").is_dir():
        app.mount("/assets", StaticFiles(directory=str(WEB_DIST_DIR / "assets")), name="web-assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str) -> Any:
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="请求的接口路径不存在")
        if WEB_DIST_DIR.is_dir():
            if full_path:
                cand = (WEB_DIST_DIR / full_path).resolve()
                if str(cand).startswith(str(WEB_DIST_DIR.resolve())) and cand.is_file():
                    return FileResponse(cand)
            index_fp = WEB_DIST_DIR / "index.html"
            if index_fp.is_file():
                return FileResponse(index_fp, headers={"Cache-Control": "no-cache, must-revalidate"})
        return JSONResponse({"status": "ready", "message": "后端服务运行中，前端静态资源待构建"})

    return app


app = create_app()


if __name__ == "__main__":
    uvicorn.run("backend.app:app", host="127.0.0.1", port=8000, reload=False)
