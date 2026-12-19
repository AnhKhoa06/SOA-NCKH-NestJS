"""Kiểm thử toàn diện cho D3 (FR-32): RAG kiểm tra trùng, JWT, LLM/Mẫu, CSDL và EV-12/EV-13."""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any
from unittest.mock import AsyncMock, patch

import httpx
import jwt
from fastapi.testclient import TestClient

from app.config import Settings
from app.database import AiRepository
from app.duplicate_service import (
    DuplicateCheckService,
    EV12_TYPE,
    EV13_ROUTING_KEY,
    EV13_TYPE,
)
from app.embeddings import EmbeddingService, build_topic_text
from app.llm import CommentaryGenerator
from app.main import create_app
from app.vector_store import ChromaVectorStore, TopicVectorRecord


TEST_JWT_SECRET = "test-secret-for-d3-verification-at-least-32-bytes"


def _make_token(role: str, ma_dinh_danh: str | None = "GV001", secret: str = TEST_JWT_SECRET) -> str:
    return jwt.encode(
        {
            "sub": "1",
            "username": role.lower() + "01",
            "role": role,
            "maDinhDanh": ma_dinh_danh,
        },
        secret,
        algorithm="HS256",
    )


def _unit(values: list[float]) -> list[float]:
    norm = sum(v * v for v in values) ** 0.5
    return [v / norm for v in values]


class DeterministicEmbedder:
    """Bộ sinh vector giả lập xác định để kiểm thử nhanh mọi nhánh phân loại ngưỡng."""

    model_name = "mock-deterministic-embedder"

    def _vec(self, text: str) -> list[float]:
        lower = text.lower()
        if "rag" in lower or "tuyển sinh" in lower:
            return _unit([1.0, 0.0, 0.0])
        if "chatbot bán hàng" in lower:
            # Cosine với [1, 0, 0] = 0.60 -> nằm giữa DUP_MEDIUM (0.40) và DUP_HIGH (0.80)
            return _unit([0.60, 0.80, 0.0])
        if "nông nghiệp" in lower or "iot" in lower:
            return _unit([0.0, 0.0, 1.0])
        return _unit([0.1, 0.1, 0.99])

    def encode_query(self, text: str) -> list[float]:
        return self._vec(text)

    def encode_documents(self, texts: list[str]) -> list[list[float]]:
        return [self._vec(t) for t in texts]


def _build_test_env(tmp_path: Path, **setting_overrides: Any):
    cfg = Settings(
        jwt_access_secret=TEST_JWT_SECRET,
        dup_high=0.80,
        dup_medium=0.40,
        ai_top_k=5,
        ai_llm_enabled=False,
        chroma_persist_dir=str(tmp_path / "chroma"),
        rabbitmq_enabled=False,
        database_url=f"sqlite:///{(tmp_path / 'qldatn_ai_test.db').as_posix()}",
        **setting_overrides,
    )
    store = ChromaVectorStore(persist_dir=cfg.chroma_persist_dir)
    repo = AiRepository(cfg.sqlalchemy_database_url, create_tables=True)
    embedder = DeterministicEmbedder()
    app = create_app(
        settings=cfg,
        vector_store=store,
        embedder=embedder,  # type: ignore[arg-type]
        repository=repo,
        enable_rabbitmq=False,
    )
    return cfg, store, repo, embedder, app


def test_auth_and_dto_validation(tmp_path: Path) -> None:
    _, _, repo, _, app = _build_test_env(tmp_path)
    try:
        with TestClient(app) as client:
            payload = {"tenDeTai": "Hệ thống chatbot tư vấn tuyển sinh dùng RAG"}

            # 1. Thiếu token -> 401
            r1 = client.post("/ai/kiem-tra-trung", json=payload)
            assert r1.status_code == 401
            assert r1.json()["code"] == "CHUA_XAC_THUC"

            # 2. Token sai chữ ký -> 401
            bad_tok = _make_token("GV", secret="wrong-secret-key-with-at-least-32-bytes")
            r2 = client.post(
                "/ai/kiem-tra-trung",
                json=payload,
                headers={"Authorization": f"Bearer {bad_tok}"},
            )
            assert r2.status_code == 401

            # 3. Sinh viên không có quyền -> 403
            sv_tok = _make_token("SV", ma_dinh_danh="SV001")
            r3 = client.post(
                "/ai/kiem-tra-trung",
                json=payload,
                headers={"Authorization": f"Bearer {sv_tok}"},
            )
            assert r3.status_code == 403
            assert r3.json()["code"] == "KHONG_CO_QUYEN"

            # 4. DTO không hợp lệ (tên quá ngắn) -> 400 kèm correlationId
            gv_tok = _make_token("GV", ma_dinh_danh="GV001")
            r4 = client.post(
                "/ai/kiem-tra-trung",
                json={"tenDeTai": "ab"},
                headers={
                    "Authorization": f"Bearer {gv_tok}",
                    "X-Correlation-Id": "corr-400-test",
                },
            )
            assert r4.status_code == 400
            body4 = r4.json()
            assert body4["code"] == "DU_LIEU_KHONG_HOP_LE"
            assert body4["correlationId"] == "corr-400-test"
            assert body4["details"]
    finally:
        repo.close()


def test_empty_vector_store_returns_thap_with_note(tmp_path: Path) -> None:
    _, _, repo, _, app = _build_test_env(tmp_path)
    try:
        qtv_tok = _make_token("QTV", ma_dinh_danh=None)
        with TestClient(app) as client:
            res = client.post(
                "/ai/kiem-tra-trung",
                json={"tenDeTai": "Xây dựng chatbot tư vấn tuyển sinh bằng RAG"},
                headers={"Authorization": f"Bearer {qtv_tok}"},
            )
            assert res.status_code == 200
            data = res.json()
            assert data["mucTrung"] == "THAP"
            assert data["diemCaoNhat"] == 0.0
            assert data["danhSachTuongDong"] == []
            assert data["nguonNhanXet"] == "MAU"
            assert "chưa có dữ liệu" in data["nhanXet"].lower()
            assert data["daLuuKhoVector"] is False
    finally:
        repo.close()


def test_rag_levels_and_status_exclusions(tmp_path: Path) -> None:
    _, store, repo, _, app = _build_test_env(tmp_path)
    try:
        # Nạp kho: 1 đề tài hợp lệ, 1 đề tài trùng nhưng BI_TU_CHOI, 1 đề tài DA_HUY
        store.upsert_topics_batch(
            [
                TopicVectorRecord(
                    ma_de_tai=10,
                    ten_de_tai="Chatbot tư vấn tuyển sinh đại học dùng RAG",
                    document="Chatbot tư vấn tuyển sinh đại học dùng RAG",
                    embedding=_unit([1.0, 0.0, 0.0]),
                    ma_nganh="KHMT",
                    trang_thai="DA_NGHIEM_THU",
                ),
                TopicVectorRecord(
                    ma_de_tai=11,
                    ten_de_tai="Đề tài bị từ chối (không được tính trùng)",
                    document="Chatbot tư vấn tuyển sinh",
                    embedding=_unit([1.0, 0.0, 0.0]),
                    ma_nganh="KHMT",
                    trang_thai="BI_TU_CHOI",
                ),
                TopicVectorRecord(
                    ma_de_tai=12,
                    ten_de_tai="Đề tài đã hủy (không được tính trùng)",
                    document="Chatbot tư vấn tuyển sinh",
                    embedding=_unit([1.0, 0.0, 0.0]),
                    ma_nganh="KHMT",
                    trang_thai="DA_HUY",
                ),
            ]
        )

        gv_tok = _make_token("GV", ma_dinh_danh="GV001")
        headers = {"Authorization": f"Bearer {gv_tok}"}
        with TestClient(app) as client:
            # 1. Trùng hẳn -> CAO, chỉ khớp #10 (loại #11 BI_TU_CHOI và #12 DA_HUY)
            r_cao = client.post(
                "/ai/kiem-tra-trung",
                json={"tenDeTai": "Trợ lý ảo tuyển sinh ứng dụng RAG"},
                headers=headers,
            )
            assert r_cao.status_code == 200
            b_cao = r_cao.json()
            assert b_cao["mucTrung"] == "CAO"
            assert b_cao["diemCaoNhat"] >= 0.99
            assert [item["maDeTai"] for item in b_cao["danhSachTuongDong"]] == [10]
            assert "#10" in b_cao["nhanXet"]
            assert b_cao["nguonNhanXet"] == "MAU"

            # 2. Loại chính đề tài đang xét (#10) -> không còn đề tài hợp lệ nào -> THAP
            r_self = client.post(
                "/ai/kiem-tra-trung",
                json={"maDeTai": 10, "tenDeTai": "Chatbot tư vấn tuyển sinh đại học dùng RAG"},
                headers=headers,
            )
            assert r_self.status_code == 200
            assert r_self.json()["mucTrung"] == "THAP"
            assert r_self.json()["danhSachTuongDong"] == []

            # 3. Gần giống -> TRUNG_BINH (cosine = 0.60)
            r_med = client.post(
                "/ai/kiem-tra-trung",
                json={"tenDeTai": "Hệ thống chatbot bán hàng tự động"},
                headers=headers,
            )
            assert r_med.status_code == 200
            b_med = r_med.json()
            assert b_med["mucTrung"] == "TRUNG_BINH"
            assert 0.55 <= b_med["diemCaoNhat"] <= 0.65

            # 4. Khác hẳn -> THAP (cosine = 0.0)
            r_low = client.post(
                "/ai/kiem-tra-trung",
                json={"tenDeTai": "Giám sát nông nghiệp thông minh dùng IoT"},
                headers=headers,
            )
            assert r_low.status_code == 200
            assert r_low.json()["mucTrung"] == "THAP"
            assert r_low.json()["diemCaoNhat"] <= 0.05
    finally:
        repo.close()


def test_llm_success_and_timeout_fallback(tmp_path: Path) -> None:
    cfg = Settings(
        ai_llm_enabled=True,
        ai_llm_timeout_sec=2,
        ai_llm_base_url="http://mock-llm.local/v1",
        ai_llm_api_key="fake-key",
        ai_llm_model="mock-model",
    )
    gen = CommentaryGenerator(cfg)
    sample_matches = [
        {
            "maDeTai": 3,
            "tenDeTai": "Chatbot tư vấn tuyển sinh bằng RAG",
            "diem": 0.94,
            "maNganh": "KHMT",
            "trangThai": "DANG_THUC_HIEN",
            "document": "Chatbot tư vấn tuyển sinh bằng RAG và LLM",
        }
    ]

    # Trường hợp 1: LLM trả kết quả hợp lệ -> nguonNhanXet = "LLM"
    mock_resp = httpx.Response(
        200,
        request=httpx.Request("POST", "http://mock-llm.local/v1/chat/completions"),
        json={
            "choices": [
                {
                    "message": {
                        "content": "Đề tài mới trùng rất cao với #3 về mục tiêu chatbot RAG tuyển sinh."
                    }
                }
            ]
        },
    )
    with patch("httpx.AsyncClient.post", new=AsyncMock(return_value=mock_resp)):
        text, source = asyncio.run(
            gen.generate(
                ten_de_tai="Trợ lý ảo tuyển sinh RAG",
                mo_ta="Hỏi đáp quy chế tuyển sinh",
                tu_khoa="RAG, LLM",
                muc_trung="CAO",
                diem_cao_nhat=0.94,
                similar_topics=sample_matches,
            )
        )
    assert source == "LLM"
    assert "#3" in text

    # Trường hợp 2: LLM bị timeout -> tự động dùng nhận xét theo mẫu (NFR-16)
    with patch(
        "httpx.AsyncClient.post",
        new=AsyncMock(side_effect=httpx.TimeoutException("LLM timeout")),
    ):
        text_fb, source_fb = asyncio.run(
            gen.generate(
                ten_de_tai="Trợ lý ảo tuyển sinh RAG",
                mo_ta="Hỏi đáp quy chế tuyển sinh",
                tu_khoa="RAG, LLM",
                muc_trung="CAO",
                diem_cao_nhat=0.94,
                similar_topics=sample_matches,
            )
        )
    assert source_fb == "MAU"
    assert "#3" in text_fb


def test_ev12_persists_db_upserts_chroma_publishes_ev13_and_is_idempotent(tmp_path: Path) -> None:
    cfg, store, repo, embedder, app = _build_test_env(tmp_path)
    try:
        # Nạp sẵn đề tài #3 để so khớp
        store.upsert_topic(
            TopicVectorRecord(
                ma_de_tai=3,
                ten_de_tai="Chatbot tư vấn tuyển sinh bằng RAG",
                document="Chatbot tư vấn tuyển sinh bằng RAG",
                embedding=_unit([1.0, 0.0, 0.0]),
                ma_nganh="KHMT",
                trang_thai="DANG_THUC_HIEN",
            )
        )

        published_events: list[tuple[str, dict[str, Any]]] = []

        async def fake_publisher(routing_key: str, envelope: dict[str, Any]) -> bool:
            published_events.append((routing_key, envelope))
            return True

        dup_service: DuplicateCheckService = app.state.duplicate_service
        dup_service.set_publisher(fake_publisher)

        ev12_envelope = {
            "eventId": "ev12-unique-id-001",
            "eventType": EV12_TYPE,
            "version": 1,
            "occurredAt": "2026-12-19T04:00:00Z",
            "producer": "topic-service",
            "correlationId": "corr-ev12-001",
            "data": {
                "maDeTai": 205,
                "tenDeTai": "Trợ lý ảo hỏi đáp tuyển sinh đại học dùng RAG",
                "moTa": "Hệ thống hỏi đáp quy chế tuyển sinh",
                "tuKhoa": "RAG, tuyển sinh",
                "maNganh": "KHMT",
                "maGV": "GV002",
                "trangThai": "CHO_DUYET",
            },
        }

        # Lần 1: xử lý thành công -> lưu DB, nạp Chroma, phát EV-13
        result1 = asyncio.run(dup_service.handle_ev12_event(ev12_envelope))
        assert result1 is not None
        assert result1.mucTrung == "CAO"
        assert result1.maKetQua is not None
        assert result1.daLuuKhoVector is True

        # Đề tài #205 đã được nạp vào Chroma
        saved_vec = store.get_topic(205)
        assert saved_vec is not None
        assert saved_vec["metadata"]["maNganh"] == "KHMT"

        # EV-13 đã được phát đúng routing key & payload
        assert len(published_events) == 1
        rk, ev13 = published_events[0]
        assert rk == EV13_ROUTING_KEY
        assert ev13["eventType"] == EV13_TYPE
        assert ev13["producer"] == "ai-service"
        assert ev13["correlationId"] == "corr-ev12-001"
        assert ev13["data"]["maDeTai"] == 205
        assert ev13["data"]["mucTrung"] == "CAO"
        assert ev13["data"]["nguonNhanXet"] == "MAU"

        # Outbox không còn bản ghi PENDING (đã đánh dấu SENT)
        assert repo.get_pending_outbox() == []

        # Lần 2 gửi trùng cùng eventId -> bị bỏ qua (idempotent), không phát EV-13 lần 2
        result2 = asyncio.run(dup_service.handle_ev12_event(ev12_envelope))
        assert result2 is None
        assert len(published_events) == 1

        # Tra cứu lại qua API GET /ai/ket-qua-trung/205
        gv_tok = _make_token("GV", ma_dinh_danh="GV002")
        with TestClient(app) as client:
            r_get = client.get(
                "/ai/ket-qua-trung/205",
                headers={"Authorization": f"Bearer {gv_tok}"},
            )
            assert r_get.status_code == 200
            body = r_get.json()
            assert body["maDeTai"] == 205
            assert body["mucTrung"] == "CAO"
            assert body["danhSachTuongDong"][0]["maDeTai"] == 3

            r_404 = client.get(
                "/ai/ket-qua-trung/99999",
                headers={"Authorization": f"Bearer {gv_tok}"},
            )
            assert r_404.status_code == 404
            assert r_404.json()["code"] == "KHONG_TIM_THAY"
    finally:
        repo.close()


def test_real_embedding_end_to_end_vietnamese_rag(tmp_path: Path, monkeypatch) -> None:
    """Kiểm thử tích hợp thật với mô hình MiniLM đã chốt ở D1 trên văn bản tiếng Việt."""
    monkeypatch.setenv("HF_HUB_OFFLINE", "1")
    cfg = Settings(
        jwt_access_secret=TEST_JWT_SECRET,
        embedding_model="sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2",
        dup_high=0.80,
        dup_medium=0.40,
        ai_top_k=5,
        ai_llm_enabled=False,
        chroma_persist_dir=str(tmp_path / "chroma_real"),
        rabbitmq_enabled=False,
        database_url=f"sqlite:///{(tmp_path / 'qldatn_ai_real.db').as_posix()}",
    )
    store = ChromaVectorStore(persist_dir=cfg.chroma_persist_dir)
    repo = AiRepository(cfg.sqlalchemy_database_url, create_tables=True)
    embedder = EmbeddingService(model_name=cfg.embedding_model)
    try:
        base_doc = build_topic_text(
            "Ứng dụng học sâu nhận diện khuôn mặt hỗ trợ điểm danh sinh viên tự động",
            "Xây dựng mô hình nhận diện khuôn mặt thời gian thực dùng ArcFace tích hợp camera lớp học.",
            "deep learning, nhận diện khuôn mặt, điểm danh sinh viên",
        )
        base_vec = embedder.encode_documents([base_doc])[0]
        store.upsert_topic(
            TopicVectorRecord(
                ma_de_tai=2,
                ten_de_tai="Ứng dụng học sâu nhận diện khuôn mặt hỗ trợ điểm danh sinh viên tự động",
                document=base_doc,
                embedding=base_vec,
                ma_nganh="KHMT",
                trang_thai="DA_NGHIEM_THU",
            )
        )

        app = create_app(
            settings=cfg,
            vector_store=store,
            embedder=embedder,
            repository=repo,
            enable_rabbitmq=False,
        )
        qtv_tok = _make_token("QTV", ma_dinh_danh=None)
        headers = {"Authorization": f"Bearer {qtv_tok}"}

        with TestClient(app) as client:
            # Đề tài diễn đạt lại trùng ý -> CAO
            r_dup = client.post(
                "/ai/kiem-tra-trung",
                json={
                    "tenDeTai": "Phát triển hệ thống điểm danh lớp học tự động bằng nhận dạng khuôn mặt sử dụng Deep Learning",
                    "moTa": "Áp dụng mạng học sâu nhận diện khuôn mặt sinh viên từ camera lớp học để ghi nhận chuyên cần.",
                    "tuKhoa": "nhận dạng khuôn mặt, điểm danh, học sâu",
                },
                headers=headers,
            )
            assert r_dup.status_code == 200
            assert r_dup.json()["mucTrung"] == "CAO"
            assert r_dup.json()["danhSachTuongDong"][0]["maDeTai"] == 2

            # Đề tài khác hẳn -> THAP
            r_diff = client.post(
                "/ai/kiem-tra-trung",
                json={
                    "tenDeTai": "Thiết kế hệ thống đặt tour du lịch sinh thái và đánh giá homestay",
                    "moTa": "Giới thiệu lịch trình du lịch địa phương và đặt phòng trực tuyến.",
                    "tuKhoa": "du lịch, homestay, đặt tour",
                },
                headers=headers,
            )
            assert r_diff.status_code == 200
            assert r_diff.json()["mucTrung"] == "THAP"
    finally:
        repo.close()
