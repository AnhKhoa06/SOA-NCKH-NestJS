"""Kiểm thử kho vector Chroma (D2) và các endpoint nền tảng của AI Service."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from app.main import create_app
from app.vector_store import (
    ChromaVectorStore,
    LecturerVectorRecord,
    TopicVectorRecord,
)


def _unit_vec(values: list[float]) -> list[float]:
    norm = sum(v * v for v in values) ** 0.5
    return [v / norm for v in values]


def test_collections_created_and_empty_search(tmp_path: Path) -> None:
    store = ChromaVectorStore(persist_dir=str(tmp_path / "chroma"))
    assert store.count_topics() == 0
    assert store.count_lecturers() == 0
    assert store.stats() == {
        "collections": {"de_tai": 0, "chuyen_mon_giang_vien": 0}
    }
    assert store.search_similar_topics(_unit_vec([1.0, 0.0, 0.0]), top_k=5) == []
    assert store.search_similar_lecturers(_unit_vec([1.0, 0.0, 0.0]), top_k=5) == []


def test_topic_upsert_metadata_and_idempotency(tmp_path: Path) -> None:
    store = ChromaVectorStore(persist_dir=str(tmp_path / "chroma"))
    rec = TopicVectorRecord(
        ma_de_tai=101,
        ten_de_tai="Hệ thống quản lý đề tài NCKH theo kiến trúc SOA",
        document="Tên đề tài: Hệ thống quản lý đề tài NCKH theo kiến trúc SOA",
        embedding=_unit_vec([1.0, 0.0, 0.0]),
        ma_nganh="KTPM",
        trang_thai="DANG_MO",
        ma_gv="GV001",
        tu_khoa="SOA, NestJS",
    )
    store.upsert_topic(rec)
    assert store.count_topics() == 1

    # Upsert lại cùng maDeTai phải cập nhật chứ không tạo bản sao
    rec.trang_thai = "DANG_THUC_HIEN"
    store.upsert_topic(rec)
    assert store.count_topics() == 1

    saved = store.get_topic(101)
    assert saved is not None
    assert saved["metadata"]["maDeTai"] == 101
    assert saved["metadata"]["maNganh"] == "KTPM"
    assert saved["metadata"]["trangThai"] == "DANG_THUC_HIEN"


def test_topic_search_excludes_self_and_rejected_or_cancelled(tmp_path: Path) -> None:
    store = ChromaVectorStore(persist_dir=str(tmp_path / "chroma"))
    store.upsert_topics_batch(
        [
            TopicVectorRecord(
                ma_de_tai=1,
                ten_de_tai="Đề tài đang xét",
                document="Đề tài đang xét",
                embedding=_unit_vec([1.0, 0.0, 0.0]),
                ma_nganh="KTPM",
                trang_thai="CHO_DUYET",
            ),
            TopicVectorRecord(
                ma_de_tai=2,
                ten_de_tai="Đề tài rất giống (đã nghiệm thu)",
                document="Đề tài rất giống",
                embedding=_unit_vec([0.98, 0.2, 0.0]),
                ma_nganh="KTPM",
                trang_thai="DA_NGHIEM_THU",
            ),
            TopicVectorRecord(
                ma_de_tai=3,
                ten_de_tai="Đề tài giống hệt nhưng bị từ chối",
                document="Đề tài bị từ chối",
                embedding=_unit_vec([1.0, 0.0, 0.0]),
                ma_nganh="KTPM",
                trang_thai="BI_TU_CHOI",
            ),
            TopicVectorRecord(
                ma_de_tai=4,
                ten_de_tai="Đề tài giống hệt nhưng đã hủy",
                document="Đề tài đã hủy",
                embedding=_unit_vec([1.0, 0.0, 0.0]),
                ma_nganh="KTPM",
                trang_thai="DA_HUY",
            ),
            TopicVectorRecord(
                ma_de_tai=5,
                ten_de_tai="Đề tài khác hẳn",
                document="Đề tài khác hẳn",
                embedding=_unit_vec([0.0, 0.0, 1.0]),
                ma_nganh="MMT",
                trang_thai="DANG_MO",
            ),
        ]
    )

    results = store.search_similar_topics(
        query_embedding=_unit_vec([1.0, 0.0, 0.0]),
        top_k=5,
        exclude_ma_de_tai=1,
    )
    returned_ids = [r["maDeTai"] for r in results]
    assert returned_ids == [2, 5]
    assert results[0]["diem"] > 0.95
    assert results[1]["diem"] < 0.05

    # Cập nhật trạng thái đề tài 2 sang DA_HUY -> bị loại khỏi kết quả tìm kiếm
    assert store.update_topic_status(2, "DA_HUY") is True
    results_after = store.search_similar_topics(
        query_embedding=_unit_vec([1.0, 0.0, 0.0]),
        top_k=5,
        exclude_ma_de_tai=1,
    )
    assert [r["maDeTai"] for r in results_after] == [5]


def test_lecturer_collection_and_conflict_of_interest_filter(tmp_path: Path) -> None:
    store = ChromaVectorStore(persist_dir=str(tmp_path / "chroma"))
    store.upsert_lecturers_batch(
        [
            LecturerVectorRecord(
                ma_gv="GV001",
                ho_ten="TS. Nguyễn Văn A",
                ma_khoa="CNTT",
                document="SOA, Microservices, NestJS",
                embedding=_unit_vec([1.0, 0.0, 0.0]),
                so_de_tai=5,
            ),
            LecturerVectorRecord(
                ma_gv="GV002",
                ho_ten="TS. Trần Thị B",
                ma_khoa="CNTT",
                document="Kiến trúc phần mềm, hệ phân tán",
                embedding=_unit_vec([0.95, 0.3, 0.0]),
                so_de_tai=4,
            ),
            LecturerVectorRecord(
                ma_gv="GV003",
                ho_ten="PGS.TS. Lê Văn C",
                ma_khoa="KHMT",
                document="Hệ thống phân tán, dữ liệu lớn",
                embedding=_unit_vec([0.9, 0.4, 0.0]),
                so_de_tai=6,
            ),
            LecturerVectorRecord(
                ma_gv="GV004",
                ho_ten="ThS. Phạm Văn D",
                ma_khoa="DTVT",
                document="Mạng cảm biến không dây IoT",
                embedding=_unit_vec([0.1, 0.0, 0.99]),
                so_de_tai=2,
            ),
        ]
    )

    # Loại GV hướng dẫn (GV001) và mọi GV cùng khoa (CNTT) theo BR-20
    candidates = store.search_similar_lecturers(
        query_embedding=_unit_vec([1.0, 0.0, 0.0]),
        top_k=8,
        exclude_ma_gv="GV001",
        exclude_ma_khoa="CNTT",
    )
    assert [c["maGV"] for c in candidates] == ["GV003", "GV004"]
    assert candidates[0]["diem"] > candidates[1]["diem"]


def test_chroma_persistence_across_restarts(tmp_path: Path) -> None:
    persist_dir = str(tmp_path / "chroma_persist")
    store1 = ChromaVectorStore(persist_dir=persist_dir)
    store1.upsert_topic(
        TopicVectorRecord(
            ma_de_tai=77,
            ten_de_tai="Kiểm thử bền vững Chroma",
            document="Kiểm thử lưu đĩa Chroma",
            embedding=_unit_vec([0.6, 0.8, 0.0]),
            ma_nganh="HTTT",
            trang_thai="DANG_MO",
        )
    )
    del store1

    store2 = ChromaVectorStore(persist_dir=persist_dir)
    assert store2.count_topics() == 1
    saved = store2.get_topic(77)
    assert saved is not None
    assert saved["metadata"]["maNganh"] == "HTTT"


def test_fastapi_health_and_vector_stats(tmp_path: Path) -> None:
    store = ChromaVectorStore(persist_dir=str(tmp_path / "chroma_api"))
    app = create_app(vector_store=store, enable_rabbitmq=False)
    with TestClient(app) as client:
        res_health = client.get("/health")
        assert res_health.status_code == 200
        body = res_health.json()
        assert body["status"] == "ok"
        assert body["service"] == "ai-service"
        assert body["vectorStore"]["collections"] == {
            "de_tai": 0,
            "chuyen_mon_giang_vien": 0,
        }

        res_stats = client.get("/ai/kho-vector/thong-ke")
        assert res_stats.status_code == 200
        assert res_stats.json()["collections"]["de_tai"] == 0
