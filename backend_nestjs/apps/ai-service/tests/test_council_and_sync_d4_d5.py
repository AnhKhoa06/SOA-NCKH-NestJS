"""Kiểm thử toàn diện cho D4 (Gợi ý hội đồng - FR-33) và D5 (Nạp kho vector POST /ai/nap-kho)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import jwt
from fastapi.testclient import TestClient

from app.clients import UpstreamNotFoundError, UpstreamServiceError
from app.config import Settings
from app.database import AiRepository
from app.embeddings import EmbeddingService
from app.main import create_app
from app.vector_store import ChromaVectorStore, TopicVectorRecord


TEST_JWT_SECRET = "test-secret-for-d4-d5-verification-32-bytes"


def _make_token(role: str, ma_dinh_danh: str | None = None) -> str:
    return jwt.encode(
        {
            "sub": "1",
            "username": role.lower() + "01",
            "role": role,
            "maDinhDanh": ma_dinh_danh,
        },
        TEST_JWT_SECRET,
        algorithm="HS256",
    )


def _unit(values: list[float]) -> list[float]:
    norm = sum(v * v for v in values) ** 0.5
    return [v / norm for v in values]


class MockTopicAcademicClient:
    """Giả lập HTTP client gọi Topic (3002) và Academic (3001) để kiểm thử cô lập D4 & D5."""

    def __init__(
        self,
        *,
        topics: list[dict[str, Any]],
        lecturers: list[dict[str, Any]],
        fail_topic: bool = False,
        fail_academic: bool = False,
    ) -> None:
        self.topics = topics
        self.lecturers = lecturers
        self.fail_topic = fail_topic
        self.fail_academic = fail_academic
        self.captured_headers: list[tuple[str | None, str | None]] = []

    async def get_topic(
        self,
        ma_de_tai: int,
        *,
        authorization: str | None = None,
        correlation_id: str | None = None,
    ) -> dict[str, Any]:
        self.captured_headers.append((authorization, correlation_id))
        if self.fail_topic:
            raise UpstreamServiceError("Dịch vụ đề tài (Topic Service)", "Connection refused")
        for t in self.topics:
            if int(t["maDeTai"]) == int(ma_de_tai):
                return t
        raise UpstreamNotFoundError(f"Không tìm thấy đề tài có mã #{ma_de_tai}.")

    async def list_topics(
        self,
        *,
        authorization: str | None = None,
        correlation_id: str | None = None,
        ma_gv: str | None = None,
        page_size: int = 100,
    ) -> list[dict[str, Any]]:
        self.captured_headers.append((authorization, correlation_id))
        if self.fail_topic:
            raise UpstreamServiceError("Dịch vụ đề tài (Topic Service)", "Timeout")
        if ma_gv:
            code = ma_gv.strip().upper()
            return [t for t in self.topics if str(t.get("maGV", "")).upper() == code]
        return list(self.topics)

    async def get_lecturer(
        self,
        ma_gv: str,
        *,
        authorization: str | None = None,
        correlation_id: str | None = None,
    ) -> dict[str, Any] | None:
        self.captured_headers.append((authorization, correlation_id))
        if self.fail_academic:
            raise UpstreamServiceError("Dịch vụ học vụ (Academic Service)", "Timeout")
        code = ma_gv.strip().upper()
        for gv in self.lecturers:
            if str(gv.get("maGV", "")).upper() == code:
                return gv
        return None

    async def list_active_lecturers(
        self,
        *,
        authorization: str | None = None,
        correlation_id: str | None = None,
        page_size: int = 100,
    ) -> list[dict[str, Any]]:
        self.captured_headers.append((authorization, correlation_id))
        if self.fail_academic:
            raise UpstreamServiceError("Dịch vụ học vụ (Academic Service)", "500 Error")
        return [
            gv
            for gv in self.lecturers
            if str(gv.get("trangThai") or "HOAT_DONG").upper() == "HOAT_DONG"
        ]


class DeterministicDomainEmbedder:
    model_name = "mock-domain-embedder"

    def _vec(self, text: str) -> list[float]:
        low = text.lower()
        if any(k in low for k in ("rag", "llm", "nlp", "chatbot", "phobert")):
            return _unit([1.0, 0.0, 0.0])
        if any(k in low for k in ("deep learning", "học sâu", "yolo", "khuôn mặt")):
            return _unit([0.8, 0.6, 0.0])
        if any(k in low for k in ("iot", "esp32", "mqtt", "cảm biến")):
            return _unit([0.0, 0.0, 1.0])
        return _unit([0.2, 0.2, 0.96])

    def encode_query(self, text: str) -> list[float]:
        return self._vec(text)

    def encode_documents(self, texts: list[str]) -> list[list[float]]:
        return [self._vec(t) for t in texts]

    @staticmethod
    def cosine_similarity(a: list[float], b: list[float]) -> float:
        return EmbeddingService.cosine_similarity(a, b)


SAMPLE_LECTURERS = [
    {"maGV": "GV001", "hoTen": "TS. Nguyễn Minh Khoa", "maKhoa": "CNTT", "trangThai": "HOAT_DONG"},
    {"maGV": "GV007", "hoTen": "ThS. Bùi Anh Đức", "maKhoa": "CNTT", "trangThai": "HOAT_DONG"},  # Cùng khoa CNTT, 0 đề tài -> ít dữ liệu
    {"maGV": "GV002", "hoTen": "PGS.TS. Trần Thị Lan", "maKhoa": "CNTT", "trangThai": "HOAT_DONG"},  # Cùng khoa CNTT, chuyên RAG/NLP -> Top 1
    {"maGV": "GV006", "hoTen": "TS. Đặng Văn Tuấn", "maKhoa": "CNTT", "trangThai": "HOAT_DONG"},  # Cùng khoa CNTT, chuyên Deep Learning -> Top 2
    {"maGV": "GV004", "hoTen": "ThS. Phạm Quốc Hùng", "maKhoa": "KTCN", "trangThai": "HOAT_DONG"},  # Khoa khác, chuyên IoT -> sau cùng khoa có dữ liệu
    {"maGV": "GV008", "hoTen": "ThS. Ngô Thanh Bình", "maKhoa": "KTCN", "trangThai": "HOAT_DONG"},  # 0 đề tài -> ít dữ liệu, xếp cuối
    {"maGV": "GV009", "hoTen": "TS. Đã Nghỉ Hưu", "maKhoa": "CNTT", "trangThai": "NGUNG_HOAT_DONG"},  # Ngừng hoạt động -> loại
]

SAMPLE_TOPICS = [
    {
        "maDeTai": 100,
        "tenDeTai": "Xây dựng trợ lý ảo tư vấn tuyển sinh bằng RAG và LLM",
        "moTa": "Hệ thống hỏi đáp quy chế tuyển sinh dùng kho vector và mô hình ngôn ngữ lớn.",
        "tuKhoa": "RAG, LLM, chatbot",
        "maGV": "GV001",
        "maNganh": "KTPM",
        "trangThai": "CHO_NGHIEM_THU",
    },
    {
        "maDeTai": 101,
        "tenDeTai": "Phân tích cảm xúc bình luận tiếng Việt bằng PhoBERT và NLP",
        "moTa": "Xử lý ngôn ngữ tự nhiên tiếng Việt.",
        "tuKhoa": "NLP, PhoBERT, chatbot",
        "maGV": "GV002",
        "maNganh": "KHMT",
        "trangThai": "DA_NGHIEM_THU",
    },
    {
        "maDeTai": 102,
        "tenDeTai": "Ứng dụng học sâu nhận diện khuôn mặt điểm danh sinh viên",
        "moTa": "Thị giác máy tính và Deep Learning.",
        "tuKhoa": "deep learning, khuôn mặt",
        "maGV": "GV006",
        "maNganh": "KHMT",
        "trangThai": "DA_NGHIEM_THU",
    },
    {
        "maDeTai": 103,
        "tenDeTai": "Hệ thống giám sát nông nghiệp thông minh dùng IoT và ESP32",
        "moTa": "Cảm biến độ ẩm truyền qua MQTT.",
        "tuKhoa": "IoT, ESP32, MQTT",
        "maGV": "GV004",
        "maNganh": "MMT",
        "trangThai": "DA_NGHIEM_THU",
    },
    {
        # Đề tài bị từ chối của GV008 -> phải bị bỏ qua, GV008 vẫn tính là 0 đề tài hợp lệ
        "maDeTai": 104,
        "tenDeTai": "Đề tài bị từ chối về RAG",
        "moTa": "RAG LLM",
        "tuKhoa": "RAG",
        "maGV": "GV008",
        "maNganh": "ATTT",
        "trangThai": "BI_TU_CHOI",
    },
]


def _make_app(
    tmp_path: Path,
    *,
    client: MockTopicAcademicClient,
    embedder: Any = None,
):
    cfg = Settings(
        jwt_access_secret=TEST_JWT_SECRET,
        chroma_persist_dir=str(tmp_path / "chroma"),
        rabbitmq_enabled=False,
        database_url=f"sqlite:///{(tmp_path / 'qldatn_ai_d4d5.db').as_posix()}",
    )
    store = ChromaVectorStore(persist_dir=cfg.chroma_persist_dir)
    repo = AiRepository(cfg.sqlalchemy_database_url, create_tables=True)
    app = create_app(
        settings=cfg,
        vector_store=store,
        embedder=embedder or DeterministicDomainEmbedder(),
        repository=repo,
        http_client=client,  # type: ignore[arg-type]
        enable_rabbitmq=False,
    )
    return store, repo, app


def test_d4_rbac_and_validation(tmp_path: Path) -> None:
    mock_client = MockTopicAcademicClient(topics=SAMPLE_TOPICS, lecturers=SAMPLE_LECTURERS)
    _, repo, app = _make_app(tmp_path, client=mock_client)
    try:
        with TestClient(app) as client:
            # Thiếu token -> 401
            assert client.get("/ai/goi-y-hoi-dong?maDeTai=100").status_code == 401

            # GV không được gọi (chỉ QTV) -> 403
            gv_tok = _make_token("GV", "GV001")
            r_gv = client.get(
                "/ai/goi-y-hoi-dong?maDeTai=100",
                headers={"Authorization": f"Bearer {gv_tok}"},
            )
            assert r_gv.status_code == 403
            assert r_gv.json()["code"] == "KHONG_CO_QUYEN"

            # SV -> 403
            sv_tok = _make_token("SV", "SV001")
            assert (
                client.get(
                    "/ai/goi-y-hoi-dong?maDeTai=100",
                    headers={"Authorization": f"Bearer {sv_tok}"},
                ).status_code
                == 403
            )

            # Thiếu maDeTai -> 400
            qtv_tok = _make_token("QTV")
            r_bad = client.get(
                "/ai/goi-y-hoi-dong",
                headers={"Authorization": f"Bearer {qtv_tok}"},
            )
            assert r_bad.status_code == 400
            assert r_bad.json()["code"] == "DU_LIEU_KHONG_HOP_LE"
    finally:
        repo.close()


def test_d4_br20_filtering_ranking_and_low_data_note(tmp_path: Path) -> None:
    mock_client = MockTopicAcademicClient(topics=SAMPLE_TOPICS, lecturers=SAMPLE_LECTURERS)
    store, repo, app = _make_app(tmp_path, client=mock_client)
    try:
        qtv_tok = _make_token("QTV")
        with TestClient(app) as client:
            res = client.get(
                "/ai/goi-y-hoi-dong?maDeTai=100&soNguoi=8",
                headers={
                    "Authorization": f"Bearer {qtv_tok}",
                    "X-Correlation-Id": "corr-d4-001",
                },
            )
            assert res.status_code == 200
            body = res.json()

            assert body["maDeTai"] == 100
            assert body["maGVHuongDan"] == "GV001"
            assert body["maKhoaUuTien"] == "CNTT"
            assert body["maKhoaBiLoai"] is None
            # Chỉ loại cứng GV001 (GVHD) = 1 người xung đột
            assert body["soBiLoaiXungDot"] == 1
            # Hợp lệ còn 5 người đang hoạt động (trừ GV001 là GVHD và GV009 ngừng hoạt động)
            assert body["tongGiangVienHopLe"] == 5

            ranked = body["danhSachGoiY"]
            ranked_codes = [x["maGV"] for x in ranked]
            assert "GV001" not in ranked_codes
            assert "GV009" not in ranked_codes
            # Thứ tự: cùng khoa có dữ liệu (GV002=1.0 > GV006=0.8) -> khác khoa có dữ liệu (GV004) -> ít dữ liệu (GV007 cùng khoa, GV008 khác khoa)
            assert ranked_codes == ["GV002", "GV006", "GV004", "GV007", "GV008"]

            assert ranked[0]["diem"] >= 0.99
            assert ranked[0]["cungKhoa"] is True
            assert ranked[0]["nganhChuyenMon"] == ["KHMT"]
            assert ranked[0]["itDuLieu"] is False
            assert ranked[0]["soDeTaiDaHuongDan"] == 1
            assert "100.0%" in ranked[0]["lyDo"]

            # GV008 ít dữ liệu (đề tài #104 BI_TU_CHOI bị loại) -> xếp cuối kèm ghi chú
            assert ranked[-1]["maGV"] == "GV008"
            assert ranked[-1]["itDuLieu"] is True
            assert ranked[-1]["diem"] == 0.0
            assert ranked[-1]["ghiChu"] and "ít dữ liệu" in ranked[-1]["ghiChu"].lower()

            # Đã đồng bộ 3 GV có dữ liệu vào Chroma `chuyen_mon_giang_vien`
            assert store.count_lecturers() == 3

            # Đã chuyển tiếp nguyên Authorization & X-Correlation-Id cho dịch vụ phụ thuộc
            assert any(
                auth == f"Bearer {qtv_tok}" and cid == "corr-d4-001"
                for auth, cid in mock_client.captured_headers
            )

            # Kiểm tra giới hạn soNguoi=2
            res_top2 = client.get(
                "/ai/goi-y-hoi-dong?maDeTai=100&soNguoi=2",
                headers={"Authorization": f"Bearer {qtv_tok}"},
            )
            assert res_top2.status_code == 200
            assert [x["maGV"] for x in res_top2.json()["danhSachGoiY"]] == ["GV002", "GV006"]
    finally:
        repo.close()


def test_d4_upstream_404_and_503(tmp_path: Path) -> None:
    qtv_tok = _make_token("QTV")
    headers = {"Authorization": f"Bearer {qtv_tok}"}

    # Đề tài không tồn tại -> 404
    c_404 = MockTopicAcademicClient(topics=SAMPLE_TOPICS, lecturers=SAMPLE_LECTURERS)
    _, repo1, app1 = _make_app(tmp_path / "t1", client=c_404)
    try:
        with TestClient(app1) as client:
            r = client.get("/ai/goi-y-hoi-dong?maDeTai=9999", headers=headers)
            assert r.status_code == 404
            assert r.json()["code"] == "KHONG_TIM_THAY"
    finally:
        repo1.close()

    # Topic Service lỗi -> 503
    c_503_t = MockTopicAcademicClient(
        topics=SAMPLE_TOPICS, lecturers=SAMPLE_LECTURERS, fail_topic=True
    )
    _, repo2, app2 = _make_app(tmp_path / "t2", client=c_503_t)
    try:
        with TestClient(app2) as client:
            r = client.get("/ai/goi-y-hoi-dong?maDeTai=100", headers=headers)
            assert r.status_code == 503
            assert r.json()["code"] == "DICH_VU_KHONG_PHAN_HOI"
    finally:
        repo2.close()

    # Academic Service lỗi -> 503
    c_503_a = MockTopicAcademicClient(
        topics=SAMPLE_TOPICS, lecturers=SAMPLE_LECTURERS, fail_academic=True
    )
    _, repo3, app3 = _make_app(tmp_path / "t3", client=c_503_a)
    try:
        with TestClient(app3) as client:
            r = client.get("/ai/goi-y-hoi-dong?maDeTai=100", headers=headers)
            assert r.status_code == 503
            assert r.json()["code"] == "DICH_VU_KHONG_PHAN_HOI"
    finally:
        repo3.close()


def test_d5_nap_kho_idempotent_clears_stale_and_handles_rbac(tmp_path: Path) -> None:
    mock_client = MockTopicAcademicClient(topics=SAMPLE_TOPICS, lecturers=SAMPLE_LECTURERS)
    store, repo, app = _make_app(tmp_path, client=mock_client)
    try:
        # Giả lập kho đang có 1 bản ghi mẫu cũ (#777) trước khi đồng bộ từ Topic
        store.upsert_topic(
            TopicVectorRecord(
                ma_de_tai=777,
                ten_de_tai="Đề tài mẫu cũ cần dọn",
                document="Đề tài mẫu cũ",
                embedding=_unit([1.0, 0.0, 0.0]),
                ma_nganh="KTPM",
                trang_thai="DANG_MO",
            )
        )
        assert store.count_topics() == 1

        gv_tok = _make_token("GV", "GV001")
        qtv_tok = _make_token("QTV")

        with TestClient(app) as client:
            # GV không được nạp kho -> 403
            r_gv = client.post(
                "/ai/nap-kho",
                headers={"Authorization": f"Bearer {gv_tok}"},
            )
            assert r_gv.status_code == 403

            # QTV gọi lần 1 (mặc định lamSachTruoc=True) -> xóa #777, nạp 5 đề tài + 4 GV có đề tài hợp lệ
            r1 = client.post(
                "/ai/nap-kho",
                headers={"Authorization": f"Bearer {qtv_tok}"},
            )
            assert r1.status_code == 200
            b1 = r1.json()
            assert b1["tongDeTaiTuTopic"] == 5
            assert b1["soDeTaiDaNap"] == 5
            # 4 GV có đề tài không bị BI_TU_CHOI: GV001 (#100), GV002 (#101), GV006 (#102), GV004 (#103)
            assert b1["soGiangVienDaNap"] == 4
            assert b1["daLamSachTruoc"] is True
            assert b1["khoVector"]["collections"]["de_tai"] == 5
            assert b1["khoVector"]["collections"]["chuyen_mon_giang_vien"] == 4
            assert store.get_topic(777) is None
            assert store.get_topic(100) is not None

            # QTV gọi lại lần 2 -> idempotent, số lượng giữ nguyên không nhân đôi
            r2 = client.post(
                "/ai/nap-kho",
                json={"lamSachTruoc": False, "napGiangVien": True},
                headers={"Authorization": f"Bearer {qtv_tok}"},
            )
            assert r2.status_code == 200
            assert r2.json()["khoVector"]["collections"]["de_tai"] == 5
            assert r2.json()["khoVector"]["collections"]["chuyen_mon_giang_vien"] == 4
    finally:
        repo.close()


def test_d5_nap_kho_partial_warning_when_academic_down(tmp_path: Path) -> None:
    mock_client = MockTopicAcademicClient(
        topics=SAMPLE_TOPICS, lecturers=SAMPLE_LECTURERS, fail_academic=True
    )
    _, repo, app = _make_app(tmp_path, client=mock_client)
    try:
        qtv_tok = _make_token("QTV")
        with TestClient(app) as client:
            res = client.post(
                "/ai/nap-kho",
                headers={"Authorization": f"Bearer {qtv_tok}"},
            )
            assert res.status_code == 200
            body = res.json()
            assert body["soDeTaiDaNap"] == 5
            assert body["soGiangVienDaNap"] == 0
            assert len(body["canhBao"]) == 1
    finally:
        repo.close()


def test_d4_real_embedding_vietnamese_council_ranking(tmp_path: Path, monkeypatch) -> None:
    """Kiểm thử thật D4 với mô hình MiniLM tiếng Việt: GV chuyên NLP/AI phải đứng trên GV IoT."""
    monkeypatch.setenv("HF_HUB_OFFLINE", "1")
    mock_client = MockTopicAcademicClient(topics=SAMPLE_TOPICS, lecturers=SAMPLE_LECTURERS)
    real_embedder = EmbeddingService(
        model_name="sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
    )
    _, repo, app = _make_app(tmp_path, client=mock_client, embedder=real_embedder)
    try:
        qtv_tok = _make_token("QTV")
        with TestClient(app) as client:
            res = client.get(
                "/ai/goi-y-hoi-dong?maDeTai=100&soNguoi=5",
                headers={"Authorization": f"Bearer {qtv_tok}"},
            )
            assert res.status_code == 200
            ranked = res.json()["danhSachGoiY"]
            codes = [c["maGV"] for c in ranked]
            # GV002 (NLP/PhoBERT) phải xếp cao hơn GV004 (IoT/ESP32), và GV008 (0 đề tài) phải đứng cuối
            assert codes.index("GV002") < codes.index("GV004")
            assert codes[-1] == "GV008"
            assert ranked[-1]["itDuLieu"] is True
    finally:
        repo.close()
