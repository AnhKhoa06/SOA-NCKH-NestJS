"""Script phát sự kiện giả EV-12 (`DeTaiCanKiemTraTrung`) lên RabbitMQ để kiểm thử D3.

Chạy khi RabbitMQ và AI Service đang bật:
    .venv\\Scripts\\python.exe scripts/publish_fake_ev12.py
"""

from __future__ import annotations

import asyncio
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

import aio_pika
from aio_pika import DeliveryMode, ExchangeType, Message

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from app.config import get_settings
from app.duplicate_service import EV12_ROUTING_KEY, EV12_TYPE


async def main() -> None:
    settings = get_settings()
    connection = await aio_pika.connect_robust(settings.rabbitmq_url)
    async with connection:
        channel = await connection.channel()
        exchange = await channel.declare_exchange(
            settings.rabbitmq_exchange,
            ExchangeType.TOPIC,
            durable=True,
        )

        envelope = {
            "eventId": str(uuid4()),
            "eventType": EV12_TYPE,
            "version": 1,
            "occurredAt": datetime.now(timezone.utc).isoformat(),
            "producer": "topic-service-test-script",
            "correlationId": str(uuid4()),
            "data": {
                "maDeTai": 999,
                "tenDeTai": "Phát triển trợ lý ảo hỏi đáp tuyển sinh đại học ứng dụng RAG và LLM",
                "moTa": "Xây dựng chatbot giải đáp quy chế tuyển sinh dựa trên kho vector và mô hình ngôn ngữ lớn.",
                "tuKhoa": "chatbot, RAG, LLM, tuyển sinh",
                "maNganh": "KHMT",
                "maGV": "GV001",
                "trangThai": "CHO_DUYET",
            },
        }

        await exchange.publish(
            Message(
                body=json.dumps(envelope, ensure_ascii=False).encode("utf-8"),
                content_type="application/json",
                delivery_mode=DeliveryMode.PERSISTENT,
                message_id=envelope["eventId"],
                type=envelope["eventType"],
            ),
            routing_key=EV12_ROUTING_KEY,
        )
        print(f"Đã phát EV-12 (eventId={envelope['eventId']}) tới {settings.rabbitmq_exchange}/{EV12_ROUTING_KEY}")


if __name__ == "__main__":
    asyncio.run(main())
