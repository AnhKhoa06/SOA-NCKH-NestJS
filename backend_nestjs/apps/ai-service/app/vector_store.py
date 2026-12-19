"""Kho vector Chroma (D2) với 2 collection: `de_tai` và `chuyen_mon_giang_vien`."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any, Sequence

import chromadb
from chromadb.api import ClientAPI
from chromadb.api.models.Collection import Collection
from chromadb.config import Settings as ChromaSettings


EXCLUDED_TOPIC_STATUSES = ("BI_TU_CHOI", "DA_HUY")


@dataclass
class TopicVectorRecord:
    """Bản ghi lưu vào collection `de_tai`."""

    ma_de_tai: int
    ten_de_tai: str
    document: str
    embedding: list[float]
    ma_nganh: str = ""
    trang_thai: str = "CHO_DUYET"
    ma_gv: str = ""
    tu_khoa: str = ""


@dataclass
class LecturerVectorRecord:
    """Bản ghi lưu vào collection `chuyen_mon_giang_vien`."""

    ma_gv: str
    ho_ten: str
    ma_khoa: str
    document: str
    embedding: list[float]
    so_de_tai: int = 0
    tu_khoa: str = ""


class ChromaVectorStore:
    """Quản lý 2 collection Chroma dùng không gian khoảng cách cosine.

    - `de_tai`: lưu vector đề tài kèm metadata `maDeTai`, `maNganh`, `trangThai`,
      `tenDeTai`, `maGV`, `tuKhoa`.
    - `chuyen_mon_giang_vien`: lưu vector hồ sơ chuyên môn giảng viên kèm metadata
      `maGV`, `hoTen`, `maKhoa`, `soDeTai`, `tuKhoa`.
    """

    def __init__(
        self,
        persist_dir: str | None = None,
        topics_collection_name: str = "de_tai",
        lecturers_collection_name: str = "chuyen_mon_giang_vien",
        client: ClientAPI | None = None,
    ) -> None:
        self.topics_collection_name = topics_collection_name
        self.lecturers_collection_name = lecturers_collection_name

        chroma_settings = ChromaSettings(anonymized_telemetry=False)
        if client is not None:
            self._client = client
        elif persist_dir:
            Path(persist_dir).mkdir(parents=True, exist_ok=True)
            self._client = chromadb.PersistentClient(
                path=str(persist_dir),
                settings=chroma_settings,
            )
        else:
            self._client = chromadb.EphemeralClient(settings=chroma_settings)

        self._topics: Collection = self._client.get_or_create_collection(
            name=self.topics_collection_name,
            metadata={"hnsw:space": "cosine"},
        )
        self._lecturers: Collection = self._client.get_or_create_collection(
            name=self.lecturers_collection_name,
            metadata={"hnsw:space": "cosine"},
        )

    @property
    def topics_collection(self) -> Collection:
        return self._topics

    @property
    def lecturers_collection(self) -> Collection:
        return self._lecturers

    # ------------------------------------------------------------------
    # Collection 1: `de_tai`
    # ------------------------------------------------------------------
    @staticmethod
    def _topic_id(ma_de_tai: int) -> str:
        return f"de_tai_{ma_de_tai}"

    def upsert_topic(self, record: TopicVectorRecord) -> None:
        """Thêm mới hoặc cập nhật vector một đề tài (idempotent theo maDeTai)."""
        self._topics.upsert(
            ids=[self._topic_id(record.ma_de_tai)],
            embeddings=[record.embedding],
            documents=[record.document],
            metadatas=[
                {
                    "maDeTai": int(record.ma_de_tai),
                    "tenDeTai": str(record.ten_de_tai),
                    "maNganh": str(record.ma_nganh or ""),
                    "trangThai": str(record.trang_thai or "CHO_DUYET"),
                    "maGV": str(record.ma_gv or ""),
                    "tuKhoa": str(record.tu_khoa or ""),
                }
            ],
        )

    def upsert_topics_batch(self, records: Sequence[TopicVectorRecord]) -> int:
        """Nạp hàng loạt đề tài vào collection `de_tai`."""
        if not records:
            return 0
        self._topics.upsert(
            ids=[self._topic_id(r.ma_de_tai) for r in records],
            embeddings=[r.embedding for r in records],
            documents=[r.document for r in records],
            metadatas=[
                {
                    "maDeTai": int(r.ma_de_tai),
                    "tenDeTai": str(r.ten_de_tai),
                    "maNganh": str(r.ma_nganh or ""),
                    "trangThai": str(r.trang_thai or "CHO_DUYET"),
                    "maGV": str(r.ma_gv or ""),
                    "tuKhoa": str(r.tu_khoa or ""),
                }
                for r in records
            ],
        )
        return len(records)

    def get_topic(self, ma_de_tai: int) -> dict[str, Any] | None:
        """Lấy thông tin metadata + document của một đề tài trong kho vector."""
        result = self._topics.get(
            ids=[self._topic_id(ma_de_tai)],
            include=["metadatas", "documents"],
        )
        ids = result.get("ids") or []
        if not ids:
            return None
        metadatas = result.get("metadatas") or [{}]
        documents = result.get("documents") or [""]
        return {
            "id": ids[0],
            "metadata": metadatas[0],
            "document": documents[0],
        }

    def update_topic_status(self, ma_de_tai: int, trang_thai: str) -> bool:
        """Cập nhật metadata `trangThai` của đề tài đã có trong kho."""
        existing = self.get_topic(ma_de_tai)
        if existing is None:
            return False
        metadata = dict(existing["metadata"] or {})
        metadata["trangThai"] = str(trang_thai)
        self._topics.update(
            ids=[self._topic_id(ma_de_tai)],
            metadatas=[metadata],
        )
        return True

    def delete_topic(self, ma_de_tai: int) -> None:
        """Xóa một đề tài khỏi collection `de_tai`."""
        self._topics.delete(ids=[self._topic_id(ma_de_tai)])

    def count_topics(self) -> int:
        return int(self._topics.count())

    def clear_topics(self) -> None:
        """Xóa toàn bộ vector trong collection `de_tai` và tạo lại sạch (dùng cho D5)."""
        self._client.delete_collection(name=self.topics_collection_name)
        self._topics = self._client.get_or_create_collection(
            name=self.topics_collection_name,
            metadata={"hnsw:space": "cosine"},
        )

    def search_similar_topics(
        self,
        query_embedding: list[float],
        top_k: int = 5,
        exclude_ma_de_tai: int | None = None,
        exclude_statuses: Sequence[str] = EXCLUDED_TOPIC_STATUSES,
        ma_nganh: str | None = None,
    ) -> list[dict[str, Any]]:
        """Tìm `top_k` đề tài gần nhất theo độ tương đồng cosine.

        Mặc định loại chính đề tài đang xét (`exclude_ma_de_tai`) và các đề tài
        có trạng thái `BI_TU_CHOI`, `DA_HUY` theo đặc tả FR-32.
        """
        total = self.count_topics()
        if total == 0 or top_k <= 0:
            return []

        conditions: list[dict[str, Any]] = []
        if exclude_ma_de_tai is not None:
            conditions.append({"maDeTai": {"$ne": int(exclude_ma_de_tai)}})
        for status in exclude_statuses:
            conditions.append({"trangThai": {"$ne": str(status)}})
        if ma_nganh:
            conditions.append({"maNganh": {"$eq": str(ma_nganh)}})

        where_filter: dict[str, Any] | None = None
        if len(conditions) == 1:
            where_filter = conditions[0]
        elif len(conditions) > 1:
            where_filter = {"$and": conditions}

        n_results = min(top_k, total)
        try:
            raw = self._topics.query(
                query_embeddings=[query_embedding],
                n_results=n_results,
                where=where_filter,
                include=["metadatas", "documents", "distances"],
            )
        except Exception:
            # Nếu điều kiện where lọc hết bản ghi khiến n_results > số bản ghi khớp
            filtered = self._topics.get(where=where_filter, include=[])
            matched = len(filtered.get("ids") or [])
            if matched == 0:
                return []
            raw = self._topics.query(
                query_embeddings=[query_embedding],
                n_results=min(top_k, matched),
                where=where_filter,
                include=["metadatas", "documents", "distances"],
            )

        ids = (raw.get("ids") or [[]])[0]
        metadatas = (raw.get("metadatas") or [[]])[0]
        documents = (raw.get("documents") or [[]])[0]
        distances = (raw.get("distances") or [[]])[0]

        items: list[dict[str, Any]] = []
        for idx, doc_id in enumerate(ids):
            meta = metadatas[idx] if idx < len(metadatas) else {}
            distance = float(distances[idx]) if idx < len(distances) else 1.0
            # Trong Chroma với hnsw:space="cosine", distance = 1 - cosine_similarity
            similarity = max(0.0, min(1.0, round(1.0 - distance, 4)))
            items.append(
                {
                    "id": doc_id,
                    "maDeTai": int(meta.get("maDeTai", 0)),
                    "tenDeTai": str(meta.get("tenDeTai", "")),
                    "maNganh": str(meta.get("maNganh", "")),
                    "trangThai": str(meta.get("trangThai", "")),
                    "maGV": str(meta.get("maGV", "")),
                    "diem": similarity,
                    "document": documents[idx] if idx < len(documents) else "",
                }
            )
        items.sort(key=lambda x: x["diem"], reverse=True)
        return items

    # ------------------------------------------------------------------
    # Collection 2: `chuyen_mon_giang_vien`
    # ------------------------------------------------------------------
    @staticmethod
    def _lecturer_id(ma_gv: str) -> str:
        return f"gv_{ma_gv.strip().upper()}"

    def upsert_lecturer(self, record: LecturerVectorRecord) -> None:
        """Thêm mới hoặc cập nhật vector chuyên môn của một giảng viên."""
        self._lecturers.upsert(
            ids=[self._lecturer_id(record.ma_gv)],
            embeddings=[record.embedding],
            documents=[record.document],
            metadatas=[
                {
                    "maGV": str(record.ma_gv),
                    "hoTen": str(record.ho_ten),
                    "maKhoa": str(record.ma_khoa),
                    "soDeTai": int(record.so_de_tai),
                    "tuKhoa": str(record.tu_khoa or ""),
                }
            ],
        )

    def upsert_lecturers_batch(self, records: Sequence[LecturerVectorRecord]) -> int:
        """Nạp hàng loạt hồ sơ chuyên môn giảng viên."""
        if not records:
            return 0
        self._lecturers.upsert(
            ids=[self._lecturer_id(r.ma_gv) for r in records],
            embeddings=[r.embedding for r in records],
            documents=[r.document for r in records],
            metadatas=[
                {
                    "maGV": str(r.ma_gv),
                    "hoTen": str(r.ho_ten),
                    "maKhoa": str(r.ma_khoa),
                    "soDeTai": int(r.so_de_tai),
                    "tuKhoa": str(r.tu_khoa or ""),
                }
                for r in records
            ],
        )
        return len(records)

    def get_lecturer(self, ma_gv: str) -> dict[str, Any] | None:
        result = self._lecturers.get(
            ids=[self._lecturer_id(ma_gv)],
            include=["metadatas", "documents"],
        )
        ids = result.get("ids") or []
        if not ids:
            return None
        metadatas = result.get("metadatas") or [{}]
        documents = result.get("documents") or [""]
        return {
            "id": ids[0],
            "metadata": metadatas[0],
            "document": documents[0],
        }

    def delete_lecturer(self, ma_gv: str) -> None:
        self._lecturers.delete(ids=[self._lecturer_id(ma_gv)])

    def count_lecturers(self) -> int:
        return int(self._lecturers.count())

    def clear_lecturers(self) -> None:
        """Xóa toàn bộ vector trong collection `chuyen_mon_giang_vien` và tạo lại sạch."""
        self._client.delete_collection(name=self.lecturers_collection_name)
        self._lecturers = self._client.get_or_create_collection(
            name=self.lecturers_collection_name,
            metadata={"hnsw:space": "cosine"},
        )

    def search_similar_lecturers(
        self,
        query_embedding: list[float],
        top_k: int = 8,
        exclude_ma_gv: str | None = None,
        exclude_ma_khoa: str | None = None,
    ) -> list[dict[str, Any]]:
        """Tìm giảng viên có chuyên môn phù hợp nhất, hỗ trợ lọc BR-20 (loại GVHD và cùng khoa)."""
        total = self.count_lecturers()
        if total == 0 or top_k <= 0:
            return []

        conditions: list[dict[str, Any]] = []
        if exclude_ma_gv:
            conditions.append({"maGV": {"$ne": str(exclude_ma_gv)}})
        if exclude_ma_khoa:
            conditions.append({"maKhoa": {"$ne": str(exclude_ma_khoa)}})

        where_filter: dict[str, Any] | None = None
        if len(conditions) == 1:
            where_filter = conditions[0]
        elif len(conditions) > 1:
            where_filter = {"$and": conditions}

        n_results = min(top_k, total)
        try:
            raw = self._lecturers.query(
                query_embeddings=[query_embedding],
                n_results=n_results,
                where=where_filter,
                include=["metadatas", "documents", "distances"],
            )
        except Exception:
            filtered = self._lecturers.get(where=where_filter, include=[])
            matched = len(filtered.get("ids") or [])
            if matched == 0:
                return []
            raw = self._lecturers.query(
                query_embeddings=[query_embedding],
                n_results=min(top_k, matched),
                where=where_filter,
                include=["metadatas", "documents", "distances"],
            )

        ids = (raw.get("ids") or [[]])[0]
        metadatas = (raw.get("metadatas") or [[]])[0]
        distances = (raw.get("distances") or [[]])[0]

        items: list[dict[str, Any]] = []
        for idx, doc_id in enumerate(ids):
            meta = metadatas[idx] if idx < len(metadatas) else {}
            distance = float(distances[idx]) if idx < len(distances) else 1.0
            similarity = max(0.0, min(1.0, round(1.0 - distance, 4)))
            items.append(
                {
                    "id": doc_id,
                    "maGV": str(meta.get("maGV", "")),
                    "hoTen": str(meta.get("hoTen", "")),
                    "maKhoa": str(meta.get("maKhoa", "")),
                    "soDeTai": int(meta.get("soDeTai", 0)),
                    "diem": similarity,
                }
            )
        items.sort(key=lambda x: x["diem"], reverse=True)
        return items

    def stats(self) -> dict[str, Any]:
        """Thống kê nhanh số lượng vector hiện có trong 2 collection."""
        return {
            "collections": {
                self.topics_collection_name: self.count_topics(),
                self.lecturers_collection_name: self.count_lecturers(),
            }
        }
