"""Nghiệp vụ kiểm tra trùng lặp đề tài bằng RAG (FR-32, D3)."""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any, Awaitable, Callable
from uuid import uuid4

from app.config import Settings
from app.database import AiRepository
from app.embeddings import EmbeddingService, build_topic_text
from app.llm import CommentaryGenerator
from app.schemas import CheckDuplicateResponse, SimilarTopicItem
from app.vector_store import ChromaVectorStore, TopicVectorRecord

logger = logging.getLogger(__name__)

EV12_TYPE = "DeTaiCanKiemTraTrung"
EV12_ROUTING_KEY = "detai.check_requested"
EV13_TYPE = "KetQuaKiemTraTrung"
EV13_ROUTING_KEY = "detai.check_result"
PRODUCER_NAME = "ai-service"

PublishFn = Callable[[str, dict[str, Any]], Awaitable[bool]]


def build_ev13_envelope(
    *,
    ma_de_tai: int,
    ten_de_tai: str,
    muc_trung: str,
    diem_cao_nhat: float,
    danh_sach_tuong_dong: list[dict[str, Any]],
    nhan_xet: str,
    nguon_nhan_xet: str,
    correlation_id: str | None = None,
    event_id: str | None = None,
) -> dict[str, Any]:
    """Tạo EventEnvelope chuẩn cho EV-13 (`KetQuaKiemTraTrung`, khớp libs/events)."""
    return {
        "eventId": event_id or str(uuid4()),
        "eventType": EV13_TYPE,
        "version": 1,
        "occurredAt": datetime.now(timezone.utc).isoformat(),
        "producer": PRODUCER_NAME,
        "correlationId": correlation_id,
        "data": {
            "maDeTai": int(ma_de_tai),
            "tenDeTai": ten_de_tai,
            "mucTrung": muc_trung,
            "diemCaoNhat": round(float(diem_cao_nhat), 4),
            "danhSachTuongDong": danh_sach_tuong_dong,
            "nhanXet": nhan_xet,
            "nguonNhanXet": nguon_nhan_xet,
        },
    }


class DuplicateCheckService:
    """Điều phối đầy đủ 7 bước của D3 (FR-32):

    1. Nhận yêu cầu từ `POST /ai/kiem-tra-trung` hoặc sự kiện EV-12 (`q.ai`).
    2. Chuyển (tên, mô tả, từ khóa) thành vector; truy vấn Top-K trong Chroma,
       loại chính đề tài đang xét và đề tài `BI_TU_CHOI`, `DA_HUY`.
    3. Phân loại mức trùng `CAO` / `TRUNG_BINH` / `THAP` theo `DUP_HIGH`, `DUP_MEDIUM`.
    4. Sinh nhận xét RAG có trích dẫn mã đề tài qua LLM (nếu bật) hoặc
    5. Chuyển sang nhận xét theo mẫu khi LLM tắt/lỗi/timeout (NFR-16).
    6. Lưu `KetQuaTuongDong` (CSDL `qldatn_ai`), nạp đề tài vào Chroma, phát EV-13.
    7. Trả về đúng đầu ra: mức, điểm cao nhất, danh sách, nhận xét, nguồn (`LLM`/`MAU`).
    """

    def __init__(
        self,
        *,
        settings: Settings,
        embedder: EmbeddingService,
        vector_store: ChromaVectorStore,
        commentary_generator: CommentaryGenerator,
        repository: AiRepository | None = None,
        publisher: PublishFn | None = None,
    ) -> None:
        self.settings = settings
        self.embedder = embedder
        self.vector_store = vector_store
        self.commentary_generator = commentary_generator
        self.repository = repository
        self.publisher = publisher

    def set_publisher(self, publisher: PublishFn | None) -> None:
        self.publisher = publisher

    def classify_level(self, max_score: float) -> str:
        if max_score >= self.settings.dup_high:
            return "CAO"
        if max_score >= self.settings.dup_medium:
            return "TRUNG_BINH"
        return "THAP"

    async def check_duplicate(
        self,
        *,
        ten_de_tai: str,
        mo_ta: str | None = None,
        tu_khoa: str | None = None,
        ma_de_tai: int | None = None,
        ma_nganh: str | None = None,
        ma_gv: str | None = None,
        trang_thai: str = "CHO_DUYET",
        top_k: int | None = None,
        persist: bool = False,
        correlation_id: str | None = None,
        processed_event_id: str | None = None,
        processed_event_type: str | None = None,
    ) -> CheckDuplicateResponse:
        k = top_k if top_k is not None else self.settings.ai_top_k
        topic_text = build_topic_text(ten_de_tai, mo_ta, tu_khoa)

        # Bước 2: Sinh vector truy vấn và tìm Top-K trong kho vector Chroma
        query_vec = self.embedder.encode_query(topic_text)
        kho_rong = self.vector_store.count_topics() == 0

        raw_matches = (
            []
            if kho_rong
            else self.vector_store.search_similar_topics(
                query_embedding=query_vec,
                top_k=k,
                exclude_ma_de_tai=ma_de_tai,
            )
        )

        # Bước 3: Tính điểm cao nhất và phân loại mức trùng
        if not raw_matches:
            diem_cao_nhat = 0.0
            muc_trung = "THAP"
        else:
            diem_cao_nhat = round(float(raw_matches[0]["diem"]), 4)
            muc_trung = self.classify_level(diem_cao_nhat)

        similar_items = [
            SimilarTopicItem(
                maDeTai=int(m["maDeTai"]),
                tenDeTai=str(m["tenDeTai"]),
                diem=round(float(m["diem"]), 4),
                maNganh=str(m.get("maNganh", "")),
                trangThai=str(m.get("trangThai", "")),
            )
            for m in raw_matches
        ]
        similar_dicts = [item.model_dump() for item in similar_items]

        # Bước 4 & 5: Sinh nhận xét (LLM có căn cứ trích dẫn hoặc nhận xét theo mẫu)
        nhan_xet, nguon_nhan_xet = await self.commentary_generator.generate(
            ten_de_tai=ten_de_tai,
            mo_ta=mo_ta,
            tu_khoa=tu_khoa,
            muc_trung=muc_trung,
            diem_cao_nhat=diem_cao_nhat,
            similar_topics=raw_matches,
            kho_rong=kho_rong or len(raw_matches) == 0,
        )

        ma_ket_qua: int | None = None
        da_luu_kho_vector = False

        # Bước 6: Nếu là luồng chính thức (EV-12 hoặc luuKetQua=true):
        # lưu bảng KetQuaTuongDong + Outbox EV-13, thêm đề tài vào Chroma, phát EV-13
        if persist:
            ev13_outbox: dict[str, Any] | None = None
            if ma_de_tai is not None:
                outbox_id = str(uuid4())
                envelope = build_ev13_envelope(
                    ma_de_tai=ma_de_tai,
                    ten_de_tai=ten_de_tai,
                    muc_trung=muc_trung,
                    diem_cao_nhat=diem_cao_nhat,
                    danh_sach_tuong_dong=similar_dicts,
                    nhan_xet=nhan_xet,
                    nguon_nhan_xet=nguon_nhan_xet,
                    correlation_id=correlation_id,
                    event_id=outbox_id,
                )
                ev13_outbox = {
                    "id": outbox_id,
                    "eventType": EV13_TYPE,
                    "routingKey": EV13_ROUTING_KEY,
                    "envelope": envelope,
                }

            is_dup_event = False
            if self.repository is not None:
                saved, is_dup_event = self.repository.save_similarity_result(
                    ma_de_tai=ma_de_tai,
                    ten_de_tai=ten_de_tai,
                    muc_trung=muc_trung,
                    diem_cao_nhat=diem_cao_nhat,
                    danh_sach_tuong_dong=similar_dicts,
                    nhan_xet=nhan_xet,
                    nguon_nhan_xet=nguon_nhan_xet,
                    mo_hinh_embedding=self.embedder.model_name,
                    correlation_id=correlation_id,
                    outbox_event=ev13_outbox,
                    processed_event_id=processed_event_id,
                    processed_event_type=processed_event_type,
                )
                if saved is not None:
                    ma_ket_qua = int(saved["maKetQua"])

            if not is_dup_event:
                # Chỉ nạp vào kho vector nếu có maDeTai hợp lệ
                if ma_de_tai is not None:
                    doc_vec = self.embedder.encode_documents([topic_text])[0]
                    self.vector_store.upsert_topic(
                        TopicVectorRecord(
                            ma_de_tai=ma_de_tai,
                            ten_de_tai=ten_de_tai,
                            document=topic_text,
                            embedding=doc_vec,
                            ma_nganh=ma_nganh or "",
                            trang_thai=trang_thai or "CHO_DUYET",
                            ma_gv=ma_gv or "",
                            tu_khoa=tu_khoa or "",
                        )
                    )
                    da_luu_kho_vector = True

                # Phát ngay EV-13 (nếu RabbitMQ sẵn sàng); lỗi thì Outbox worker sẽ gửi lại
                if ev13_outbox is not None and self.publisher is not None:
                    try:
                        published = await self.publisher(
                            EV13_ROUTING_KEY, ev13_outbox["envelope"]
                        )
                        if published and self.repository is not None:
                            self.repository.mark_outbox_sent(ev13_outbox["id"])
                    except Exception as exc:
                        logger.warning("Phát ngay EV-13 thất bại (sẽ thử lại qua Outbox): %s", exc)
                        if self.repository is not None:
                            self.repository.mark_outbox_failed(ev13_outbox["id"], str(exc))

        return CheckDuplicateResponse(
            maDeTai=ma_de_tai,
            mucTrung=muc_trung,  # type: ignore[arg-type]
            diemCaoNhat=diem_cao_nhat,
            danhSachTuongDong=similar_items,
            nhanXet=nhan_xet,
            nguonNhanXet=nguon_nhan_xet,  # type: ignore[arg-type]
            maKetQua=ma_ket_qua,
            daLuuKhoVector=da_luu_kho_vector,
        )

    async def handle_ev12_event(self, envelope: dict[str, Any]) -> CheckDuplicateResponse | None:
        """Xử lý sự kiện EV-12 (`DeTaiCanKiemTraTrung`) từ hàng đợi `q.ai` (idempotent)."""
        event_id = str(envelope.get("eventId") or "").strip()
        event_type = str(envelope.get("eventType") or EV12_TYPE).strip()
        correlation_id = envelope.get("correlationId")
        data = envelope.get("data") or {}

        if not event_id:
            raise ValueError("Sự kiện EV-12 thiếu trường eventId.")

        if event_type != EV12_TYPE:
            logger.info("Bỏ qua sự kiện không phải EV-12 trên q.ai: %s", event_type)
            return None

        # Kiểm tra nhanh idempotent trước khi tốn chi phí embedding/LLM
        if self.repository is not None and self.repository.is_event_processed(event_id):
            logger.info("Bỏ qua sự kiện EV-12 trùng lặp (eventId=%s).", event_id)
            return None

        raw_id = data.get("maDeTai")
        if raw_id is None:
            raise ValueError("Sự kiện EV-12 thiếu data.maDeTai.")
        ma_de_tai = int(raw_id)

        ten_de_tai = str(data.get("tenDeTai") or "").strip()
        if not ten_de_tai:
            raise ValueError("Sự kiện EV-12 thiếu data.tenDeTai.")

        return await self.check_duplicate(
            ten_de_tai=ten_de_tai,
            mo_ta=data.get("moTa"),
            tu_khoa=data.get("tuKhoa"),
            ma_de_tai=ma_de_tai,
            ma_nganh=data.get("maNganh"),
            ma_gv=data.get("maGV"),
            trang_thai=str(data.get("trangThai") or "CHO_DUYET"),
            persist=True,
            correlation_id=str(correlation_id) if correlation_id else None,
            processed_event_id=event_id,
            processed_event_type=event_type,
        )
