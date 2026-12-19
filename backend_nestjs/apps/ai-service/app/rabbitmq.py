"""Kết nối RabbitMQ cho AI Service: nghe `q.ai` (EV-12) và phát EV-13 qua Outbox.

Tương thích hoàn toàn với topology trong `backend_nestjs/libs/events/src/rabbitmq.service.ts`:
- Exchange chính: `datn.events` (topic, durable)
- Dead-letter exchange: `datn.events.dlx` (direct, durable)
- Queue `q.ai` (durable, dead-letter -> `datn.events.dlx` / routingKey `q.ai`), DLQ `q.ai.dlq`
- Khóa liên kết của `q.ai`: `detai.check_requested` (EV-12)
- Thử lại tối đa 3 lần bằng header `x-retry-count`, vượt quá chuyển vào `q.ai.dlq`.
"""

from __future__ import annotations

import asyncio
import json
import logging
from typing import Any, Awaitable, Callable

import aio_pika
from aio_pika import DeliveryMode, ExchangeType, Message
from aio_pika.abc import (
    AbstractChannel,
    AbstractExchange,
    AbstractIncomingMessage,
    AbstractRobustConnection,
)

from app.config import Settings
from app.database import AiRepository
from app.duplicate_service import EV12_ROUTING_KEY

logger = logging.getLogger(__name__)

EventHandler = Callable[[dict[str, Any]], Awaitable[Any]]


class RabbitMqBridge:
    """Quản lý kết nối RabbitMQ, consumer `q.ai` (manual ACK + retry + DLQ) và outbox worker."""

    def __init__(
        self,
        settings: Settings,
        repository: AiRepository | None = None,
    ) -> None:
        self.settings = settings
        self.repository = repository
        self._connection: AbstractRobustConnection | None = None
        self._channel: AbstractChannel | None = None
        self._exchange: AbstractExchange | None = None
        self._consumer_tag: str | None = None
        self._outbox_task: asyncio.Task[None] | None = None
        self._stopping = False

    @property
    def is_connected(self) -> bool:
        return bool(
            self._connection is not None
            and not self._connection.is_closed
            and self._exchange is not None
        )

    async def start(self, ev12_handler: EventHandler) -> bool:
        """Khởi động kết nối RabbitMQ, đăng ký nghe `q.ai` và bật tiến trình xả Outbox."""
        if not self.settings.rabbitmq_enabled:
            logger.info("RabbitMQ đang tắt qua cấu hình RABBITMQ_ENABLED=false.")
            return False

        self._stopping = False
        try:
            self._connection = await aio_pika.connect_robust(
                self.settings.rabbitmq_url,
                timeout=5,
            )
            self._channel = await self._connection.channel()
            await self._channel.set_qos(prefetch_count=5)

            self._exchange = await self._channel.declare_exchange(
                self.settings.rabbitmq_exchange,
                ExchangeType.TOPIC,
                durable=True,
            )
            dlx = await self._channel.declare_exchange(
                self.settings.rabbitmq_dlx,
                ExchangeType.DIRECT,
                durable=True,
            )

            queue_name = self.settings.rabbitmq_queue_ai
            dlq_name = f"{queue_name}.dlq"

            dlq = await self._channel.declare_queue(dlq_name, durable=True)
            await dlq.bind(dlx, routing_key=queue_name)

            queue = await self._channel.declare_queue(
                queue_name,
                durable=True,
                arguments={
                    "x-dead-letter-exchange": self.settings.rabbitmq_dlx,
                    "x-dead-letter-routing-key": queue_name,
                },
            )
            await queue.bind(self._exchange, routing_key=EV12_ROUTING_KEY)

            async def _on_message(message: AbstractIncomingMessage) -> None:
                await self._process_message(message, ev12_handler)

            self._consumer_tag = await queue.consume(_on_message, no_ack=False)
            logger.info(
                "Đã kết nối RabbitMQ và lắng nghe hàng đợi `%s` (key=%s).",
                queue_name,
                EV12_ROUTING_KEY,
            )

            if self.repository is not None:
                self._outbox_task = asyncio.create_task(self._outbox_loop())

            return True
        except Exception as exc:
            logger.warning(
                "Không thể kết nối RabbitMQ (%s): %s. "
                "AI Service vẫn chạy bình thường ở chế độ HTTP.",
                self.settings.rabbitmq_url,
                exc,
            )
            return False

    async def _process_message(
        self,
        message: AbstractIncomingMessage,
        handler: EventHandler,
    ) -> None:
        """Xử lý từng thông điệp với manual ACK, retry tối đa 3 lần rồi chuyển DLQ."""
        try:
            envelope = json.loads(message.body.decode("utf-8"))
        except Exception as exc:
            logger.error("JSON không hợp lệ trên `q.ai`, chuyển thẳng sang DLQ: %s", exc)
            await message.nack(requeue=False)
            return

        try:
            await handler(envelope)
            await message.ack()
        except Exception as exc:
            headers = dict(message.headers or {})
            retry_count = int(headers.get("x-retry-count", 0))
            max_retries = self.settings.rabbitmq_max_retries

            if retry_count < max_retries and self._exchange is not None:
                logger.warning(
                    "Lỗi xử lý %s (eventId=%s), thử lại %d/%d: %s",
                    envelope.get("eventType"),
                    envelope.get("eventId"),
                    retry_count + 1,
                    max_retries,
                    exc,
                )
                headers["x-retry-count"] = retry_count + 1
                retry_msg = Message(
                    body=message.body,
                    content_type="application/json",
                    delivery_mode=DeliveryMode.PERSISTENT,
                    message_id=message.message_id,
                    type=message.type,
                    headers=headers,
                )
                await self._exchange.publish(
                    retry_msg,
                    routing_key=message.routing_key or EV12_ROUTING_KEY,
                )
                await message.ack()
            else:
                logger.error(
                    "Sự kiện %s (eventId=%s) quá %d lần thử, chuyển sang `%s.dlq`: %s",
                    envelope.get("eventType"),
                    envelope.get("eventId"),
                    max_retries,
                    self.settings.rabbitmq_queue_ai,
                    exc,
                )
                await message.nack(requeue=False)

    async def publish(self, routing_key: string_or_str, envelope: dict[str, Any]) -> bool:
        """Phát sự kiện (ví dụ EV-13) lên exchange `datn.events`."""
        if not self.is_connected or self._exchange is None:
            return False
        body = json.dumps(envelope, ensure_ascii=False).encode("utf-8")
        msg = Message(
            body=body,
            content_type="application/json",
            delivery_mode=DeliveryMode.PERSISTENT,
            message_id=str(envelope.get("eventId", "")),
            type=str(envelope.get("eventType", "")),
        )
        await self._exchange.publish(msg, routing_key=routing_key)
        return True

    async def flush_outbox_once(self) -> int:
        """Đẩy các sự kiện Outbox đang ở trạng thái PENDING sang RabbitMQ."""
        if self.repository is None or not self.is_connected:
            return 0
        try:
            pending = self.repository.get_pending_outbox()
        except Exception as exc:
            logger.debug("Bỏ qua xả Outbox do CSDL chưa sẵn sàng: %s", exc)
            return 0

        sent_count = 0
        for row in pending:
            try:
                envelope = json.loads(row["payload"])
                ok = await self.publish(row["routingKey"], envelope)
                if ok:
                    self.repository.mark_outbox_sent(row["id"])
                    sent_count += 1
            except Exception as exc:
                self.repository.mark_outbox_failed(row["id"], str(exc))
        return sent_count

    async def _outbox_loop(self) -> None:
        while not self._stopping:
            await self.flush_outbox_once()
            await asyncio.sleep(max(1, self.settings.outbox_poll_interval_sec))

    async def stop(self) -> None:
        self._stopping = True
        if self._outbox_task is not None:
            self._outbox_task.cancel()
            try:
                await self._outbox_task
            except asyncio.CancelledError:
                pass
            self._outbox_task = None
        if self._channel is not None and not self._channel.is_closed:
            await self._channel.close()
        if self._connection is not None and not self._connection.is_closed:
            await self._connection.close()
        self._exchange = None
        self._channel = None
        self._connection = None


string_or_str = str
