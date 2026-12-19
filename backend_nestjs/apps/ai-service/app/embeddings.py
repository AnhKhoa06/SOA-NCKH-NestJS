"""Lớp bọc mô hình sinh vector (embedding) chạy cục bộ bằng SentenceTransformers."""

from __future__ import annotations

import logging
from typing import Iterable, Sequence

import numpy as np
from sentence_transformers import SentenceTransformer

logger = logging.getLogger(__name__)


def build_topic_text(
    ten_de_tai: str,
    mo_ta: str | None = None,
    tu_khoa: str | None = None,
) -> str:
    """Ghép tên đề tài, mô tả và từ khóa thành chuỗi văn bản chuẩn để sinh vector."""
    parts: list[str] = []
    if ten_de_tai and ten_de_tai.strip():
        parts.append(f"Tên đề tài: {ten_de_tai.strip()}")
    if mo_ta and mo_ta.strip():
        parts.append(f"Mô tả: {mo_ta.strip()}")
    if tu_khoa and tu_khoa.strip():
        parts.append(f"Từ khóa: {tu_khoa.strip()}")
    return "\n".join(parts)


def build_lecturer_profile_text(
    ho_ten: str,
    ten_cac_de_tai: Sequence[str] = (),
    tu_khoa_tong_hop: Sequence[str] = (),
) -> str:
    """Ghép hồ sơ chuyên môn giảng viên từ danh sách đề tài đã hướng dẫn và từ khóa."""
    parts: list[str] = []
    if ho_ten and ho_ten.strip():
        parts.append(f"Giảng viên: {ho_ten.strip()}")
    clean_topics = [t.strip() for t in ten_cac_de_tai if t and t.strip()]
    if clean_topics:
        parts.append("Đề tài đã hướng dẫn: " + "; ".join(clean_topics))
    clean_keywords = [k.strip() for k in tu_khoa_tong_hop if k and k.strip()]
    if clean_keywords:
        parts.append("Từ khóa chuyên môn: " + ", ".join(clean_keywords))
    return "\n".join(parts)


class EmbeddingService:
    """Sinh vector chuẩn hóa L2 cho văn bản tiếng Việt / đa ngôn ngữ.

    Hỗ trợ tự động thêm tiền tố `query:` / `passage:` đối với họ mô hình E5
    (`intfloat/multilingual-e5-*`) để đạt độ chính xác tối ưu theo tài liệu gốc.
    """

    def __init__(self, model_name: str, device: str | None = None) -> None:
        self.model_name = model_name
        self._device = device
        self._model: SentenceTransformer | None = None

    @property
    def is_e5_model(self) -> bool:
        return "e5" in self.model_name.lower()

    @property
    def model(self) -> SentenceTransformer:
        if self._model is None:
            logger.info("Đang tải mô hình embedding: %s", self.model_name)
            self._model = SentenceTransformer(self.model_name, device=self._device)
        return self._model

    @property
    def dimension(self) -> int:
        if hasattr(self.model, "get_embedding_dimension"):
            dim = self.model.get_embedding_dimension()
        else:
            dim = self.model.get_sentence_embedding_dimension()
        return int(dim) if dim is not None else 0

    def _prepare_texts(self, texts: Iterable[str], is_query: bool) -> list[str]:
        cleaned = [t.strip() if t else "" for t in texts]
        if not self.is_e5_model:
            return cleaned
        prefix = "query: " if is_query else "passage: "
        return [f"{prefix}{t}" for t in cleaned]

    def encode_documents(self, texts: Sequence[str]) -> list[list[float]]:
        """Sinh vector cho danh sách tài liệu (lưu vào kho vector)."""
        if not texts:
            return []
        prepared = self._prepare_texts(texts, is_query=False)
        vectors = self.model.encode(
            prepared,
            normalize_embeddings=True,
            convert_to_numpy=True,
            show_progress_bar=False,
        )
        return np.asarray(vectors, dtype=np.float32).tolist()

    def encode_query(self, text: str) -> list[float]:
        """Sinh vector cho câu truy vấn (so khớp tìm đề tài trùng / gợi ý hội đồng)."""
        prepared = self._prepare_texts([text], is_query=True)
        vectors = self.model.encode(
            prepared,
            normalize_embeddings=True,
            convert_to_numpy=True,
            show_progress_bar=False,
        )
        return np.asarray(vectors[0], dtype=np.float32).tolist()

    @staticmethod
    def cosine_similarity(vec_a: Sequence[float], vec_b: Sequence[float]) -> float:
        """Tính độ tương đồng cosine giữa 2 vector (trả về trong khoảng [-1, 1])."""
        a = np.asarray(vec_a, dtype=np.float32)
        b = np.asarray(vec_b, dtype=np.float32)
        denom = float(np.linalg.norm(a) * np.linalg.norm(b))
        if denom == 0.0:
            return 0.0
        return float(np.dot(a, b) / denom)
