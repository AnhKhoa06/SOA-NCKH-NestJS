"""Tầng CSDL MySQL (`qldatn_ai`) cho AI Service: KetQuaTuongDong, ProcessedEvent, OutboxEvent."""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import (
    DateTime,
    Integer,
    Numeric,
    String,
    Text,
    create_engine,
    desc,
    select,
)
from sqlalchemy.engine import Engine
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

logger = logging.getLogger(__name__)


class Base(DeclarativeBase):
    pass


class KetQuaTuongDongRow(Base):
    """Bảng lưu lịch sử kết quả kiểm tra trùng lặp đề tài (FR-32)."""

    __tablename__ = "KetQuaTuongDong"

    ma_ket_qua: Mapped[int] = mapped_column(
        "MaKetQua", Integer, primary_key=True, autoincrement=True
    )
    ma_de_tai: Mapped[int | None] = mapped_column("MaDeTai", Integer, nullable=True, index=True)
    ten_de_tai: Mapped[str] = mapped_column("TenDeTai", String(255), nullable=False)
    muc_trung: Mapped[str] = mapped_column("MucTrung", String(30), nullable=False, index=True)
    diem_cao_nhat: Mapped[float] = mapped_column(
        "DiemCaoNhat", Numeric(5, 4), nullable=False, default=0.0
    )
    danh_sach_tuong_dong: Mapped[str] = mapped_column(
        "DanhSachTuongDong", Text, nullable=False
    )
    nhan_xet: Mapped[str] = mapped_column("NhanXet", Text, nullable=False)
    nguon_nhan_xet: Mapped[str] = mapped_column(
        "NguonNhanXet", String(20), nullable=False, default="MAU"
    )
    mo_hinh_embedding: Mapped[str] = mapped_column(
        "MoHinhEmbedding", String(150), nullable=False
    )
    correlation_id: Mapped[str | None] = mapped_column(
        "CorrelationId", String(64), nullable=True
    )
    ngay_kiem_tra: Mapped[datetime] = mapped_column(
        "NgayKiemTra",
        DateTime,
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )

    def to_dict(self) -> dict[str, Any]:
        try:
            items = json.loads(self.danh_sach_tuong_dong)
        except Exception:
            items = []
        ts = self.ngay_kiem_tra
        if ts.tzinfo is None:
            ts = ts.replace(tzinfo=timezone.utc)
        return {
            "maKetQua": self.ma_ket_qua,
            "maDeTai": self.ma_de_tai,
            "tenDeTai": self.ten_de_tai,
            "mucTrung": self.muc_trung,
            "diemCaoNhat": round(float(self.diem_cao_nhat), 4),
            "danhSachTuongDong": items,
            "nhanXet": self.nhan_xet,
            "nguonNhanXet": self.nguon_nhan_xet,
            "moHinhEmbedding": self.mo_hinh_embedding,
            "correlationId": self.correlation_id,
            "ngayKiemTra": ts.isoformat(),
        }


class ProcessedEventRow(Base):
    """Bảng theo dõi sự kiện đã xử lý để chống trùng lặp (idempotent consumer)."""

    __tablename__ = "ProcessedEvent"

    event_id: Mapped[str] = mapped_column("EventId", String(36), primary_key=True)
    event_type: Mapped[str] = mapped_column("EventType", String(100), nullable=False)
    processed_at: Mapped[datetime] = mapped_column(
        "ProcessedAt",
        DateTime,
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )


class OutboxEventRow(Base):
    """Bảng Outbox để phát EV-13 (KetQuaKiemTraTrung) tin cậy sang RabbitMQ."""

    __tablename__ = "OutboxEvent"

    id: Mapped[str] = mapped_column("Id", String(36), primary_key=True)
    event_type: Mapped[str] = mapped_column("EventType", String(100), nullable=False)
    routing_key: Mapped[str] = mapped_column("RoutingKey", String(100), nullable=False)
    payload: Mapped[str] = mapped_column("Payload", Text, nullable=False)
    status: Mapped[str] = mapped_column("Status", String(20), nullable=False, default="PENDING")
    attempts: Mapped[int] = mapped_column("Attempts", Integer, nullable=False, default=0)
    last_error: Mapped[str | None] = mapped_column("LastError", Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        "CreatedAt",
        DateTime,
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )
    sent_at: Mapped[datetime | None] = mapped_column("SentAt", DateTime, nullable=True)


class AiRepository:
    """Kho lưu trữ quan hệ (MySQL `qldatn_ai` hoặc SQLite cho kiểm thử)."""

    def __init__(self, database_url: str, create_tables: bool = False) -> None:
        connect_args: dict[str, Any] = {}
        if database_url.startswith("sqlite"):
            connect_args["check_same_thread"] = False
        self.engine: Engine = create_engine(
            database_url,
            pool_pre_ping=True,
            future=True,
            connect_args=connect_args,
        )
        self._session_factory = sessionmaker(
            bind=self.engine,
            expire_on_commit=False,
            class_=Session,
        )
        if create_tables:
            Base.metadata.create_all(self.engine)

    def ensure_tables(self) -> None:
        """Tạo bảng nếu chưa tồn tại (hữu ích khi kiểm thử hoặc khởi chạy lần đầu)."""
        Base.metadata.create_all(self.engine)

    def ping(self) -> bool:
        try:
            with self.engine.connect() as conn:
                conn.exec_driver_sql("SELECT 1")
            return True
        except SQLAlchemyError as exc:
            logger.warning("Không thể kết nối CSDL qldatn_ai: %s", exc)
            return False

    def is_event_processed(self, event_id: str) -> bool:
        with self._session_factory() as session:
            row = session.get(ProcessedEventRow, event_id)
            return row is not None

    def save_similarity_result(
        self,
        *,
        ma_de_tai: int | None,
        ten_de_tai: str,
        muc_trung: str,
        diem_cao_nhat: float,
        danh_sach_tuong_dong: list[dict[str, Any]],
        nhan_xet: str,
        nguon_nhan_xet: str,
        mo_hinh_embedding: str,
        correlation_id: str | None = None,
        outbox_event: dict[str, Any] | None = None,
        processed_event_id: str | None = None,
        processed_event_type: str | None = None,
    ) -> tuple[dict[str, Any] | None, bool]:
        """Lưu kết quả kiểm tra trùng cùng ProcessedEvent và OutboxEvent trong 1 giao dịch.

        Trả về `(saved_dict, is_duplicate_event)`. Nếu `processed_event_id` đã tồn tại,
        trả về `(None, True)` để bên nhận bỏ qua bản lặp (idempotent).
        """
        with self._session_factory() as session:
            try:
                if processed_event_id:
                    existing = session.get(ProcessedEventRow, processed_event_id)
                    if existing is not None:
                        return None, True
                    session.add(
                        ProcessedEventRow(
                            event_id=processed_event_id,
                            event_type=processed_event_type or "DeTaiCanKiemTraTrung",
                        )
                    )

                row = KetQuaTuongDongRow(
                    ma_de_tai=ma_de_tai,
                    ten_de_tai=ten_de_tai[:255],
                    muc_trung=muc_trung,
                    diem_cao_nhat=round(float(diem_cao_nhat), 4),
                    danh_sach_tuong_dong=json.dumps(
                        danh_sach_tuong_dong, ensure_ascii=False
                    ),
                    nhan_xet=nhan_xet,
                    nguon_nhan_xet=nguon_nhan_xet,
                    mo_hinh_embedding=mo_hinh_embedding,
                    correlation_id=correlation_id,
                )
                session.add(row)

                if outbox_event is not None:
                    session.add(
                        OutboxEventRow(
                            id=outbox_event["id"],
                            event_type=outbox_event["eventType"],
                            routing_key=outbox_event["routingKey"],
                            payload=json.dumps(
                                outbox_event["envelope"], ensure_ascii=False
                            ),
                            status="PENDING",
                        )
                    )

                session.commit()
                session.refresh(row)
                return row.to_dict(), False
            except IntegrityError:
                session.rollback()
                if processed_event_id:
                    return None, True
                raise

    def get_latest_by_topic(self, ma_de_tai: int) -> dict[str, Any] | None:
        with self._session_factory() as session:
            stmt = (
                select(KetQuaTuongDongRow)
                .where(KetQuaTuongDongRow.ma_de_tai == ma_de_tai)
                .order_by(desc(KetQuaTuongDongRow.ngay_kiem_tra), desc(KetQuaTuongDongRow.ma_ket_qua))
                .limit(1)
            )
            row = session.execute(stmt).scalar_one_or_none()
            return row.to_dict() if row else None

    def get_pending_outbox(self, limit: int = 20, max_attempts: int = 5) -> list[dict[str, Any]]:
        with self._session_factory() as session:
            stmt = (
                select(OutboxEventRow)
                .where(
                    OutboxEventRow.status == "PENDING",
                    OutboxEventRow.attempts < max_attempts,
                )
                .order_by(OutboxEventRow.created_at)
                .limit(limit)
            )
            rows = session.execute(stmt).scalars().all()
            return [
                {
                    "id": r.id,
                    "eventType": r.event_type,
                    "routingKey": r.routing_key,
                    "payload": r.payload,
                    "attempts": r.attempts,
                }
                for r in rows
            ]

    def mark_outbox_sent(self, outbox_id: str) -> None:
        with self._session_factory() as session:
            row = session.get(OutboxEventRow, outbox_id)
            if row is not None:
                row.status = "SENT"
                row.sent_at = datetime.now(timezone.utc)
                row.last_error = None
                session.commit()

    def mark_outbox_failed(self, outbox_id: str, error_msg: str, max_attempts: int = 5) -> None:
        with self._session_factory() as session:
            row = session.get(OutboxEventRow, outbox_id)
            if row is not None:
                row.attempts += 1
                row.last_error = error_msg[:1000]
                if row.attempts >= max_attempts:
                    row.status = "FAILED"
                session.commit()

    def close(self) -> None:
        self.engine.dispose()
