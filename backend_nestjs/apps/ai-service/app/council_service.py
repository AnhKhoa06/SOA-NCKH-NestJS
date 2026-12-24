"""Nghiệp vụ gợi ý thành viên hội đồng nghiệm thu (FR-33, D4 — chỉ QTV)."""

from __future__ import annotations

import asyncio
import logging
from typing import Any

from app.clients import ServiceHttpClient
from app.embeddings import (
    EmbeddingService,
    build_lecturer_profile_text,
    build_topic_text,
)
from app.schemas import CouncilCandidateItem, CouncilRecommendResponse
from app.vector_store import (
    ChromaVectorStore,
    EXCLUDED_TOPIC_STATUSES,
    LecturerVectorRecord,
)

logger = logging.getLogger(__name__)


def _norm_code(value: Any) -> str:
    return str(value or "").strip().upper()


def _extract_keywords(topics: list[dict[str, Any]]) -> list[str]:
    seen: set[str] = set()
    keywords: list[str] = []
    for t in topics:
        raw = str(t.get("tuKhoa") or "")
        for part in raw.split(","):
            kw = part.strip()
            if kw and kw.lower() not in seen:
                seen.add(kw.lower())
                keywords.append(kw)
    return keywords


class CouncilRecommendationService:
    """Triển khai D4 (FR-33):

    1. Lấy thông tin đề tài từ Topic Service (`GET /de-tai/:id`, 404 nếu không có, 503 nếu lỗi).
    2. Lấy danh sách giảng viên đang hoạt động từ Academic Service (`GET /giang-vien`, 503 nếu lỗi).
    3. Loại giảng viên hướng dẫn và toàn bộ giảng viên cùng khoa với GVHD (BR-20).
    4. Với mỗi giảng viên hợp lệ, gọi Topic (`GET /de-tai?maGV=`) để dựng hồ sơ chuyên môn
       từ tên đề tài + từ khóa đã hướng dẫn, chuyển thành vector và cập nhật Chroma `chuyen_mon_giang_vien`.
    5. Xếp hạng theo độ tương đồng cosine với đề tài cần nghiệm thu; giảng viên ít/chưa có
       dữ liệu đề tài hướng dẫn xếp thấp kèm ghi chú rõ ràng.
    """

    def __init__(
        self,
        *,
        http_client: ServiceHttpClient,
        embedder: EmbeddingService,
        vector_store: ChromaVectorStore,
    ) -> None:
        self.http_client = http_client
        self.embedder = embedder
        self.vector_store = vector_store

    async def recommend(
        self,
        *,
        ma_de_tai: int,
        so_nguoi: int = 8,
        authorization: str | None = None,
        correlation_id: str | None = None,
    ) -> CouncilRecommendResponse:
        # 1. Lấy đề tài từ Topic Service & danh sách giảng viên từ Academic Service
        topic = await self.http_client.get_topic(
            ma_de_tai,
            authorization=authorization,
            correlation_id=correlation_id,
        )
        lecturers = await self.http_client.list_active_lecturers(
            authorization=authorization,
            correlation_id=correlation_id,
        )

        ten_de_tai = str(topic.get("tenDeTai") or "").strip()
        mo_ta = topic.get("moTa")
        tu_khoa = topic.get("tuKhoa")
        ma_nganh = str(topic.get("maNganh") or "")
        supervisor_ma_gv = _norm_code(topic.get("maGV"))

        # 2. Xác định khoa của giảng viên hướng dẫn để lọc BR-20
        supervisor_ma_khoa = ""
        if supervisor_ma_gv:
            for gv in lecturers:
                if _norm_code(gv.get("maGV")) == supervisor_ma_gv:
                    supervisor_ma_khoa = _norm_code(gv.get("maKhoa"))
                    break
            if not supervisor_ma_khoa:
                gv_detail = await self.http_client.get_lecturer(
                    supervisor_ma_gv,
                    authorization=authorization,
                    correlation_id=correlation_id,
                )
                if gv_detail:
                    supervisor_ma_khoa = _norm_code(gv_detail.get("maKhoa"))

        # 3. Lọc xung đột lợi ích: loại cứng GV hướng dẫn và GV ngừng hoạt động;
        # giữ lại các GV khác cùng khoa để xếp hạng theo chuyên môn ngành & đề tài (thực tế hội đồng cấp Khoa)
        eligible: list[dict[str, Any]] = []
        excluded_count = 0
        for gv in lecturers:
            gv_code = _norm_code(gv.get("maGV"))
            gv_status = _norm_code(gv.get("trangThai") or "HOAT_DONG")
            if not gv_code or gv_status == "NGUNG_HOAT_DONG":
                continue
            if supervisor_ma_gv and gv_code == supervisor_ma_gv:
                excluded_count += 1
                continue
            eligible.append(gv)

        if not eligible:
            return CouncilRecommendResponse(
                maDeTai=ma_de_tai,
                tenDeTai=ten_de_tai,
                maNganh=ma_nganh,
                maGVHuongDan=supervisor_ma_gv or None,
                maKhoaUuTien=supervisor_ma_khoa or None,
                maKhoaBiLoai=None,
                tongGiangVienHopLe=0,
                soBiLoaiXungDot=excluded_count,
                danhSachGoiY=[],
            )

        # 4. Lấy danh sách đề tài đã hướng dẫn của từng giảng viên hợp lệ (GET /de-tai?maGV=)
        semaphore = asyncio.Semaphore(8)

        async def _fetch_gv_topics(gv_code: str) -> list[dict[str, Any]]:
            async with semaphore:
                raw_topics = await self.http_client.list_topics(
                    authorization=authorization,
                    correlation_id=correlation_id,
                    ma_gv=gv_code,
                )
                return [
                    t
                    for t in raw_topics
                    if _norm_code(t.get("trangThai")) not in EXCLUDED_TOPIC_STATUSES
                    and int(t.get("maDeTai") or 0) != ma_de_tai
                ]

        topics_per_gv = await asyncio.gather(
            *(_fetch_gv_topics(_norm_code(gv.get("maGV"))) for gv in eligible)
        )

        # 5. Sinh vector đề tài mục tiêu và hồ sơ chuyên môn các giảng viên có dữ liệu
        topic_text = build_topic_text(ten_de_tai, mo_ta, tu_khoa)
        target_vec = self.embedder.encode_query(topic_text)

        rich_indices: list[int] = []
        rich_docs: list[str] = []
        rich_keywords: dict[int, list[str]] = {}
        for idx, (gv, gv_topics) in enumerate(zip(eligible, topics_per_gv)):
            if gv_topics:
                titles = [str(t.get("tenDeTai") or "") for t in gv_topics]
                kws = _extract_keywords(gv_topics)
                profile_doc = build_lecturer_profile_text(
                    str(gv.get("hoTen") or ""),
                    titles,
                    kws,
                )
                rich_indices.append(idx)
                rich_docs.append(profile_doc)
                rich_keywords[idx] = kws

        rich_vectors = self.embedder.encode_documents(rich_docs) if rich_docs else []
        rich_vec_map = {idx: vec for idx, vec in zip(rich_indices, rich_vectors)}
        rich_doc_map = {idx: doc for idx, doc in zip(rich_indices, rich_docs)}

        # Cập nhật luôn vào collection `chuyen_mon_giang_vien` của Chroma
        chroma_records: list[LecturerVectorRecord] = []
        candidates: list[CouncilCandidateItem] = []

        for idx, (gv, gv_topics) in enumerate(zip(eligible, topics_per_gv)):
            gv_code = _norm_code(gv.get("maGV"))
            ho_ten = str(gv.get("hoTen") or gv_code).strip()
            ma_khoa = _norm_code(gv.get("maKhoa"))
            cung_khoa = bool(supervisor_ma_khoa and ma_khoa == supervisor_ma_khoa)
            so_de_tai = len(gv_topics)
            gv_majors: list[str] = []
            for t in gv_topics:
                m = _norm_code(t.get("maNganh"))
                if m and m not in gv_majors:
                    gv_majors.append(m)

            if so_de_tai == 0:
                candidates.append(
                    CouncilCandidateItem(
                        maGV=gv_code,
                        hoTen=ho_ten,
                        maKhoa=ma_khoa,
                        cungKhoa=cung_khoa,
                        nganhChuyenMon=[],
                        diem=0.0,
                        soDeTaiDaHuongDan=0,
                        itDuLieu=True,
                        lyDo=(
                            f"Giảng viên cùng khoa {ma_khoa} nhưng chưa có dữ liệu đề tài hướng dẫn để so khớp chuyên môn; xếp cuối danh sách tham khảo."
                            if cung_khoa
                            else "Chưa có dữ liệu đề tài hướng dẫn để so khớp chuyên môn; xếp cuối danh sách tham khảo."
                        ),
                        ghiChu="Giảng viên ít dữ liệu (chưa hướng dẫn đề tài nào trong hệ thống).",
                    )
                )
                continue

            profile_vec = rich_vec_map[idx]
            raw_sim = self.embedder.cosine_similarity(target_vec, profile_vec)
            score = max(0.0, min(1.0, round(raw_sim, 4)))
            kws = rich_keywords[idx]

            chroma_records.append(
                LecturerVectorRecord(
                    ma_gv=gv_code,
                    ho_ten=ho_ten,
                    ma_khoa=ma_khoa,
                    document=rich_doc_map[idx],
                    embedding=profile_vec,
                    so_de_tai=so_de_tai,
                    tu_khoa=", ".join(kws[:15]),
                )
            )

            sample_titles = [
                str(t.get("tenDeTai") or "").strip()
                for t in gv_topics[:2]
                if str(t.get("tenDeTai") or "").strip()
            ]
            title_hint = "; ".join(f'"{t}"' for t in sample_titles)
            kw_hint = f" (từ khóa: {', '.join(kws[:5])})" if kws else ""
            major_hint = f" • Ngành: {', '.join(gv_majors)}" if gv_majors else ""
            scope_hint = f"Khoa {ma_khoa}{major_hint}" if ma_khoa else major_hint.lstrip(" • ")
            pct = score * 100.0
            ly_do = (
                f"Độ phù hợp chuyên môn {pct:.1f}% ({scope_hint}) dựa trên {so_de_tai} đề tài đã hướng dẫn"
                + (f", tiêu biểu: {title_hint}" if title_hint else "")
                + f"{kw_hint}."
            )
            ghi_chu = (
                "Dữ liệu chuyên môn còn ít (mới có 1 đề tài hướng dẫn)."
                if so_de_tai == 1
                else None
            )

            candidates.append(
                CouncilCandidateItem(
                    maGV=gv_code,
                    hoTen=ho_ten,
                    maKhoa=ma_khoa,
                    cungKhoa=cung_khoa,
                    nganhChuyenMon=gv_majors,
                    diem=score,
                    soDeTaiDaHuongDan=so_de_tai,
                    itDuLieu=False,
                    lyDo=ly_do,
                    ghiChu=ghi_chu,
                )
            )

        if chroma_records:
            try:
                self.vector_store.upsert_lecturers_batch(chroma_records)
            except Exception as exc:
                logger.warning("Không thể lưu tạm hồ sơ giảng viên vào Chroma: %s", exc)

        # Sắp xếp thực tế: có dữ liệu chuyên môn -> ưu tiên cùng Khoa (khác GVHD) -> điểm tương đồng giảm dần -> cùng ngành đề tài -> số đề tài
        target_major_norm = _norm_code(ma_nganh)
        candidates.sort(
            key=lambda c: (
                not c.itDuLieu,
                c.cungKhoa,
                c.diem,
                bool(target_major_norm and target_major_norm in c.nganhChuyenMon),
                c.soDeTaiDaHuongDan,
                c.maGV,
            ),
            reverse=True,
        )

        return CouncilRecommendResponse(
            maDeTai=ma_de_tai,
            tenDeTai=ten_de_tai,
            maNganh=ma_nganh,
            maGVHuongDan=supervisor_ma_gv or None,
            maKhoaUuTien=supervisor_ma_khoa or None,
            maKhoaBiLoai=None,
            tongGiangVienHopLe=len(eligible),
            soBiLoaiXungDot=excluded_count,
            danhSachGoiY=candidates[:so_nguoi],
        )
