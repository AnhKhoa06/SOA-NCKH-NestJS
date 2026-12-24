"""DTO đầu vào/đầu ra chuẩn camelCase (SRS 3.1, FR-32)."""

from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field, field_validator


MucTrungType = Literal["THAP", "TRUNG_BINH", "CAO"]
NguonNhanXetType = Literal["LLM", "MAU"]


class CheckDuplicateRequest(BaseModel):
    """Dữ liệu đầu vào cho `POST /ai/kiem-tra-trung` (GV/QTV xem trước hoặc lưu)."""

    tenDeTai: str = Field(
        ...,
        min_length=3,
        max_length=255,
        description="Tên đề tài cần kiểm tra trùng lặp",
    )
    moTa: str | None = Field(
        default=None,
        max_length=5000,
        description="Mô tả chi tiết mục tiêu, phạm vi, phương pháp của đề tài",
    )
    tuKhoa: str | None = Field(
        default=None,
        max_length=500,
        description="Danh sách từ khóa cách nhau bởi dấu phẩy",
    )
    maDeTai: int | None = Field(
        default=None,
        ge=1,
        description="Mã đề tài (nếu đã tạo trong Topic Service; dùng để loại chính nó khi so khớp)",
    )
    maNganh: str | None = Field(
        default=None,
        max_length=20,
        description="Mã ngành của đề tài",
    )
    maGV: str | None = Field(
        default=None,
        max_length=20,
        description="Mã giảng viên đề xuất",
    )
    trangThai: str = Field(
        default="CHO_DUYET",
        max_length=30,
        description="Trạng thái đề tài khi cần cập nhật vào kho vector",
    )
    topK: int | None = Field(
        default=None,
        ge=1,
        le=20,
        description="Số lượng đề tài tương đồng tối đa trả về (mặc định AI_TOP_K=5)",
    )
    luuKetQua: bool = Field(
        default=False,
        description=(
            "Nếu true (và có maDeTai): lưu bảng KetQuaTuongDong, nạp vào kho vector và phát EV-13. "
            "Mặc định false để GV/QTV xem trước không làm bẩn kho vector."
        ),
    )

    @field_validator("tenDeTai")
    @classmethod
    def strip_ten_de_tai(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError("Tên đề tài phải có ít nhất 3 ký tự.")
        return cleaned


class SimilarTopicItem(BaseModel):
    """Một đề tài tương đồng trả về trong danh sách Top-K."""

    maDeTai: int
    tenDeTai: str
    diem: float = Field(..., ge=0.0, le=1.0)
    maNganh: str = ""
    trangThai: str = ""


class CheckDuplicateResponse(BaseModel):
    """Đầu ra chuẩn FR-32 (D3 bước 7)."""

    maDeTai: int | None = None
    mucTrung: MucTrungType
    diemCaoNhat: float = Field(..., ge=0.0, le=1.0)
    danhSachTuongDong: list[SimilarTopicItem]
    nhanXet: str
    nguonNhanXet: NguonNhanXetType
    luuY: str = (
        "Kết quả kiểm tra trùng lặp từ AI chỉ mang tính tham khảo, "
        "không tự động duyệt hay từ chối đề tài (BR-22)."
    )
    maKetQua: int | None = None
    daLuuKhoVector: bool = False


class EventEnvelope(BaseModel):
    """Khung sự kiện dùng chung (khớp libs/events/src/event-envelope.ts)."""

    eventId: str
    eventType: str
    version: int = 1
    occurredAt: str
    producer: str
    correlationId: str | None = None
    data: dict[str, Any]


# ------------------------------------------------------------------
# D4 — Gợi ý thành viên hội đồng (FR-33, QTV)
# ------------------------------------------------------------------
class CouncilCandidateItem(BaseModel):
    """Một giảng viên được gợi ý tham gia hội đồng nghiệm thu."""

    maGV: str
    hoTen: str
    maKhoa: str
    cungKhoa: bool = False
    nganhChuyenMon: list[str] = Field(default_factory=list)
    diem: float = Field(..., ge=0.0, le=1.0)
    soDeTaiDaHuongDan: int = Field(..., ge=0)
    itDuLieu: bool = False
    lyDo: str
    ghiChu: str | None = None


class CouncilRecommendResponse(BaseModel):
    """Đầu ra chuẩn của `GET /ai/goi-y-hoi-dong?maDeTai=&soNguoi=8` (FR-33)."""

    maDeTai: int
    tenDeTai: str
    maNganh: str = ""
    maGVHuongDan: str | None = None
    maKhoaUuTien: str | None = None
    maKhoaBiLoai: str | None = None
    tongGiangVienHopLe: int
    soBiLoaiXungDot: int
    danhSachGoiY: list[CouncilCandidateItem]
    luuY: str = (
        "Danh sách gợi ý thành viên hội đồng chỉ mang tính tham khảo (BR-22); "
        "đã loại giảng viên hướng dẫn và ưu tiên giảng viên cùng khoa theo chuyên môn ngành."
    )


# ------------------------------------------------------------------
# D5 — Nạp kho vector (`POST /ai/nap-kho`, QTV)
# ------------------------------------------------------------------
class SyncVectorStoreRequest(BaseModel):
    """Tham số tùy chọn khi QTV gọi `POST /ai/nap-kho`."""

    lamSachTruoc: bool = Field(
        default=True,
        description="Nếu true, làm sạch dữ liệu cũ/mẫu trong kho trước khi nạp lại từ Topic Service.",
    )
    napGiangVien: bool = Field(
        default=True,
        description="Nếu true, đồng bộ luôn collection `chuyen_mon_giang_vien` từ Academic + Topic.",
    )


class SyncVectorStoreResponse(BaseModel):
    """Kết quả nạp kho vector Chroma từ dữ liệu thật của Topic & Academic."""

    tongDeTaiTuTopic: int
    soDeTaiDaNap: int
    soGiangVienDaNap: int
    daLamSachTruoc: bool
    thoiGianGiay: float
    khoVector: dict[str, Any]
    canhBao: list[str] = Field(default_factory=list)
