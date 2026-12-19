"""Kiểm thử D1 (bộ dữ liệu & logic benchmark) và D6 (chịu lỗi Outbox/DLQ khi RabbitMQ gián đoạn)."""

from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path
from typing import Any
from unittest.mock import AsyncMock

from app.config import Settings
from app.database import AiRepository
from app.duplicate_service import DuplicateCheckService, EV12_TYPE, EV13_ROUTING_KEY
from app.llm import CommentaryGenerator
from app.rabbitmq import RabbitMqBridge
from app.vector_store import ChromaVectorStore, TopicVectorRecord

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from scripts.benchmark_embeddings import (
    classify,
    evaluate_thresholds,
    grid_search_thresholds,
)


def _unit(values: list[float]) -> list[float]:
    norm = sum(v * v for v in values) ** 0.5
    return [v / norm for v in values]


class _SimpleEmbedder:
    model_name = "mock-resilience-embedder"

    def encode_query(self, text: str) -> list[float]:
        return _unit([1.0, 0.0, 0.0])

    def encode_documents(self, texts: list[str]) -> list[list[float]]:
        return [_unit([1.0, 0.0, 0.0]) for _ in texts]


def test_d1_sample_dataset_integrity_and_benchmark_metrics() -> None:
    dataset_path = ROOT_DIR / "data" / "sample_topics.json"
    with dataset_path.open("r", encoding="utf-8") as f:
        data = json.load(f)

    topics = data["topics"]
    pairs = data["evaluation_pairs"]

    # Yêu cầu D1: 50-100 đề tài mẫu có đủ cặp trùng, gần giống, khác hẳn
    assert 50 <= len(topics) <= 100
    topic_ids = {t["maDeTai"] for t in topics}
    assert len(topic_ids) == len(topics)

    label_counts = {"TRUNG": 0, "GAN_GIONG": 0, "KHAC_HAN": 0}
    for pair in pairs:
        assert pair["targetMaDeTai"] in topic_ids
        assert pair["label"] in label_counts
        label_counts[pair["label"]] += 1

    assert label_counts["TRUNG"] >= 10
    assert label_counts["GAN_GIONG"] >= 10
    assert label_counts["KHAC_HAN"] >= 10

    # Kiểm tra hàm phân loại và tối ưu ngưỡng
    assert classify(0.85, 0.80, 0.60) == "TRUNG"
    assert classify(0.65, 0.80, 0.60) == "GAN_GIONG"
    assert classify(0.30, 0.80, 0.60) == "KHAC_HAN"

    synthetic = [
        {"label": "TRUNG", "score": 0.92},
        {"label": "TRUNG", "score": 0.86},
        {"label": "GAN_GIONG", "score": 0.68},
        {"label": "GAN_GIONG", "score": 0.62},
        {"label": "KHAC_HAN", "score": 0.25},
        {"label": "KHAC_HAN", "score": 0.18},
    ]
    eval_res = evaluate_thresholds(synthetic, 0.80, 0.60)
    assert eval_res["accuracy"] == 1.0
    assert eval_res["f1Dup"] == 1.0

    best = grid_search_thresholds(synthetic)
    assert best["accuracy"] == 1.0


def test_d6_outbox_retains_ev13_when_publish_fails_and_flushes_on_recovery(
    tmp_path: Path,
) -> None:
    cfg = Settings(
        dup_high=0.80,
        dup_medium=0.60,
        ai_llm_enabled=False,
        chroma_persist_dir=str(tmp_path / "chroma_d6"),
        rabbitmq_enabled=False,
        database_url=f"sqlite:///{(tmp_path / 'qldatn_ai_d6.db').as_posix()}",
    )
    store = ChromaVectorStore(persist_dir=cfg.chroma_persist_dir)
    repo = AiRepository(cfg.sqlalchemy_database_url, create_tables=True)
    try:
        store.upsert_topic(
            TopicVectorRecord(
                ma_de_tai=1,
                ten_de_tai="Đề tài gốc",
                document="Đề tài gốc",
                embedding=_unit([1.0, 0.0, 0.0]),
                ma_nganh="KTPM",
                trang_thai="DA_NGHIEM_THU",
            )
        )

        # Giả lập RabbitMQ tạm lỗi khi đang xử lý EV-12
        async def failing_publisher(_rk: str, _env: dict[str, Any]) -> bool:
            raise ConnectionError("RabbitMQ temporarily unavailable")

        svc = DuplicateCheckService(
            settings=cfg,
            embedder=_SimpleEmbedder(),  # type: ignore[arg-type]
            vector_store=store,
            commentary_generator=CommentaryGenerator(cfg),
            repository=repo,
            publisher=failing_publisher,
        )

        ev12 = {
            "eventId": "ev12-resilience-001",
            "eventType": EV12_TYPE,
            "version": 1,
            "occurredAt": "2026-12-19T06:00:00Z",
            "producer": "topic-service",
            "correlationId": "corr-d6",
            "data": {
                "maDeTai": 501,
                "tenDeTai": "Đề tài kiểm tra bù khi RabbitMQ phục hồi",
                "maNganh": "KTPM",
                "trangThai": "CHO_DUYET",
            },
        }

        res = asyncio.run(svc.handle_ev12_event(ev12))
        assert res is not None
        assert res.mucTrung == "CAO"

        # Dù phát ngay thất bại, kết quả vẫn lưu DB và EV-13 nằm sẵn ở Outbox PENDING
        pending = repo.get_pending_outbox()
        assert len(pending) == 1
        assert pending[0]["routingKey"] == EV13_ROUTING_KEY
        assert pending[0]["attempts"] == 1

        # Khi RabbitMQ kết nối lại, flush_outbox_once() tự đẩy EV-13 và đánh dấu SENT
        bridge = RabbitMqBridge(cfg, repository=repo)
        bridge._connection = type("_Conn", (), {"is_closed": False})()  # type: ignore[assignment]
        mock_exchange = AsyncMock()
        bridge._exchange = mock_exchange

        flushed = asyncio.run(bridge.flush_outbox_once())
        assert flushed == 1
        assert repo.get_pending_outbox() == []
        mock_exchange.publish.assert_awaited_once()
    finally:
        repo.close()


def test_d6_rabbitmq_consumer_retries_and_routes_to_dlq() -> None:
    cfg = Settings(rabbitmq_max_retries=3, rabbitmq_queue_ai="q.ai")
    bridge = RabbitMqBridge(cfg)
    mock_exchange = AsyncMock()
    bridge._exchange = mock_exchange

    class _FakeMessage:
        def __init__(self, body: bytes, headers: dict[str, Any] | None = None) -> None:
            self.body = body
            self.headers = headers or {}
            self.message_id = "msg-1"
            self.type = EV12_TYPE
            self.routing_key = "detai.check_requested"
            self.acked = False
            self.nacked_requeue: bool | None = None

        async def ack(self) -> None:
            self.acked = True

        async def nack(self, requeue: bool = False) -> None:
            self.nacked_requeue = requeue

    async def always_fail(_env: dict[str, Any]) -> None:
        raise RuntimeError("Simulated handler failure")

    # 1. Lỗi ở lần đầu (retry_count=0 < 3) -> republish với x-retry-count=1 và ack bản gốc
    msg1 = _FakeMessage(
        json.dumps({"eventId": "e1", "eventType": EV12_TYPE, "data": {}}).encode("utf-8"),
        headers={},
    )
    asyncio.run(bridge._process_message(msg1, always_fail))  # type: ignore[arg-type]
    assert msg1.acked is True
    mock_exchange.publish.assert_awaited_once()
    republished_msg = mock_exchange.publish.call_args.args[0]
    assert republished_msg.headers["x-retry-count"] == 1

    # 2. Lỗi sau khi đã thử đủ 3 lần -> nack(requeue=False) để RabbitMQ chuyển vào q.ai.dlq
    msg2 = _FakeMessage(
        json.dumps({"eventId": "e1", "eventType": EV12_TYPE, "data": {}}).encode("utf-8"),
        headers={"x-retry-count": 3},
    )
    asyncio.run(bridge._process_message(msg2, always_fail))  # type: ignore[arg-type]
    assert msg2.acked is False
    assert msg2.nacked_requeue is False
