import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Coins,
  Plus,
  Sparkles,
  Trash2,
  UserCheck,
  Wallet,
} from "lucide-react";
import { api, auth } from "../api";
import { useToast } from "./Toast";
import Modal from "./Modal";
import "./KinhPhiModal.css";

export const TRANG_THAI_KINH_PHI_MAP = {
  CHUA_DUYET: { label: "Chưa duyệt dự toán", cls: "warning", color: "#d97706", bg: "#fef3c7" },
  DA_DUYET_DU_TOAN: { label: "Đã duyệt dự toán", cls: "info", color: "#2563eb", bg: "#dbeafe" },
  DA_TAM_UNG: { label: "Đã tạm ứng", cls: "info", color: "#7c3aed", bg: "#ede9fe" },
  DA_QUYET_TOAN: { label: "Đã quyết toán", cls: "success", color: "#059669", bg: "#ecfdf5" },
};

const NHOM_CHI_LABEL = {
  NGAY_CONG: "Ngày công",
  VAT_TU: "Vật tư / Thiết bị",
  IN_AN: "In ấn / Tài liệu",
  KHAC: "Chi phí khác",
};

export function fmtVnd(amount) {
  const n = Number(amount || 0);
  return `${n.toLocaleString("vi-VN")} đ`;
}

const createEmptyRow = (nhomChi = "NGAY_CONG") => ({
  nhomChi,
  noiDung: "",
  nguoiThucHien: "",
  soLuong: nhomChi === "NGAY_CONG" ? 5 : 1,
  donViTinh: nhomChi === "NGAY_CONG" ? "Ngày công" : "Gói",
  donGia: nhomChi === "NGAY_CONG" ? 150000 : 200000,
  ghiChu: "",
});

const buildSampleRows = (nhomSV = []) => {
  const lead = nhomSV.find((s) => s.vaiTroNhom === "TRUONG_NHOM") || nhomSV[0];
  const m2 = nhomSV[1] || lead;
  const m3 = nhomSV[2] || lead;
  const fmtSv = (s) => (s ? `${s.hoTen || s.maSV} (${s.maSV})` : "Nhóm thực hiện");
  return [
    {
      nhomChi: "NGAY_CONG",
      noiDung: "Khảo sát thực tế, thu thập dữ liệu & phân tích yêu cầu",
      nguoiThucHien: fmtSv(lead),
      soLuong: 5,
      donViTinh: "Ngày công",
      donGia: 150000,
      ghiChu: "Tháng 1",
    },
    {
      nhomChi: "NGAY_CONG",
      noiDung: "Thiết kế kiến trúc, cài đặt & lập trình hệ thống",
      nguoiThucHien: fmtSv(m2),
      soLuong: 10,
      donViTinh: "Ngày công",
      donGia: 150000,
      ghiChu: "Tháng 2–3",
    },
    {
      nhomChi: "NGAY_CONG",
      noiDung: "Kiểm thử, đánh giá kết quả & hoàn thiện báo cáo tổng kết",
      nguoiThucHien: fmtSv(m3),
      soLuong: 6,
      donViTinh: "Ngày công",
      donGia: 150000,
      ghiChu: "Tháng 3–4",
    },
    {
      nhomChi: "IN_AN",
      noiDung: "In ấn thuyết minh, báo cáo tiến độ & đóng quyển nghiệm thu",
      nguoiThucHien: fmtSv(lead),
      soLuong: 1,
      donViTinh: "Bộ",
      donGia: 250000,
      ghiChu: "3 bộ cho hội đồng",
    },
    {
      nhomChi: "VAT_TU",
      noiDung: "Thuê hạ tầng máy chủ / tên miền / vật tư thử nghiệm",
      nguoiThucHien: fmtSv(lead),
      soLuong: 1,
      donViTinh: "Gói",
      donGia: 200000,
      ghiChu: "Phục vụ demo & nghiệm thu",
    },
  ];
};

export default function KinhPhiModal({ maDeTai, fallbackTenDeTai, onClose, onSaved }) {
  const toast = useToast();
  const user = auth.getUser() || {};
  const role = user.role || "SV";
  const isQTV = role === "QTV";
  const myMaGV = String(user.maDinhDanh || "").trim().toUpperCase();

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [data, setData] = useState(null);

  const [dinhMucToiDa, setDinhMucToiDa] = useState(4000000);
  const [maSVDaiDien, setMaSVDaiDien] = useState("");
  const [ghiChu, setGhiChu] = useState("");
  const [rows, setRows] = useState([]);
  const [soTienCapInput, setSoTienCapInput] = useState("");

  useEffect(() => {
    if (!maDeTai) {
      setData(null);
      setRows([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    api
      .get(`/de-tai/${maDeTai}/kinh-phi`)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setDinhMucToiDa(Number(res.dinhMucToiDa || 4000000));
        setMaSVDaiDien(res.maSVDaiDien || "");
        setGhiChu(res.ghiChu || "");
        const existingRows = (res.mucChis || []).map((m) => ({
          nhomChi: m.nhomChi || "NGAY_CONG",
          noiDung: m.noiDung || "",
          nguoiThucHien: m.nguoiThucHien || "",
          soLuong: Number(m.soLuong ?? 1),
          donViTinh: m.donViTinh || "Ngày công",
          donGia: Number(m.donGia ?? 150000),
          ghiChu: m.ghiChu || "",
        }));
        setRows(existingRows);
        setSoTienCapInput(
          res.soTienDaCap ? String(res.soTienDaCap) : String(Math.round((res.tongDuToan || 0) * 0.5)),
        );
      })
      .catch((e) => {
        if (!cancelled) toast.error(e.message || "Không thể tải thông tin kinh phí");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [maDeTai, toast]);

  const canEdit = useMemo(() => {
    if (!data) return false;
    if (isQTV) return true;
    if (role === "GV") {
      const isOwner =
        Boolean(myMaGV) && String(data.maGV || "").trim().toUpperCase() === myMaGV;
      return isOwner && data.trangThai !== "DA_QUYET_TOAN";
    }
    return false;
  }, [data, isQTV, role, myMaGV]);

  const tongDuToan = useMemo(
    () =>
      rows.reduce(
        (sum, r) => sum + Math.round(Number(r.soLuong || 0) * Number(r.donGia || 0)),
        0,
      ),
    [rows],
  );

  const tongNgayCong = useMemo(
    () =>
      rows
        .filter((r) => r.nhomChi === "NGAY_CONG")
        .reduce((sum, r) => sum + Number(r.soLuong || 0), 0),
    [rows],
  );

  const vuotDinhMuc = tongDuToan > Number(dinhMucToiDa || 0);
  const nhomSV = data?.nhomSinhVien || [];
  const statusInfo = TRANG_THAI_KINH_PHI_MAP[data?.trangThai] || {
    label: data?.trangThai || "Chưa lập",
    cls: "warning",
  };

  const updateRow = (idx, patch) => {
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== idx) return r;
        const next = { ...r, ...patch };
        if (patch.nhomChi && patch.nhomChi !== r.nhomChi) {
          if (patch.nhomChi === "NGAY_CONG") {
            next.donViTinh = "Ngày công";
            if (!next.donGia || next.donGia < 100000 || next.donGia > 200000) {
              next.donGia = 150000;
            }
          } else if (patch.nhomChi === "IN_AN") {
            next.donViTinh = "Bộ";
          } else {
            next.donViTinh = "Gói";
          }
        }
        return next;
      }),
    );
  };

  const handleSave = async () => {
    if (!maDeTai) return;
    if (rows.length === 0) {
      toast.error("Cần có ít nhất 1 mục chi kinh phí");
      return;
    }
    for (let i = 0; i < rows.length; i++) {
      if (!rows[i].noiDung.trim()) {
        toast.error(`Mục chi #${i + 1}: vui lòng nhập nội dung`);
        return;
      }
      if (Number(rows[i].soLuong) <= 0 || Number(rows[i].donGia) < 1000) {
        toast.error(`Mục chi #${i + 1}: số lượng hoặc đơn giá chưa hợp lệ`);
        return;
      }
    }
    if (vuotDinhMuc) {
      toast.error(`Tổng dự toán đang vượt định mức tối đa (${fmtVnd(dinhMucToiDa)})`);
      return;
    }

    const selectedSv = nhomSV.find((s) => s.maSV === maSVDaiDien);
    try {
      setSaving(true);
      const res = await api.put(`/de-tai/${maDeTai}/kinh-phi`, {
        ...(isQTV ? { dinhMucToiDa: Number(dinhMucToiDa) } : {}),
        maSVDaiDien: maSVDaiDien || undefined,
        tenSVDaiDien: selectedSv?.hoTen || undefined,
        ghiChu: ghiChu || undefined,
        mucChis: rows.map((r) => ({
          nhomChi: r.nhomChi,
          noiDung: r.noiDung.trim(),
          nguoiThucHien: r.nguoiThucHien?.trim() || undefined,
          soLuong: Number(r.soLuong),
          donViTinh: r.donViTinh?.trim() || "Ngày công",
          donGia: Math.round(Number(r.donGia)),
          ghiChu: r.ghiChu?.trim() || undefined,
        })),
      });
      setData(res);
      setSoTienCapInput(
        res.soTienDaCap ? String(res.soTienDaCap) : String(Math.round((res.tongDuToan || 0) * 0.5)),
      );
      toast.success("Đã lưu dự toán kinh phí đề tài");
      onSaved?.(res);
    } catch (e) {
      toast.error(e.message || "Lưu kinh phí thất bại");
    } finally {
      setSaving(false);
    }
  };

  const handleChangeStatus = async (trangThaiMoi, customAmount) => {
    if (!maDeTai) return;
    try {
      setStatusBusy(true);
      const res = await api.patch(`/de-tai/${maDeTai}/kinh-phi/trang-thai`, {
        trangThai: trangThaiMoi,
        ...(customAmount !== undefined ? { soTienDaCap: Number(customAmount) } : {}),
      });
      setData(res);
      setSoTienCapInput(String(res.soTienDaCap || 0));
      toast.success(
        `Đã cập nhật trạng thái: ${TRANG_THAI_KINH_PHI_MAP[trangThaiMoi]?.label || trangThaiMoi}`,
      );
      onSaved?.(res);
    } catch (e) {
      toast.error(e.message || "Không thể cập nhật trạng thái kinh phí");
    } finally {
      setStatusBusy(false);
    }
  };

  return (
    <div className="kp-modal-scope">
      <Modal
        open={Boolean(maDeTai)}
        title={`Kinh phí đề tài #${maDeTai || ""}`}
        onClose={onClose}
        footer={
          <>
            <button className="btn-secondary" onClick={onClose}>
              Đóng
            </button>
            {canEdit && (
              <button onClick={handleSave} disabled={saving || vuotDinhMuc}>
                <Wallet size={15} />
                {saving ? "Đang lưu..." : "Lưu dự toán kinh phí"}
              </button>
            )}
          </>
        }
      >
        {loading ? (
          <div className="loading-state">Đang tải thông tin kinh phí...</div>
        ) : data ? (
          <>
            <div style={{ marginBottom: 12, fontSize: 14 }}>
              <strong>Đề tài:</strong> {data.tenDeTai || fallbackTenDeTai}
              {data.giangVienHuongDan && (
                <span style={{ color: "#64748b", marginLeft: 8 }}>
                  (GVHD: {data.giangVienHuongDan})
                </span>
              )}
            </div>

            <div className="kp-summary-grid">
              <div className="kp-summary-card">
                <div className="kp-summary-label">Định mức tối đa</div>
                {isQTV ? (
                  <input
                    type="number"
                    step="100000"
                    min="500000"
                    value={dinhMucToiDa}
                    onChange={(e) => setDinhMucToiDa(Number(e.target.value || 0))}
                    style={{
                      marginTop: 4,
                      width: "100%",
                      padding: "4px 8px",
                      fontSize: 15,
                      fontWeight: 700,
                      borderRadius: 6,
                      border: "1px solid #cbd5e1",
                    }}
                  />
                ) : (
                  <div className="kp-summary-value">{fmtVnd(dinhMucToiDa)}</div>
                )}
                <div className="kp-summary-sub">Mức chuẩn NCKH SV: 3–4 triệu / 3–4 tháng</div>
              </div>

              <div className={`kp-summary-card ${vuotDinhMuc ? "over" : ""}`}>
                <div className="kp-summary-label">Tổng dự toán chi tiết</div>
                <div
                  className="kp-summary-value"
                  style={{ color: vuotDinhMuc ? "#dc2626" : "#2563eb" }}
                >
                  {fmtVnd(tongDuToan)}
                </div>
                <div className="kp-summary-sub">
                  {dinhMucToiDa > 0
                    ? `${Math.round((tongDuToan / dinhMucToiDa) * 100)}% định mức`
                    : "—"}{" "}
                  • {tongNgayCong} ngày công
                </div>
              </div>

              <div className="kp-summary-card">
                <div className="kp-summary-label">Đã tạm ứng / giải ngân</div>
                <div className="kp-summary-value" style={{ color: "#059669" }}>
                  {fmtVnd(data.soTienDaCap)}
                </div>
                <div className="kp-summary-sub">
                  Còn lại: {fmtVnd(Math.max(0, tongDuToan - Number(data.soTienDaCap || 0)))}
                </div>
              </div>

              <div className="kp-summary-card">
                <div className="kp-summary-label">Trạng thái kinh phí</div>
                <div style={{ marginTop: 6 }}>
                  <span className={`badge ${statusInfo.cls}`}>{statusInfo.label}</span>
                </div>
                {data.nguoiDuyet && (
                  <div className="kp-summary-sub">Duyệt bởi: {data.nguoiDuyet}</div>
                )}
              </div>
            </div>

            <div className="kp-rep-box">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <UserCheck size={17} color="#2563eb" />
                <div>
                  <strong>Đại diện nhận kinh phí (Trưởng nhóm):</strong>{" "}
                  {!canEdit ? (
                    <span>
                      {data.tenSVDaiDien
                        ? `${data.tenSVDaiDien} (${data.maSVDaiDien})`
                        : data.maSVDaiDien || "Chưa chỉ định"}
                    </span>
                  ) : null}
                </div>
              </div>
              {canEdit && (
                <div className="kp-rep-select">
                  {nhomSV.length > 0 ? (
                    <select
                      value={maSVDaiDien}
                      onChange={(e) => setMaSVDaiDien(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "6px 10px",
                        borderRadius: 8,
                        border: "1px solid #93c5fd",
                        background: "white",
                        fontSize: 13,
                      }}
                    >
                      <option value="">-- Chọn SV đại diện nhận kinh phí --</option>
                      {nhomSV.map((sv) => (
                        <option key={sv.maSV} value={sv.maSV}>
                          {sv.hoTen ? `${sv.hoTen} (${sv.maSV})` : sv.maSV}
                          {sv.vaiTroNhom === "TRUONG_NHOM" ? " ★ Trưởng nhóm" : ""}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span style={{ color: "#64748b", fontSize: 12.5 }}>
                      Chưa có sinh viên được duyệt vào đề tài
                    </span>
                  )}
                </div>
              )}
              <div style={{ width: "100%", fontSize: 12, color: "#1e40af", marginTop: 2 }}>
                Lưu ý: Kinh phí tạm ứng / quyết toán được Phòng KH-TC giải ngân qua tài khoản thẻ sinh viên liên kết ngân hàng BIDV gắn với MSSV trưởng nhóm; hệ thống tự động gửi thông báo khi QTV duyệt.
              </div>
            </div>

            <div className="kp-toolbar">
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <strong style={{ fontSize: 14 }}>Bảng chi tiết các mục kinh phí</strong>
                <span className="kp-note-pill">
                  Đơn giá ngày công tham khảo: 100.000 – 200.000 đ/ngày
                </span>
              </div>
              {canEdit && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: "6px 10px", fontSize: 12.5 }}
                    onClick={() => setRows(buildSampleRows(nhomSV))}
                  >
                    <Sparkles size={14} />
                    Nạp mẫu 3,6 triệu (ngày công)
                  </button>
                  <button
                    type="button"
                    className="btn-edit"
                    style={{ padding: "6px 10px", fontSize: 12.5 }}
                    onClick={() => setRows((prev) => [...prev, createEmptyRow("NGAY_CONG")])}
                  >
                    <Plus size={14} />
                    Thêm mục chi
                  </button>
                </div>
              )}
            </div>

            <div className="kp-table-wrap">
              <table className="kp-table">
                <thead>
                  <tr>
                    <th style={{ width: 160 }}>Nhóm chi</th>
                    <th style={{ minWidth: 210 }}>Nội dung mục chi</th>
                    <th style={{ width: 165 }}>Thành viên thực hiện</th>
                    <th style={{ width: 90 }}>Số lượng</th>
                    <th style={{ width: 120 }}>Đơn giá (VNĐ)</th>
                    <th style={{ width: 120, textAlign: "right" }}>Thành tiền</th>
                    {canEdit && <th style={{ width: 46 }} />}
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={canEdit ? 7 : 6} style={{ textAlign: "center", color: "#64748b", padding: 24 }}>
                        Chưa lập dự toán kinh phí.
                        {canEdit && " Nhấn 'Nạp mẫu 3,6 triệu (ngày công)' hoặc 'Thêm mục chi' để bắt đầu."}
                      </td>
                    </tr>
                  ) : (
                    rows.map((r, idx) => {
                      const thanhTien = Math.round(Number(r.soLuong || 0) * Number(r.donGia || 0));
                      return (
                        <tr key={idx}>
                          <td>
                            {canEdit ? (
                              <select
                                value={r.nhomChi}
                                onChange={(e) => updateRow(idx, { nhomChi: e.target.value })}
                              >
                                {Object.entries(NHOM_CHI_LABEL).map(([k, lbl]) => (
                                  <option key={k} value={k}>
                                    {lbl}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="badge info">
                                {NHOM_CHI_LABEL[r.nhomChi] || r.nhomChi}
                              </span>
                            )}
                          </td>
                          <td>
                            {canEdit ? (
                              <input
                                type="text"
                                value={r.noiDung}
                                placeholder="Mô tả công việc / khoản chi..."
                                onChange={(e) => updateRow(idx, { noiDung: e.target.value })}
                              />
                            ) : (
                              <div>
                                <div style={{ fontWeight: 500 }}>{r.noiDung}</div>
                                {r.ghiChu && (
                                  <small style={{ color: "#64748b" }}>{r.ghiChu}</small>
                                )}
                              </div>
                            )}
                          </td>
                          <td>
                            {canEdit ? (
                              <input
                                type="text"
                                list={`kp-sv-list-${maDeTai}`}
                                value={r.nguoiThucHien}
                                placeholder="SV thực hiện / Cả nhóm"
                                onChange={(e) => updateRow(idx, { nguoiThucHien: e.target.value })}
                              />
                            ) : (
                              <span>{r.nguoiThucHien || "Nhóm thực hiện"}</span>
                            )}
                          </td>
                          <td>
                            {canEdit ? (
                              <input
                                type="number"
                                step="0.5"
                                min="0.5"
                                value={r.soLuong}
                                onChange={(e) => updateRow(idx, { soLuong: e.target.value })}
                              />
                            ) : (
                              <span>
                                {r.soLuong} {r.donViTinh}
                              </span>
                            )}
                          </td>
                          <td>
                            {canEdit ? (
                              <input
                                type="number"
                                step="10000"
                                min="1000"
                                value={r.donGia}
                                onChange={(e) => updateRow(idx, { donGia: e.target.value })}
                              />
                            ) : (
                              <span>{fmtVnd(r.donGia)}</span>
                            )}
                          </td>
                          <td style={{ textAlign: "right", fontWeight: 700, whiteSpace: "nowrap" }}>
                            {fmtVnd(thanhTien)}
                          </td>
                          {canEdit && (
                            <td style={{ textAlign: "center" }}>
                              <button
                                type="button"
                                className="btn-delete dt-icon-btn"
                                title="Xóa mục chi"
                                onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                              >
                                <Trash2 size={14} />
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
              <datalist id={`kp-sv-list-${maDeTai}`}>
                {nhomSV.map((s) => (
                  <option
                    key={s.maSV}
                    value={s.hoTen ? `${s.hoTen} (${s.maSV})` : s.maSV}
                  />
                ))}
                <option value="Cả nhóm thực hiện" />
              </datalist>
            </div>

            {canEdit && (
              <div className="form-group" style={{ marginBottom: 8 }}>
                <label>Ghi chú dự toán / giải ngân</label>
                <input
                  type="text"
                  value={ghiChu}
                  onChange={(e) => setGhiChu(e.target.value)}
                  placeholder="Ví dụ: Tạm ứng 50% sau khi duyệt thuyết minh, quyết toán 50% sau nghiệm thu..."
                />
              </div>
            )}

            {isQTV && !data.chuaLap && (
              <div className="kp-qtv-bar">
                <div style={{ fontSize: 13 }}>
                  <strong>Phê duyệt &amp; cấp phát kinh phí (QTV):</strong>
                  <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                    Nhập số tiền tạm ứng (mặc định 50% dự toán) hoặc quyết toán đủ 100%.
                  </div>
                </div>
                <div className="kp-qtv-actions">
                  <input
                    type="number"
                    step="100000"
                    min="0"
                    value={soTienCapInput}
                    onChange={(e) => setSoTienCapInput(e.target.value)}
                    placeholder="Số tiền cấp (VNĐ)"
                    style={{
                      width: 150,
                      padding: "6px 10px",
                      borderRadius: 8,
                      border: "1px solid #cbd5e1",
                      fontSize: 13,
                    }}
                  />
                  {data.trangThai === "CHUA_DUYET" && (
                    <button
                      type="button"
                      className="btn-edit"
                      disabled={statusBusy}
                      onClick={() => handleChangeStatus("DA_DUYET_DU_TOAN")}
                    >
                      <CheckCircle2 size={15} />
                      Duyệt dự toán
                    </button>
                  )}
                  {["CHUA_DUYET", "DA_DUYET_DU_TOAN"].includes(data.trangThai) && (
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={statusBusy}
                      onClick={() =>
                        handleChangeStatus(
                          "DA_TAM_UNG",
                          Number(soTienCapInput || Math.round((data.tongDuToan || 0) * 0.5)),
                        )
                      }
                    >
                      <Coins size={15} />
                      Tạm ứng
                    </button>
                  )}
                  {data.trangThai !== "DA_QUYET_TOAN" && (
                    <button
                      type="button"
                      disabled={statusBusy}
                      onClick={() =>
                        handleChangeStatus("DA_QUYET_TOAN", Number(data.tongDuToan || 0))
                      }
                    >
                      <CheckCircle2 size={15} />
                      Quyết toán đủ
                    </button>
                  )}
                </div>
              </div>
            )}
          </>
        ) : null}
      </Modal>
    </div>
  );
}
