import { useEffect, useRef, useState } from "react";
import { Download, Eye, Trash2 } from "lucide-react";
import mammoth from "mammoth";
import { api, auth } from "../api";
import { useToast } from "./Toast";
import Modal from "./Modal";
import { fmtDate, getDeadlineBadge } from "../utils/deadline";
import "../pages/DeTai.css";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:3000";
const toList = (res) => (Array.isArray(res) ? res : res?.data || []);

const LOAI_HO_SO_LABEL = {
  THUYET_MINH: "Thuyết minh",
  BAO_CAO_TIEN_DO: "Báo cáo tiến độ",
  BAO_CAO_TONG_KET: "Báo cáo tổng kết",
};

const TRANG_THAI_DE_TAI_LABEL = {
  CHO_DUYET: "Chờ duyệt",
  DANG_MO: "Đang mở",
  DA_DONG: "Đã đóng",
  DANG_THUC_HIEN: "Đang thực hiện",
  CHO_NGHIEM_THU: "Chờ nghiệm thu",
  DA_NGHIEM_THU: "Đã nghiệm thu",
  DA_HUY: "Đã hủy",
  BI_TU_CHOI: "Bị từ chối",
};

function SwipeableHoSoItem({
  hoSo,
  canDelete,
  isOpen,
  deleting,
  onOpenChange,
  onPreview,
  onDelete,
}) {
  const wrapRef = useRef(null);
  const dragRef = useRef(null);
  const suppressClickRef = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState(0);

  const getMaxReveal = () => {
    const w = wrapRef.current?.offsetWidth || 400;
    return Math.round(w * 0.3);
  };

  const handlePointerDown = (e) => {
    if (!canDelete || deleting) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const maxReveal = getMaxReveal();
    const baseOffset = isOpen ? -maxReveal : 0;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseOffset,
      maxReveal,
      active: false,
      currentOffset: baseOffset,
    };
    suppressClickRef.current = false;
  };

  const handlePointerMove = (e) => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;

    if (!st.active) {
      if (Math.abs(dx) < 6) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        dragRef.current = null;
        return;
      }
      st.active = true;
      suppressClickRef.current = true;
      setDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // bỏ qua nếu trình duyệt không hỗ trợ capture
      }
    }

    const next = Math.max(-st.maxReveal, Math.min(0, st.baseOffset + dx));
    st.currentOffset = next;
    setDragOffset(next);
  };

  const finishDrag = (e) => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    dragRef.current = null;

    if (!st.active) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // bỏ qua
    }

    const shouldOpen = st.currentOffset <= -st.maxReveal * 0.42;
    setDragging(false);
    setDragOffset(0);
    onOpenChange(shouldOpen ? hoSo.maHoSo : null);

    setTimeout(() => {
      suppressClickRef.current = false;
    }, 50);
  };

  const handleCardClickCapture = (e) => {
    if (suppressClickRef.current) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (isOpen) {
      e.preventDefault();
      e.stopPropagation();
      onOpenChange(null);
    }
  };

  const cardStyle = dragging
    ? { transform: `translateX(${dragOffset}px)`, transition: "none" }
    : {
        transform: isOpen ? "translateX(-30%)" : "translateX(0%)",
      };

  return (
    <div
      ref={wrapRef}
      className={`dt-hoso-swipe-wrap ${canDelete ? "can-swipe" : ""} ${isOpen ? "is-open" : ""}`}
    >
      {canDelete && (
        <button
          type="button"
          className="dt-hoso-swipe-delete"
          disabled={deleting}
          title="Xóa hồ sơ này"
          aria-label="Xóa hồ sơ"
          onClick={() => onDelete(hoSo)}
        >
          <Trash2 size={20} strokeWidth={2.2} />
          <span>{deleting ? "Đang xóa..." : "Xóa"}</span>
        </button>
      )}
      <div
        className={`dt-hoso-item ${dragging ? "is-dragging" : ""}`}
        style={cardStyle}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onClickCapture={handleCardClickCapture}
      >
        <div className="dt-hoso-info">
          <div className="dt-hoso-head">
            <strong>{LOAI_HO_SO_LABEL[hoSo.loai] || hoSo.loai}</strong>
            <span className="dt-hoso-ver">v{hoSo.phienBan}</span>
          </div>
          <button
            type="button"
            className="dt-hoso-link"
            title={hoSo.tenTep}
            onClick={() => onPreview(hoSo)}
          >
            {hoSo.tenTep}
          </button>
          <div className="dt-hoso-meta">
            {hoSo.nguoiNop} •{" "}
            {hoSo.ngayNop ? new Date(hoSo.ngayNop).toLocaleString("vi-VN") : ""}
          </div>
        </div>
        <button
          type="button"
          className="btn-secondary dt-hoso-preview-btn"
          onClick={() => onPreview(hoSo)}
        >
          <Eye size={15} />
          Xem
        </button>
      </div>
    </div>
  );
}

/**
 * Modal dùng chung để xem chi tiết đề tài, nộp/tải/xem trước và kéo xóa hồ sơ (70/30).
 */
export default function HoSoModal({ maDeTai, fallbackTopic, onClose }) {
  const toast = useToast();
  const user = auth.getUser() || {};
  const role = user.role || "SV";
  const isQTV = role === "QTV";
  const myMaDinhDanh = String(user.maDinhDanh || "").trim().toUpperCase();

  const [detail, setDetail] = useState(fallbackTopic || null);
  const [hoSoList, setHoSoList] = useState([]);
  const [nhomSV, setNhomSV] = useState([]);
  const [loading, setLoading] = useState(false);

  const [hoSoLoai, setHoSoLoai] = useState("THUYET_MINH");
  const [hoSoFile, setHoSoFile] = useState(null);
  const [hoSoInputKey, setHoSoInputKey] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [openSwipeId, setOpenSwipeId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const [previewTarget, setPreviewTarget] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [previewHtml, setPreviewHtml] = useState("");

  useEffect(() => {
    if (!maDeTai) {
      setDetail(null);
      setHoSoList([]);
      setNhomSV([]);
      return;
    }
    let cancelled = false;
    setDetail(fallbackTopic || { maDeTai });
    setHoSoList([]);
    setNhomSV([]);
    setHoSoFile(null);
    setHoSoInputKey((k) => k + 1);
    setOpenSwipeId(null);
    setLoading(true);

    Promise.all([
      api.get(`/de-tai/${maDeTai}`).catch(() => fallbackTopic || { maDeTai }),
      api.get(`/de-tai/${maDeTai}/ho-so`).catch(() => []),
      api
        .get(`/dang-ky/nhom-sinh-vien?maDeTai=${maDeTai}`)
        .catch(() => ({ byDeTai: {} })),
    ])
      .then(([dtRes, hsRes, groupRes]) => {
        if (cancelled) return;
        setDetail(dtRes || fallbackTopic || { maDeTai });
        setHoSoList(toList(hsRes));
        setNhomSV(groupRes?.byDeTai?.[String(maDeTai)] || []);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [maDeTai, fallbackTopic]);

  const closePreview = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewTarget(null);
    setPreviewLoading(false);
    setPreviewError("");
    setPreviewUrl("");
    setPreviewHtml("");
  };

  const handleUpload = async () => {
    if (!maDeTai || !hoSoFile) {
      toast.error("Vui lòng chọn tệp .pdf hoặc .docx");
      return;
    }
    try {
      setUploading(true);
      const fd = new FormData();
      fd.append("loai", hoSoLoai);
      fd.append("file", hoSoFile);

      const res = await fetch(`${API_BASE}/de-tai/${maDeTai}/ho-so`, {
        method: "POST",
        headers: { Authorization: `Bearer ${auth.getAccess()}` },
        body: fd,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = Array.isArray(data?.message)
          ? data.message.join(", ")
          : data?.message || `Lỗi ${res.status}`;
        throw new Error(msg);
      }
      toast.success(`Đã nộp phiên bản v${data.phienBan} thành công`);
      setHoSoFile(null);
      setHoSoInputKey((k) => k + 1);
      const updated = await api.get(`/de-tai/${maDeTai}/ho-so`).catch(() => []);
      setHoSoList(toList(updated));
    } catch (e) {
      toast.error(e.message);
    } finally {
      setUploading(false);
    }
  };

  const canDeleteItem = (hoSo) => {
    if (!detail || !hoSo) return false;
    if (isQTV) return true;
    const nguoiNop = String(hoSo.nguoiNop || "").trim().toUpperCase();
    const maGvDeTai = String(detail.maGV || "").trim().toUpperCase();
    if (role === "GV") {
      return Boolean(myMaDinhDanh) && (myMaDinhDanh === maGvDeTai || myMaDinhDanh === nguoiNop);
    }
    if (role === "SV") {
      return Boolean(myMaDinhDanh) && myMaDinhDanh === nguoiNop;
    }
    return false;
  };

  const handleDelete = async (hoSo) => {
    if (!maDeTai || !hoSo) return;
    try {
      setDeletingId(hoSo.maHoSo);
      await api.delete(`/de-tai/${maDeTai}/ho-so/${hoSo.maHoSo}`);
      toast.success("Đã xóa tệp hồ sơ thành công");
      setOpenSwipeId(null);
      setHoSoList((prev) => prev.filter((item) => item.maHoSo !== hoSo.maHoSo));
    } catch (e) {
      toast.error(e.message || "Không thể xóa hồ sơ");
    } finally {
      setDeletingId(null);
    }
  };

  const openPreview = async (hoSo) => {
    if (!maDeTai) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewTarget(hoSo);
    setPreviewLoading(true);
    setPreviewError("");
    setPreviewUrl("");
    setPreviewHtml("");
    try {
      const res = await fetch(
        `${API_BASE}/de-tai/${maDeTai}/ho-so/${hoSo.maHoSo}/tai`,
        { headers: { Authorization: `Bearer ${auth.getAccess()}` } },
      );
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.message || `Không thể tải tệp (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      setPreviewUrl(url);

      if ((hoSo.tenTep || "").toLowerCase().endsWith(".docx")) {
        const arrayBuffer = await blob.arrayBuffer();
        const result = await mammoth.convertToHtml({ arrayBuffer });
        setPreviewHtml(
          result.value || "<p>Tài liệu trống hoặc không có nội dung văn bản.</p>",
        );
      }
    } catch (e) {
      setPreviewError(e.message || "Không thể xem trước tài liệu");
    } finally {
      setPreviewLoading(false);
    }
  };

  const canUpload =
    Boolean(detail) &&
    (role === "SV" ||
      (role === "GV" &&
        myMaDinhDanh &&
        String(detail.maGV || "").trim().toUpperCase() === myMaDinhDanh));

  return (
    <>
      <Modal
        open={Boolean(maDeTai)}
        title={`Chi tiết & Hồ sơ đề tài #${maDeTai || ""}`}
        onClose={onClose}
      >
        {detail && (
          <>
            <div className="dt-detail-box">
              <div>
                <strong>Tên:</strong> {detail.tenDeTai || `Đề tài ${maDeTai}`}
              </div>
              {detail.giangVienHuongDan && (
                <div>
                  <strong>Giảng viên hướng dẫn:</strong> {detail.giangVienHuongDan}
                  {detail.maGV ? ` (${detail.maGV})` : ""}
                </div>
              )}
              {detail.trangThai && (
                <div>
                  <strong>Trạng thái đề tài:</strong>{" "}
                  {TRANG_THAI_DE_TAI_LABEL[detail.trangThai] || detail.trangThai}
                  {(() => {
                    const dl = getDeadlineBadge(detail);
                    return dl ? (
                      <span
                        className={`badge ${dl.cls}`}
                        style={{ marginLeft: 8 }}
                      >
                        {dl.label}
                      </span>
                    ) : null;
                  })()}
                </div>
              )}
              {(detail.ngayBatDauThucHien || detail.hanKetThuc) && (
                <div>
                  <strong>Lộ trình thực hiện:</strong>{" "}
                  Bắt đầu {fmtDate(detail.ngayBatDauThucHien)} → Tiến độ{" "}
                  {fmtDate(detail.hanBaoCaoTienDo)} → Hạn nghiệm thu{" "}
                  <strong>{fmtDate(detail.hanKetThuc)}</strong>
                  {detail.soThangThucHien ? ` (~${detail.soThangThucHien} tháng)` : ""}
                </div>
              )}
              <div>
                <strong>Mô tả:</strong> {detail.moTa || "—"}
              </div>
              <div>
                <strong>Từ khóa:</strong> {detail.tuKhoa || "—"}
              </div>
              <div>
                <strong>Nhóm sinh viên thực hiện ({nhomSV.length}):</strong>
                {nhomSV.length === 0 ? (
                  <span style={{ color: "#64748b", marginLeft: 6 }}>
                    Chưa có sinh viên được duyệt
                  </span>
                ) : (
                  <div className="dt-group-list">
                    {[...nhomSV]
                      .sort((a, b) =>
                        a.vaiTroNhom === "TRUONG_NHOM"
                          ? -1
                          : b.vaiTroNhom === "TRUONG_NHOM"
                            ? 1
                            : 0,
                      )
                      .map((sv, idx) => {
                        const isLeader = sv.vaiTroNhom === "TRUONG_NHOM";
                        return (
                          <div
                            key={sv.maSV || idx}
                            className={`dt-group-row ${isLeader ? "is-leader" : ""}`}
                          >
                            <div className="dt-group-main">
                              <span className="dt-group-index">{idx + 1}</span>
                              <span className="dt-group-name">
                                {sv.hoTen || sv.maSV}
                              </span>
                              <span className="dt-group-meta">
                                {sv.maSV}
                                {sv.lop ? ` • ${sv.lop}` : ""}
                              </span>
                            </div>
                            <span
                              className={`dt-group-role ${isLeader ? "leader" : "member"}`}
                            >
                              {isLeader ? "★ Trưởng nhóm" : "Thành viên"}
                            </span>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>
            </div>

            {canUpload && (
              <div>
                <div className="dt-grid-2">
                  <div className="form-group">
                    <label>Loại hồ sơ</label>
                    <select
                      value={hoSoLoai}
                      onChange={(e) => setHoSoLoai(e.target.value)}
                    >
                      <option value="THUYET_MINH">Thuyết minh</option>
                      <option value="BAO_CAO_TIEN_DO">Báo cáo tiến độ</option>
                      <option value="BAO_CAO_TONG_KET">Báo cáo tổng kết</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Chọn tệp (.pdf, .docx)</label>
                    <input
                      key={hoSoInputKey}
                      type="file"
                      accept=".pdf,.docx"
                      onChange={(e) => setHoSoFile(e.target.files?.[0] || null)}
                    />
                  </div>
                </div>
                <button onClick={handleUpload} disabled={uploading}>
                  {uploading ? "Đang tải lên..." : "Nộp hồ sơ"}
                </button>
              </div>
            )}

            <div className="dt-hoso-list">
              <div className="dt-hoso-list-head">
                <strong>Các phiên bản đã nộp</strong>
                {hoSoList.some((h) => canDeleteItem(h)) && (
                  <span className="dt-hoso-swipe-hint">
                    Giữ chuột kéo sang trái để xóa
                  </span>
                )}
              </div>
              {loading ? (
                <div className="loading-state">Đang tải hồ sơ...</div>
              ) : hoSoList.length === 0 ? (
                <div className="empty-state">Chưa có hồ sơ nào.</div>
              ) : (
                hoSoList.map((h) => (
                  <SwipeableHoSoItem
                    key={h.maHoSo}
                    hoSo={h}
                    canDelete={canDeleteItem(h)}
                    isOpen={openSwipeId === h.maHoSo}
                    deleting={deletingId === h.maHoSo}
                    onOpenChange={setOpenSwipeId}
                    onPreview={openPreview}
                    onDelete={handleDelete}
                  />
                ))
              )}
            </div>
          </>
        )}
      </Modal>

      <div className="dt-preview-modal-scope">
        <Modal
          open={Boolean(previewTarget)}
          title={
            previewTarget
              ? `Xem trước: ${previewTarget.tenTep} (v${previewTarget.phienBan})`
              : "Xem trước tài liệu"
          }
          onClose={closePreview}
          footer={
            <>
              <button className="btn-secondary" onClick={closePreview}>
                Đóng
              </button>
              {previewUrl && previewTarget && (
                <a
                  href={previewUrl}
                  download={previewTarget.tenTep || "ho-so"}
                  className="dt-download-btn"
                >
                  <Download size={15} />
                  Tải file về
                </a>
              )}
            </>
          }
        >
          {previewLoading ? (
            <div className="loading-state">Đang tải nội dung tài liệu...</div>
          ) : previewError ? (
            <div className="empty-state">{previewError}</div>
          ) : previewHtml ? (
            <div
              className="dt-preview-docx"
              dangerouslySetInnerHTML={{ __html: previewHtml }}
            />
          ) : previewUrl ? (
            <iframe
              className="dt-preview-frame"
              src={previewUrl}
              title={previewTarget?.tenTep || "Xem trước PDF"}
            />
          ) : null}
        </Modal>
      </div>
    </>
  );
}
