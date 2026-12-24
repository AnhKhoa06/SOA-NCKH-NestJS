"""Sinh nhận xét RAG (LLM có căn cứ trích dẫn + đường lui theo mẫu — D3 bước 4 & 5, NFR-16)."""

from __future__ import annotations

import logging
from typing import Any, Sequence

import httpx

from app.config import Settings

logger = logging.getLogger(__name__)


SYSTEM_PROMPT = (
    "Bạn là trợ lý học thuật hỗ trợ kiểm tra trùng lặp đề tài nghiên cứu khoa học sinh viên. "
    "QUY TẮC BẮT BUỘC:\n"
    "1. CHỈ kết luận dựa trên thông tin đề tài mới và danh sách K đề tài đã truy xuất được cung cấp; "
    "tuyệt đối không suy diễn hoặc bịa thêm đề tài ngoài danh sách.\n"
    "2. Khi nhận xét về sự tương đồng, BẮT BUỘC trích dẫn rõ mã đề tài (ví dụ: #12) từ danh sách.\n"
    "3. Nếu thông tin mô tả quá ngắn hoặc chưa đủ căn cứ để kết luận chắc chắn, hãy nói rõ là chưa đủ cơ sở chắc chắn.\n"
    "4. Trả lời bằng tiếng Việt ngắn gọn (3-5 câu), trung lập, kết thúc bằng lưu ý đây chỉ là gợi ý tham khảo cho người duyệt."
)


def build_rag_prompt(
    *,
    ten_de_tai: str,
    mo_ta: str | None,
    tu_khoa: str | None,
    muc_trung: str,
    diem_cao_nhat: float,
    similar_topics: Sequence[dict[str, Any]],
) -> str:
    """Dựng prompt có căn cứ từ đề tài mới và danh sách K đề tài tìm được trong Chroma."""
    lines = [
        "=== ĐỀ TÀI MỚI CẦN KIỂM TRA ===",
        f"- Tên đề tài: {ten_de_tai}",
        f"- Mô tả: {mo_ta.strip() if mo_ta and mo_ta.strip() else '(không có)'}",
        f"- Từ khóa: {tu_khoa.strip() if tu_khoa and tu_khoa.strip() else '(không có)'}",
        "",
        f"=== KẾT QUẢ TRUY XUẤT TỪ KHO VECTOR (Mức: {muc_trung}, Điểm cao nhất: {diem_cao_nhat:.2f}) ===",
    ]
    if not similar_topics:
        lines.append("(Không tìm thấy đề tài nào phù hợp trong kho vector.)")
    else:
        for idx, item in enumerate(similar_topics, start=1):
            lines.append(
                f"{idx}. [#{item['maDeTai']}] {item['tenDeTai']} "
                f"(điểm tương đồng: {item['diem']:.2f}, ngành: {item.get('maNganh') or 'N/A'}, "
                f"trạng thái: {item.get('trangThai') or 'N/A'})"
            )
            doc = str(item.get("document") or "").strip()
            if doc:
                lines.append(f"   Tóm tắt lưu kho: {doc[:300]}")
    lines.append("")
    lines.append(
        "Hãy viết nhận xét so sánh ngắn gọn dựa duy nhất trên các đề tài trên, "
        "nêu rõ mã đề tài trích dẫn (#maDeTai) và điểm cần người duyệt xem xét."
    )
    return "\n".join(lines)


def build_template_commentary(
    *,
    muc_trung: str,
    diem_cao_nhat: float,
    similar_topics: Sequence[dict[str, Any]],
    kho_rong: bool = False,
) -> str:
    """Sinh nhận xét theo mẫu (NFR-16) khi LLM tắt, lỗi hoặc quá thời gian chờ."""
    if kho_rong or not similar_topics:
        return (
            "Kho đề tài hiện chưa có dữ liệu đối chiếu phù hợp nên tạm xếp mức trùng THAP "
            "(điểm 0.00). Nhận xét được tạo tự động theo mẫu để tham khảo; người duyệt cần tự kiểm tra thêm."
        )

    top_items = list(similar_topics[:3])
    refs = "; ".join(
        f"#{item['maDeTai']} \"{item['tenDeTai']}\" ({item['diem'] * 100:.1f}%)"
        for item in top_items
    )
    pct = diem_cao_nhat * 100.0

    if muc_trung == "CAO":
        return (
            f"Cảnh báo mức trùng CAO (điểm tương đồng cao nhất {pct:.1f}%). "
            f"Đề tài có nội dung rất sát với đề tài đã có: {refs}. "
            "Khuyến nghị giảng viên và quản trị viên đối chiếu kỹ mục tiêu, phạm vi và điểm mới trước khi duyệt "
            "(kết quả chỉ mang tính tham khảo)."
        )
    if muc_trung == "TRUNG_BINH":
        return (
            f"Mức trùng TRUNG_BINH (điểm tương đồng cao nhất {pct:.1f}%). "
            f"Đề tài có một số điểm giao thoa về lĩnh vực hoặc công nghệ với: {refs}. "
            "Người duyệt nên xem xét thêm sự khác biệt về bài toán và dữ liệu thực nghiệm "
            "(kết quả chỉ mang tính tham khảo)."
        )
    return (
        f"Mức trùng THAP (điểm tương đồng cao nhất {pct:.1f}%). "
        f"Chưa ghi nhận trùng lặp đáng kể trong kho dữ liệu; đề tài gần nhất để tham chiếu là: {refs}. "
        "Kết quả chỉ mang tính tham khảo, người duyệt vẫn quyết định cuối cùng."
    )


class CommentaryGenerator:
    """Sinh nhận xét bằng LLM (nếu bật) và tự động chuyển về nhận xét theo mẫu khi tắt/lỗi/timeout."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    async def generate(
        self,
        *,
        ten_de_tai: str,
        mo_ta: str | None,
        tu_khoa: str | None,
        muc_trung: str,
        diem_cao_nhat: float,
        similar_topics: Sequence[dict[str, Any]],
        kho_rong: bool = False,
    ) -> tuple[str, str]:
        """Trả về `(nhan_xet, nguon_nhan_xet)` với `nguon_nhan_xet` là `'LLM'` hoặc `'MAU'`."""
        fallback = build_template_commentary(
            muc_trung=muc_trung,
            diem_cao_nhat=diem_cao_nhat,
            similar_topics=similar_topics,
            kho_rong=kho_rong,
        )

        # Kho trống hoặc LLM tắt -> trả luôn nhận xét theo mẫu, không tốn cuộc gọi mạng
        if kho_rong or not similar_topics or not self.settings.ai_llm_enabled:
            return fallback, "MAU"

        base_url = self.settings.ai_llm_base_url.strip().rstrip("/")
        if not base_url:
            logger.warning("AI_LLM_ENABLED=true nhưng chưa cấu hình AI_LLM_BASE_URL -> dùng nhận xét mẫu.")
            return fallback, "MAU"

        prompt = build_rag_prompt(
            ten_de_tai=ten_de_tai,
            mo_ta=mo_ta,
            tu_khoa=tu_khoa,
            muc_trung=muc_trung,
            diem_cao_nhat=diem_cao_nhat,
            similar_topics=similar_topics,
        )

        endpoint = (
            base_url
            if base_url.endswith("/chat/completions")
            else f"{base_url}/chat/completions"
        )
        headers = {"Content-Type": "application/json"}
        if self.settings.ai_llm_api_key.strip():
            headers["Authorization"] = f"Bearer {self.settings.ai_llm_api_key.strip()}"

        payload: dict[str, Any] = {
            "model": self.settings.ai_llm_model,
            "temperature": 0.2,
            "max_tokens": 1024,
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": prompt},
            ],
        }
        if "generativelanguage.googleapis.com" in endpoint:
            payload["reasoning_effort"] = "low"

        try:
            async with httpx.AsyncClient(
                timeout=float(self.settings.ai_llm_timeout_sec)
            ) as client:
                response = await client.post(endpoint, headers=headers, json=payload)
                response.raise_for_status()
                body = response.json()
                content = (
                    body.get("choices", [{}])[0]
                    .get("message", {})
                    .get("content", "")
                    .strip()
                )
                if content:
                    return content, "LLM"
                logger.warning("LLM trả về nội dung rỗng -> dùng nhận xét theo mẫu.")
        except Exception as exc:
            logger.warning(
                "Gọi LLM thất bại hoặc quá thời gian (%s: %s) -> dùng nhận xét mẫu.",
                type(exc).__name__,
                exc,
            )

        return fallback, "MAU"
