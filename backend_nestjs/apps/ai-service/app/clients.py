"""HTTP client dùng chung để gọi Topic Service (3002) và Academic Service (3001).

Tuân thủ mục 3.4 và P-11:
- Địa chỉ lấy từ `.env` (`TOPIC_SERVICE_URL`, `ACADEMIC_SERVICE_URL`), gọi thẳng cổng dịch vụ.
- Chuyển tiếp nguyên header `Authorization` và `X-Correlation-Id`.
- Timeout 3 giây mỗi lần thử, thử lại GET tối đa 3 lần khi lỗi mạng hoặc 5xx.
- Trả lỗi nghiệp vụ rõ ràng để tầng API ánh xạ 404 / 503 (`DICH_VU_KHONG_PHAN_HOI`).
"""

from __future__ import annotations

import asyncio
import logging
from typing import Any

import httpx

from app.config import Settings

logger = logging.getLogger(__name__)


class UpstreamNotFoundError(Exception):
    """Dịch vụ phụ thuộc trả 404 (ví dụ đề tài không tồn tại)."""

    def __init__(self, message: str, code: str = "KHONG_TIM_THAY") -> None:
        super().__init__(message)
        self.message = message
        self.code = code


class UpstreamServiceError(Exception):
    """Dịch vụ phụ thuộc không phản hồi, timeout hoặc trả 5xx -> ánh xạ HTTP 503."""

    def __init__(self, service_name: str, detail: str = "") -> None:
        msg = f"{service_name} không phản hồi hoặc đang gặp lỗi."
        super().__init__(msg)
        self.service_name = service_name
        self.message = msg
        self.detail = detail


class ServiceHttpClient:
    """Client bất đồng bộ gọi Topic Service và Academic Service có timeout + retry GET."""

    def __init__(
        self,
        settings: Settings,
        *,
        timeout_sec: float = 3.0,
        max_retries: int = 3,
        retry_delay_sec: float = 0.25,
    ) -> None:
        self.settings = settings
        self.timeout_sec = timeout_sec
        self.max_retries = max_retries
        self.retry_delay_sec = retry_delay_sec

    def _build_headers(
        self,
        authorization: str | None = None,
        correlation_id: str | None = None,
    ) -> dict[str, str]:
        headers: dict[str, str] = {"Accept": "application/json"}
        if authorization:
            headers["Authorization"] = authorization
        if correlation_id:
            headers["X-Correlation-Id"] = correlation_id
        return headers

    async def _get_json(
        self,
        *,
        base_url: str,
        path: str,
        service_name: str,
        params: dict[str, Any] | None = None,
        authorization: str | None = None,
        correlation_id: str | None = None,
        not_found_message: str | None = None,
    ) -> Any:
        url = f"{base_url.rstrip('/')}{path}"
        headers = self._build_headers(authorization, correlation_id)
        last_error = ""

        async with httpx.AsyncClient(timeout=self.timeout_sec) as client:
            for attempt in range(1, self.max_retries + 1):
                try:
                    resp = await client.get(url, params=params, headers=headers)
                    if resp.status_code == 404:
                        raise UpstreamNotFoundError(
                            not_found_message or f"Không tìm thấy tài nguyên tại {service_name}."
                        )
                    if resp.status_code >= 500:
                        last_error = f"HTTP {resp.status_code}"
                        logger.warning(
                            "%s trả về %d (lần %d/%d): %s",
                            service_name,
                            resp.status_code,
                            attempt,
                            self.max_retries,
                            url,
                        )
                    elif resp.status_code >= 400:
                        # Lỗi 4xx (trừ 404 đã xử lý) không retry vô ích
                        raise UpstreamServiceError(
                            service_name,
                            f"HTTP {resp.status_code}: {resp.text[:300]}",
                        )
                    else:
                        return resp.json()
                except (UpstreamNotFoundError, UpstreamServiceError):
                    raise
                except Exception as exc:
                    last_error = str(exc)
                    logger.warning(
                        "Lỗi kết nối %s (lần %d/%d): %s",
                        service_name,
                        attempt,
                        self.max_retries,
                        exc,
                    )

                if attempt < self.max_retries:
                    await asyncio.sleep(self.retry_delay_sec * attempt)

        raise UpstreamServiceError(service_name, last_error)

    # ------------------------------------------------------------------
    # Topic Service (cổng 3002)
    # ------------------------------------------------------------------
    async def get_topic(
        self,
        ma_de_tai: int,
        *,
        authorization: str | None = None,
        correlation_id: str | None = None,
    ) -> dict[str, Any]:
        data = await self._get_json(
            base_url=self.settings.topic_service_url,
            path=f"/de-tai/{ma_de_tai}",
            service_name="Dịch vụ đề tài (Topic Service)",
            authorization=authorization,
            correlation_id=correlation_id,
            not_found_message=f"Không tìm thấy đề tài có mã #{ma_de_tai}.",
        )
        if not isinstance(data, dict):
            raise UpstreamServiceError(
                "Dịch vụ đề tài (Topic Service)", "Dữ liệu trả về không đúng định dạng JSON object."
            )
        return data

    async def list_topics(
        self,
        *,
        authorization: str | None = None,
        correlation_id: str | None = None,
        ma_gv: str | None = None,
        page_size: int = 100,
    ) -> list[dict[str, Any]]:
        """Lấy toàn bộ danh sách đề tài qua phân trang (hỗ trợ lọc theo `maGV`)."""
        items: list[dict[str, Any]] = []
        page = 1
        while True:
            params: dict[str, Any] = {"page": page, "size": page_size}
            if ma_gv:
                params["maGV"] = ma_gv
            payload = await self._get_json(
                base_url=self.settings.topic_service_url,
                path="/de-tai",
                service_name="Dịch vụ đề tài (Topic Service)",
                params=params,
                authorization=authorization,
                correlation_id=correlation_id,
            )
            if isinstance(payload, list):
                items.extend(payload)
                break
            batch = payload.get("data") or []
            items.extend(batch)
            total_pages = int(payload.get("totalPages") or 1)
            if page >= total_pages or not batch:
                break
            page += 1
        return items

    # ------------------------------------------------------------------
    # Academic Service (cổng 3001)
    # ------------------------------------------------------------------
    async def get_lecturer(
        self,
        ma_gv: str,
        *,
        authorization: str | None = None,
        correlation_id: str | None = None,
    ) -> dict[str, Any] | None:
        try:
            data = await self._get_json(
                base_url=self.settings.academic_service_url,
                path=f"/giang-vien/{ma_gv}",
                service_name="Dịch vụ học vụ (Academic Service)",
                authorization=authorization,
                correlation_id=correlation_id,
                not_found_message=f"Không tìm thấy giảng viên {ma_gv}.",
            )
            return data if isinstance(data, dict) else None
        except UpstreamNotFoundError:
            return None

    async def list_active_lecturers(
        self,
        *,
        authorization: str | None = None,
        correlation_id: str | None = None,
        page_size: int = 100,
    ) -> list[dict[str, Any]]:
        """Lấy toàn bộ giảng viên đang hoạt động từ Academic Service."""
        items: list[dict[str, Any]] = []
        page = 1
        while True:
            payload = await self._get_json(
                base_url=self.settings.academic_service_url,
                path="/giang-vien",
                service_name="Dịch vụ học vụ (Academic Service)",
                params={"page": page, "size": page_size, "trangThai": "HOAT_DONG"},
                authorization=authorization,
                correlation_id=correlation_id,
            )
            if isinstance(payload, list):
                items.extend(payload)
                break
            batch = payload.get("data") or []
            items.extend(batch)
            total_pages = int(payload.get("totalPages") or 1)
            if page >= total_pages or not batch:
                break
            page += 1
        return items
