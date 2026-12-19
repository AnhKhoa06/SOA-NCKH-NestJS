"""Nghiệp vụ nạp kho vector Chroma từ Topic Service & Academic Service (`POST /ai/nap-kho`, D5)."""

from __future__ import annotations

import logging
import time
from collections import defaultdict
from typing import Any

from app.clients import ServiceHttpClient, UpstreamServiceError
from app.embeddings import (
    EmbeddingService,
    build_lecturer_profile_text,
    build_topic_text,
)
from app.schemas import SyncVectorStoreResponse
from app.vector_store import (
    ChromaVectorStore,
    EXCLUDED_TOPIC_STATUSES,
    LecturerVectorRecord,
    TopicVectorRecord,
)

logger = logging.getLogger(__name__)


def _norm_code(value: Any) -> str:
    return str(value or "").strip().upper()


class VectorSyncService:
    """Đồng bộ toàn bộ đề tài từ Topic Service (và hồ sơ giảng viên từ Academic) vào Chroma.

    Chạy được lặp lại nhiều lần (idempotent):
    - `lam_sach_truoc=True` (mặc định): làm sạch collection cũ trước khi nạp lại từ dữ liệu thật,
      đảm bảo không còn dữ liệu mẫu thừa hoặc đề tài đã xóa mềm.
    - `lam_sach_truoc=False`: upsert trực tiếp vào collection hiện có theo `maDeTai`/`maGV`.
    """

    def __init__(
        self,
        *,
        http_client: ServiceHttpClient,
        embedder: EmbeddingService,
        vector_store: ChromaVectorStore,
    ) -> None:
        self.http_client = http_client
        self.embedder = embedder
        self.vector_store = vector_store

    async def sync(
        self,
        *,
        authorization: str | None = None,
        correlation_id: str | None = None,
        lam_sach_truoc: bool = True,
        nap_giang_vien: bool = True,
    ) -> SyncVectorStoreResponse:
        started = time.perf_counter()
        warnings: list[str] = []

        # 1. Kéo toàn bộ đề tài từ Topic Service (lỗi -> 503)
        topics = await self.http_client.list_topics(
            authorization=authorization,
            correlation_id=correlation_id,
        )

        if lam_sach_truoc:
            self.vector_store.clear_topics()

        valid_topics = [
            t
            for t in topics
            if t.get("maDeTai") is not None and str(t.get("tenDeTai") or "").strip()
        ]

        so_de_tai_da_nap = 0
        if valid_topics:
            topic_docs = [
                build_topic_text(
                    str(t.get("tenDeTai") or ""),
                    t.get("moTa"),
                    t.get("tuKhoa"),
                )
                for t in valid_topics
            ]
            topic_vecs = self.embedder.encode_documents(topic_docs)
            topic_records = [
                TopicVectorRecord(
                    ma_de_tai=int(t["maDeTai"]),
                    ten_de_tai=str(t["tenDeTai"]).strip(),
                    document=doc,
                    embedding=vec,
                    ma_nganh=_norm_code(t.get("maNganh")),
                    trang_thai=_norm_code(t.get("trangThai") or "CHO_DUYET"),
                    ma_gv=_norm_code(t.get("maGV")),
                    tu_khoa=str(t.get("tuKhoa") or "").strip(),
                )
                for t, doc, vec in zip(valid_topics, topic_docs, topic_vecs)
            ]
            so_de_tai_da_nap = self.vector_store.upsert_topics_batch(topic_records)

        # 2. Đồng bộ collection `chuyen_mon_giang_vien` (nếu bật)
        so_giang_vien_da_nap = 0
        if nap_giang_vien:
            try:
                lecturers = await self.http_client.list_active_lecturers(
                    authorization=authorization,
                    correlation_id=correlation_id,
                )
                if lam_sach_truoc:
                    self.vector_store.clear_lecturers()

                topics_by_gv: dict[str, list[dict[str, Any]]] = defaultdict(list)
                for t in valid_topics:
                    gv_code = _norm_code(t.get("maGV"))
                    status = _norm_code(t.get("trangThai"))
                    if gv_code and status not in EXCLUDED_TOPIC_STATUSES:
                        topics_by_gv[gv_code].append(t)

                gv_docs: list[str] = []
                gv_meta: list[tuple[str, str, str, int, str]] = []
                for gv in lecturers:
                    gv_code = _norm_code(gv.get("maGV"))
                    if not gv_code:
                        continue
                    ho_ten = str(gv.get("hoTen") or gv_code).strip()
                    ma_khoa = _norm_code(gv.get("maKhoa"))
                    gv_topics = topics_by_gv.get(gv_code, [])
                    if not gv_topics:
                        continue
                    titles = [str(t.get("tenDeTai") or "") for t in gv_topics]
                    kws: list[str] = []
                    seen_kw: set[str] = set()
                    for t in gv_topics:
                        for part in str(t.get("tuKhoa") or "").split(","):
                            kw = part.strip()
                            if kw and kw.lower() not in seen_kw:
                                seen_kw.add(kw.lower())
                                kws.append(kw)
                    doc = build_lecturer_profile_text(ho_ten, titles, kws)
                    gv_docs.append(doc)
                    gv_meta.append(
                        (gv_code, ho_ten, ma_khoa, len(gv_topics), ", ".join(kws[:15]))
                    )

                if gv_docs:
                    gv_vecs = self.embedder.encode_documents(gv_docs)
                    gv_records = [
                        LecturerVectorRecord(
                            ma_gv=gv_code,
                            ho_ten=ho_ten,
                            ma_khoa=ma_khoa,
                            document=doc,
                            embedding=vec,
                            so_de_tai=so_dt,
                            tu_khoa=tu_khoa,
                        )
                        for (gv_code, ho_ten, ma_khoa, so_dt, tu_khoa), doc, vec in zip(
                            gv_meta, gv_docs, gv_vecs
                        )
                    ]
                    so_giang_vien_da_nap = self.vector_store.upsert_lecturers_batch(
                        gv_records
                    )
            except UpstreamServiceError as exc:
                msg = f"Đã nạp đề tài nhưng chưa đồng bộ được hồ sơ giảng viên: {exc.message}"
                logger.warning(msg)
                warnings.append(msg)

        elapsed = round(time.perf_counter() - started, 2)
        return SyncVectorStoreResponse(
            tongDeTaiTuTopic=len(topics),
            soDeTaiDaNap=so_de_tai_da_nap,
            soGiangVienDaNap=so_giang_vien_da_nap,
            daLamSachTruoc=lam_sach_truoc,
            thoiGianGiay=elapsed,
            khoVector=self.vector_store.stats(),
            canhBao=warnings,
        )
