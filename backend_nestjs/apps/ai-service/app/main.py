"""Ứng dụng FastAPI cho AI Service (cổng 3007) — SOA-NCKH."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Any

from fastapi import Body, Depends, FastAPI, HTTPException, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, RedirectResponse

from app.auth import CurrentUser, require_roles
from app.clients import ServiceHttpClient, UpstreamNotFoundError, UpstreamServiceError
from app.config import Settings, get_settings
from app.council_service import CouncilRecommendationService
from app.database import AiRepository
from app.duplicate_service import DuplicateCheckService
from app.embeddings import EmbeddingService
from app.llm import CommentaryGenerator
from app.rabbitmq import RabbitMqBridge
from app.schemas import (
    CheckDuplicateRequest,
    CheckDuplicateResponse,
    CouncilRecommendResponse,
    SyncVectorStoreRequest,
    SyncVectorStoreResponse,
)
from app.sync_service import VectorSyncService
from app.vector_store import ChromaVectorStore

logger = logging.getLogger(__name__)

STATUS_CODE_MAP = {
    400: "DU_LIEU_KHONG_HOP_LE",
    401: "CHUA_XAC_THUC",
    403: "KHONG_CO_QUYEN",
    404: "KHONG_TIM_THAY",
    409: "XUNG_DOT",
    422: "KHONG_DAT_DIEU_KIEN",
    429: "QUA_NHIEU_YEU_CAU",
    503: "DICH_VU_KHONG_PHAN_HOI",
}


def _error_response(
    request: Request,
    status_code: int,
    code: str,
    message: str,
    details: Any = None,
) -> JSONResponse:
    correlation_id = request.headers.get("x-correlation-id")
    return JSONResponse(
        status_code=status_code,
        content={
            "statusCode": status_code,
            "code": code,
            "message": message,
            "details": details,
            "path": str(request.url.path),
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "correlationId": correlation_id,
        },
    )


def create_app(
    *,
    settings: Settings | None = None,
    vector_store: ChromaVectorStore | None = None,
    embedder: EmbeddingService | None = None,
    repository: AiRepository | None = None,
    commentary_generator: CommentaryGenerator | None = None,
    http_client: ServiceHttpClient | None = None,
    rabbitmq_bridge: RabbitMqBridge | None = None,
    enable_rabbitmq: bool | None = None,
) -> FastAPI:
    cfg = settings or get_settings()

    store = vector_store or ChromaVectorStore(
        persist_dir=cfg.chroma_persist_dir,
        topics_collection_name=cfg.chroma_collection_topics,
        lecturers_collection_name=cfg.chroma_collection_lecturers,
    )
    emb = embedder or EmbeddingService(model_name=cfg.embedding_model)
    repo = repository if repository is not None else AiRepository(cfg.sqlalchemy_database_url)
    commentator = commentary_generator or CommentaryGenerator(cfg)
    upstream_client = http_client or ServiceHttpClient(cfg)

    use_rmq = cfg.rabbitmq_enabled if enable_rabbitmq is None else enable_rabbitmq
    rmq = rabbitmq_bridge
    if rmq is None and use_rmq:
        rmq = RabbitMqBridge(cfg, repository=repo)

    dup_service = DuplicateCheckService(
        settings=cfg,
        embedder=emb,
        vector_store=store,
        commentary_generator=commentator,
        repository=repo,
        publisher=rmq.publish if rmq is not None else None,
    )
    council_service = CouncilRecommendationService(
        http_client=upstream_client,
        embedder=emb,
        vector_store=store,
    )
    sync_service = VectorSyncService(
        http_client=upstream_client,
        embedder=emb,
        vector_store=store,
    )

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        if rmq is not None:
            await rmq.start(dup_service.handle_ev12_event)
        try:
            yield
        finally:
            if rmq is not None:
                await rmq.stop()

    app = FastAPI(
        title="SOA-NCKH AI Service",
        description=(
            "Dịch vụ AI hỗ trợ kiểm tra trùng lặp đề tài (RAG - FR-32) "
            "và gợi ý thành viên hội đồng (FR-33). Kết quả chỉ mang tính tham khảo (BR-22)."
        ),
        version="1.0.0",
        docs_url="/api-docs",
        openapi_url="/openapi.json",
        lifespan=lifespan,
    )

    app.state.settings = cfg
    app.state.vector_store = store
    app.state.embedder = emb
    app.state.repository = repo
    app.state.http_client = upstream_client
    app.state.duplicate_service = dup_service
    app.state.council_service = council_service
    app.state.sync_service = sync_service
    app.state.rabbitmq = rmq

    # ------------------------------------------------------------------
    # Bộ lọc lỗi thống nhất theo SRS 7.5 (khớp AllExceptionsFilter)
    # ------------------------------------------------------------------
    @app.exception_handler(UpstreamNotFoundError)
    async def upstream_not_found_handler(
        request: Request, exc: UpstreamNotFoundError
    ) -> JSONResponse:
        return _error_response(request, 404, exc.code, exc.message)

    @app.exception_handler(UpstreamServiceError)
    async def upstream_service_error_handler(
        request: Request, exc: UpstreamServiceError
    ) -> JSONResponse:
        return _error_response(
            request,
            503,
            "DICH_VU_KHONG_PHAN_HOI",
            exc.message,
            details=exc.detail or None,
        )

    @app.exception_handler(HTTPException)
    async def http_exception_handler(request: Request, exc: HTTPException) -> JSONResponse:
        code = STATUS_CODE_MAP.get(exc.status_code, "LOI_HE_THONG")
        message = "Yêu cầu không hợp lệ."
        details: Any = None
        if isinstance(exc.detail, dict):
            code = str(exc.detail.get("code") or code)
            message = str(exc.detail.get("message") or message)
            details = exc.detail.get("details")
        elif isinstance(exc.detail, str):
            message = exc.detail
        return _error_response(request, exc.status_code, code, message, details)

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        details = [
            {
                "field": ".".join(str(loc) for loc in err.get("loc", [])),
                "message": err.get("msg", "Giá trị không hợp lệ"),
            }
            for err in exc.errors()
        ]
        return _error_response(
            request,
            400,
            "DU_LIEU_KHONG_HOP_LE",
            "Dữ liệu đầu vào không hợp lệ.",
            details=details,
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Lỗi chưa xử lý tại %s %s", request.method, request.url.path)
        return _error_response(
            request,
            500,
            "LOI_HE_THONG",
            "Đã xảy ra lỗi nội bộ tại AI Service.",
            details=str(exc),
        )

    # ------------------------------------------------------------------
    # Endpoints nền tảng, tài liệu OpenAPI & sức khỏe (công khai)
    # ------------------------------------------------------------------
    @app.get("/docs", include_in_schema=False)
    async def redirect_docs() -> RedirectResponse:
        return RedirectResponse(url="/api-docs")

    @app.get("/api-docs-json", include_in_schema=False)
    async def openapi_alias() -> dict[str, Any]:
        return app.openapi()

    @app.get("/health")
    @app.get("/ai/health")
    async def health_check() -> dict[str, Any]:
        return {
            "status": "ok",
            "service": "ai-service",
            "embeddingModel": cfg.embedding_model,
            "llmEnabled": cfg.ai_llm_enabled,
            "thresholds": {
                "dupHigh": cfg.dup_high,
                "dupMedium": cfg.dup_medium,
            },
            "vectorStore": store.stats(),
            "rabbitmqConnected": rmq.is_connected if rmq is not None else False,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }

    @app.get("/ai/kho-vector/thong-ke")
    async def vector_store_stats() -> dict[str, Any]:
        return {
            "service": "ai-service",
            "persistDir": cfg.chroma_persist_dir,
            **store.stats(),
        }

    # ------------------------------------------------------------------
    # D3 — Kiểm tra trùng lặp đề tài bằng RAG (FR-32, GV / QTV)
    # ------------------------------------------------------------------
    @app.post("/ai/kiem-tra-trung", response_model=CheckDuplicateResponse)
    async def check_duplicate_topic(
        payload: CheckDuplicateRequest,
        request: Request,
        user: CurrentUser = Depends(require_roles("GV", "QTV")),
    ) -> CheckDuplicateResponse:
        correlation_id = request.headers.get("x-correlation-id")
        ma_gv = payload.maGV or (user.ma_dinh_danh if user.role == "GV" else None)

        return await dup_service.check_duplicate(
            ten_de_tai=payload.tenDeTai,
            mo_ta=payload.moTa,
            tu_khoa=payload.tuKhoa,
            ma_de_tai=payload.maDeTai,
            ma_nganh=payload.maNganh,
            ma_gv=ma_gv,
            trang_thai=payload.trangThai,
            top_k=payload.topK,
            persist=payload.luuKetQua,
            correlation_id=correlation_id,
        )

    @app.get("/ai/ket-qua-trung/{ma_de_tai}")
    async def get_latest_duplicate_result(
        ma_de_tai: int,
        _user: CurrentUser = Depends(require_roles("GV", "QTV")),
    ) -> dict[str, Any]:
        """Tra cứu kết quả kiểm tra trùng gần nhất đã lưu trong `qldatn_ai` theo mã đề tài."""
        if ma_de_tai < 1:
            raise HTTPException(
                status_code=400,
                detail={
                    "code": "DU_LIEU_KHONG_HOP_LE",
                    "message": "Mã đề tài phải lớn hơn 0.",
                },
            )
        try:
            saved = repo.get_latest_by_topic(ma_de_tai)
        except Exception as exc:
            raise HTTPException(
                status_code=503,
                detail={
                    "code": "DICH_VU_KHONG_PHAN_HOI",
                    "message": "Không thể truy vấn cơ sở dữ liệu qldatn_ai.",
                    "details": str(exc),
                },
            )
        if saved is None:
            raise HTTPException(
                status_code=404,
                detail={
                    "code": "KHONG_TIM_THAY",
                    "message": f"Chưa có kết quả kiểm tra trùng cho đề tài #{ma_de_tai}.",
                },
            )
        return saved

    # ------------------------------------------------------------------
    # D4 — Gợi ý thành viên hội đồng (FR-33, chỉ QTV)
    # ------------------------------------------------------------------
    @app.get("/ai/goi-y-hoi-dong", response_model=CouncilRecommendResponse)
    async def recommend_council(
        request: Request,
        maDeTai: int = Query(..., ge=1, description="Mã đề tài cần lập hội đồng nghiệm thu"),
        soNguoi: int = Query(8, ge=1, le=50, description="Số giảng viên gợi ý tối đa"),
        _user: CurrentUser = Depends(require_roles("QTV")),
    ) -> CouncilRecommendResponse:
        return await council_service.recommend(
            ma_de_tai=maDeTai,
            so_nguoi=soNguoi,
            authorization=request.headers.get("authorization"),
            correlation_id=request.headers.get("x-correlation-id"),
        )

    # ------------------------------------------------------------------
    # D5 — Nạp kho vector Chroma từ Topic & Academic (chỉ QTV)
    # ------------------------------------------------------------------
    @app.post("/ai/nap-kho", response_model=SyncVectorStoreResponse)
    async def sync_vector_store(
        request: Request,
        payload: SyncVectorStoreRequest | None = Body(default=None),
        _user: CurrentUser = Depends(require_roles("QTV")),
    ) -> SyncVectorStoreResponse:
        opts = payload or SyncVectorStoreRequest()
        return await sync_service.sync(
            authorization=request.headers.get("authorization"),
            correlation_id=request.headers.get("x-correlation-id"),
            lam_sach_truoc=opts.lamSachTruoc,
            nap_giang_vien=opts.napGiangVien,
        )

    return app


app = create_app()
