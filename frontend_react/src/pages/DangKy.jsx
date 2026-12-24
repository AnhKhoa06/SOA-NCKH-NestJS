import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Check, X, Trash2, FolderOpen, Award, Wallet, Crown } from "lucide-react";
import { api, auth } from "../api";
import { useToast } from "../components/Toast";
import Modal from "../components/Modal";
import ConfirmDialog from "../components/ConfirmDialog";
import HoSoModal from "../components/HoSoModal";
import KetQuaNghiemThuModal from "../components/KetQuaNghiemThuModal";
import KinhPhiModal from "../components/KinhPhiModal";
import { fmtDate, getDeadlineBadge } from "../utils/deadline";

const STATUS = {
  CHO_DUYET: { label: "Chờ duyệt", cls: "badge warning" },
  DA_DUYET: { label: "Đã duyệt", cls: "badge success" },
  BI_TU_CHOI: { label: "Từ chối", cls: "badge danger" },
  DA_HUY: { label: "Đã hủy", cls: "badge" },
  "Cho duyet": { label: "Chờ duyệt", cls: "badge warning" },
  "Da duyet": { label: "Đã duyệt", cls: "badge success" },
  "Tu choi": { label: "Từ chối", cls: "badge danger" },
};

const TOPIC_STATUS = {
  CHO_DUYET: { label: "Chờ duyệt", cls: "badge warning" },
  DANG_MO: { label: "Đang mở", cls: "badge success" },
  DA_DONG: { label: "Đã đóng", cls: "badge info" },
  DANG_THUC_HIEN: { label: "Đang thực hiện", cls: "badge info" },
  CHO_NGHIEM_THU: { label: "Chờ nghiệm thu", cls: "badge warning" },
  DA_NGHIEM_THU: { label: "Đã nghiệm thu", cls: "badge success" },
  DA_HUY: { label: "Đã hủy", cls: "badge danger" },
  BI_TU_CHOI: { label: "Bị từ chối", cls: "badge danger" },
};

const EMPTY_FORM = { maDeTai: "" };

const toList = (res) => (Array.isArray(res) ? res : res?.data || []);

function DangKy() {
  const toast = useToast();
  const user = auth.getUser() || {};
  const role = user.role || "SV";

  const [list, setList] = useState([]);
  const [sinhVien, setSinhVien] = useState([]);
  const [deTai, setDeTai] = useState([]);
  const [myMaSV, setMyMaSV] = useState(user.maDinhDanh || "");
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [deleting, setDeleting] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const [rejecting, setRejecting] = useState(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectLoading, setRejectLoading] = useState(false);

  const [hoSoTarget, setHoSoTarget] = useState(null);
  const [ketQuaTarget, setKetQuaTarget] = useState(null);
  const [kinhPhiTarget, setKinhPhiTarget] = useState(null);

  const load = useCallback(
    async (isCancelled = () => false) => {
      try {
        if (role === "SV") {
          let maSV = user.maDinhDanh;
          if (!maSV) {
            const me = await api.get("/tai-khoan/me").catch(() => null);
            maSV = me?.maDinhDanh || "";
          }
          if (!isCancelled()) setMyMaSV(maSV);

          const [dk, svProfile, dt] = await Promise.all([
            api.get("/dang-ky"),
            maSV
              ? api.get(`/sinh-vien/${encodeURIComponent(maSV)}`).catch(() => null)
              : Promise.resolve(null),
            api.get("/de-tai"),
          ]);
          if (isCancelled()) return;
          setList(toList(dk));
          setSinhVien(svProfile ? [svProfile] : []);
          setDeTai(toList(dt));
        } else {
          const [dk, sv, dt] = await Promise.all([
            api.get("/dang-ky"),
            api.get("/sinh-vien"),
            api.get("/de-tai"),
          ]);
          if (isCancelled()) return;
          setList(toList(dk));
          setSinhVien(toList(sv));
          setDeTai(toList(dt));
        }
      } catch (e) {
        if (!isCancelled()) toast.error(e.message);
      } finally {
        if (!isCancelled()) setLoading(false);
      }
    },
    [role, toast, user.maDinhDanh],
  );

  useEffect(() => {
    let cancelled = false;
    load(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [load]);

  const svMap = useMemo(
    () => Object.fromEntries(sinhVien.map((s) => [s.MaSV || s.maSV, s])),
    [sinhVien],
  );
  const dtMap = useMemo(
    () => Object.fromEntries(deTai.map((d) => [d.maDeTai, d])),
    [deTai],
  );

  const used = useMemo(() => {
    const m = {};
    list.forEach((d) => {
      if (d.trangThai !== "BI_TU_CHOI" && d.trangThai !== "DA_HUY" && d.trangThai !== "Tu choi") {
        m[d.maDeTai] = (m[d.maDeTai] || 0) + 1;
      }
    });
    return m;
  }, [list]);

  const openAdd = () => {
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!form.maDeTai) {
      toast.error("Vui lòng chọn đề tài");
      return;
    }
    setSaving(true);
    try {
      await api.post("/dang-ky", {
        maDeTai: Number(form.maDeTai),
      });
      toast.success("Đăng ký đề tài thành công");
      setModalOpen(false);
      await load();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async (item) => {
    try {
      await api.patch(`/dang-ky/${item.maDangKy}/duyet`);
      toast.success("Đã duyệt đăng ký");
      await load();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const handleSetLeader = async (item) => {
    try {
      await api.patch(`/dang-ky/${item.maDangKy}/truong-nhom`);
      toast.success(`Đã chỉ định ${item.maSV} làm Trưởng nhóm đại diện nhận kinh phí`);
      await load();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const handleReject = async () => {
    if (!rejectReason.trim()) {
      toast.error("Vui lòng nhập lý do từ chối");
      return;
    }
    setRejectLoading(true);
    try {
      await api.patch(`/dang-ky/${rejecting.maDangKy}/tu-choi`, {
        lyDo: rejectReason.trim(),
      });
      toast.success("Đã từ chối đăng ký");
      setRejecting(null);
      setRejectReason("");
      await load();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setRejectLoading(false);
    }
  };

  const handleDeleteOrCancel = async () => {
    setDeleteLoading(true);
    try {
      if (role === "SV") {
        await api.patch(`/dang-ky/${deleting.maDangKy}/huy`);
        toast.success("Đã hủy đăng ký");
      } else {
        await api.delete(`/dang-ky/${deleting.maDangKy}`);
        toast.success("Đã xóa đăng ký");
      }
      setDeleting(null);
      await load();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setDeleteLoading(false);
    }
  };

  const formatDateParts = (v) => {
    if (!v) return { date: "", time: "" };
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return { date: "", time: "" };
    return {
      date: d.toLocaleDateString("vi-VN"),
      time: d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }),
    };
  };
  const isPending = (st) => st === "CHO_DUYET" || st === "Cho duyet";
  const isApproved = (st) => st === "DA_DUYET" || st === "Da duyet";
  const hasActiveReg = useMemo(
    () => list.some((d) => isPending(d.trangThai) || isApproved(d.trangThai)),
    [list],
  );

  const pageTitle =
    role === "SV"
      ? "Đăng ký của tôi"
      : role === "GV"
        ? "Duyệt đăng ký"
        : "Quản lý đăng ký";

  return (
    <div>
      <div className="page-header">
        <h2>{pageTitle}</h2>
        {role === "SV" && !hasActiveReg && (
          <button onClick={openAdd}>
            <Plus size={18} />
            Đăng ký đề tài
          </button>
        )}
      </div>

      <div className="card">
        {loading ? (
          <div className="loading-state">Đang tải dữ liệu...</div>
        ) : list.length === 0 ? (
          <div className="empty-state">Chưa có đăng ký nào.</div>
        ) : (
          <div style={{ width: "100%", overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={{ whiteSpace: "nowrap", width: 58 }}>Mã ĐK</th>
                  <th style={{ whiteSpace: "nowrap", minWidth: 155 }}>Sinh viên</th>
                  <th style={{ minWidth: 230, maxWidth: 300 }}>Đề tài</th>
                  <th style={{ whiteSpace: "nowrap", minWidth: 125 }}>Giảng viên</th>
                  <th style={{ whiteSpace: "nowrap", width: 96 }}>Ngày ĐK</th>
                  <th style={{ whiteSpace: "nowrap", minWidth: 155 }}>Trạng thái</th>
                  <th style={{ whiteSpace: "nowrap", width: 128 }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {list.map((item) => {
                  const st = STATUS[item.trangThai] || {
                    label: item.trangThai,
                    cls: "badge",
                  };
                  const sv = svMap[item.maSV];
                  const dt = dtMap[item.maDeTai];
                  const svName =
                    sv?.hoTen || item.tenSV || (role === "SV" ? user.username : "(chưa có tên)");
                  const dtName = item.tenDeTai || dt?.tenDeTai || `Đề tài ${item.maDeTai}`;
                  const gvName = item.giangVienHuongDan || dt?.giangVienHuongDan || "";
                  const gvCode = item.maGV || dt?.maGV || "";
                  const dtStatusKey = item.trangThaiDeTai || dt?.trangThai || "";
                  const dtStatus = dtStatusKey ? TOPIC_STATUS[dtStatusKey] : null;
                  const deadlineBadge = isApproved(item.trangThai)
                    ? getDeadlineBadge({
                        tinhTrangHan: item.tinhTrangHan || dt?.tinhTrangHan,
                        soNgayConLai: item.soNgayConLai ?? dt?.soNgayConLai,
                        trangThai: dtStatusKey,
                      })
                    : null;
                  const hanKetThuc = item.hanKetThuc || dt?.hanKetThuc;
                  const dtParts = formatDateParts(item.ngayDangKy);

                  return (
                    <tr key={item.maDangKy}>
                      <td style={{ whiteSpace: "nowrap" }}>{item.maDangKy}</td>
                      <td>
                        <div style={{ fontWeight: 500, color: "#0f172a" }}>{svName}</div>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 2 }}>
                          <small>{item.maSV}</small>
                          {isApproved(item.trangThai) && item.vaiTroNhom === "TRUONG_NHOM" && (
                            <span
                              className="badge warning"
                              style={{ fontSize: 10.5, padding: "2px 7px", whiteSpace: "nowrap" }}
                              title="Trưởng nhóm đại diện nhận kinh phí đề tài"
                            >
                              ★ Trưởng nhóm
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={{ minWidth: 230, maxWidth: 300, whiteSpace: "normal", lineHeight: 1.45 }}>
                        {dtName}
                      </td>
                      <td>
                        <div>{gvName || "—"}</div>
                        {gvCode && <small>{gvCode}</small>}
                      </td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        <div>{dtParts.date}</div>
                        {dtParts.time && <small>{dtParts.time}</small>}
                      </td>
                      <td>
                        <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-start" }}>
                          <span className={st.cls} style={{ whiteSpace: "nowrap" }}>{st.label}</span>
                          {isApproved(item.trangThai) && dtStatus && (
                            <span className={dtStatus.cls} style={{ whiteSpace: "nowrap" }} title="Trạng thái hiện tại của đề tài">
                              {dtStatus.label}
                            </span>
                          )}
                          {deadlineBadge && (
                            <span
                              className={`badge ${deadlineBadge.cls}`}
                              style={{ whiteSpace: "nowrap", fontSize: 11 }}
                              title={hanKetThuc ? `Hạn nghiệm thu: ${fmtDate(hanKetThuc)}` : ""}
                            >
                              {deadlineBadge.label}
                            </span>
                          )}
                          {hanKetThuc && isApproved(item.trangThai) && (
                            <small style={{ color: "#64748b", fontSize: 11, whiteSpace: "nowrap" }}>
                              Hạn: {fmtDate(hanKetThuc)}
                            </small>
                          )}
                        </div>
                      </td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        <div className="table-actions" style={{ flexWrap: "wrap", gap: 6 }}>
                        {role === "GV" && isPending(item.trangThai) && (
                          <>
                            <button
                              className="btn-edit"
                              style={{ whiteSpace: "nowrap" }}
                              onClick={() => handleApprove(item)}
                            >
                              <Check size={16} />
                              Duyệt
                            </button>
                            <button
                              className="btn-secondary"
                              style={{ whiteSpace: "nowrap" }}
                              onClick={() => {
                                setRejecting(item);
                                setRejectReason("");
                              }}
                            >
                              <X size={16} />
                              Từ chối
                            </button>
                          </>
                        )}
                        {(role === "GV" || role === "QTV") &&
                          isApproved(item.trangThai) &&
                          item.vaiTroNhom !== "TRUONG_NHOM" && (
                            <button
                              className="btn-secondary"
                              style={{ whiteSpace: "nowrap" }}
                              title="Chỉ định làm Trưởng nhóm đại diện nhận kinh phí"
                              onClick={() => handleSetLeader(item)}
                            >
                              <Crown size={15} />
                              Trưởng nhóm
                            </button>
                          )}
                        {role === "SV" && isApproved(item.trangThai) && (
                          <>
                            <button
                              className="btn-secondary"
                              style={{ whiteSpace: "nowrap" }}
                              onClick={() =>
                                setHoSoTarget({
                                  maDeTai: item.maDeTai,
                                  tenDeTai: dtName,
                                  giangVienHuongDan: gvName,
                                  maGV: gvCode,
                                  trangThai: dtStatusKey,
                                })
                              }
                              title="Xem và nộp hồ sơ đề tài"
                            >
                              <FolderOpen size={15} />
                              Hồ sơ
                            </button>
                            <button
                              className="btn-secondary"
                              style={{ whiteSpace: "nowrap" }}
                              onClick={() =>
                                setKinhPhiTarget({
                                  maDeTai: item.maDeTai,
                                  tenDeTai: dtName,
                                })
                              }
                              title="Xem dự toán và trạng thái cấp kinh phí đề tài"
                            >
                              <Wallet size={15} />
                              Kinh phí
                            </button>
                            {["CHO_NGHIEM_THU", "DA_NGHIEM_THU"].includes(dtStatusKey) && (
                              <button
                                className="btn-edit"
                                style={{ whiteSpace: "nowrap" }}
                                onClick={() =>
                                  setKetQuaTarget({
                                    maDeTai: item.maDeTai,
                                    tenDeTai: dtName,
                                  })
                                }
                                title="Xem lịch hội đồng và kết quả chấm điểm nghiệm thu"
                              >
                                <Award size={15} />
                                Kết quả
                              </button>
                            )}
                          </>
                        )}
                        {role === "SV" && isPending(item.trangThai) && (
                          <button
                            className="btn-delete"
                            onClick={() => setDeleting(item)}
                          >
                            <Trash2 size={16} />
                            Hủy
                          </button>
                        )}
                        {role === "QTV" &&
                          !(
                            isApproved(item.trangThai) &&
                            ["DANG_THUC_HIEN", "CHO_NGHIEM_THU", "DA_NGHIEM_THU"].includes(
                              dtStatusKey,
                            )
                          ) && (
                            <button
                              className="btn-delete"
                              style={{ whiteSpace: "nowrap" }}
                              onClick={() => setDeleting(item)}
                            >
                              <Trash2 size={16} />
                              Xóa
                            </button>
                          )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        title="Đăng ký đề tài"
        onClose={() => setModalOpen(false)}
        footer={
          <>
            <button
              className="btn-secondary"
              onClick={() => setModalOpen(false)}
              disabled={saving}
            >
              Hủy
            </button>
            <button onClick={handleSave} disabled={saving}>
              {saving ? "Đang lưu..." : "Đăng ký"}
            </button>
          </>
        }
      >
        <div className="form-group">
          <label>Mã sinh viên</label>
          <input type="text" value={myMaSV || user.username || ""} disabled />
        </div>
        <div className="form-group">
          <label>Đề tài *</label>
          <select
            value={form.maDeTai}
            onChange={(e) => setForm({ ...form, maDeTai: e.target.value })}
          >
            <option value="">-- Chọn đề tài --</option>
            {deTai.map((d) => {
              const conLai = d.soLuongToiDa - (used[d.maDeTai] || 0);
              return (
                <option key={d.maDeTai} value={d.maDeTai}>
                  {d.tenDeTai} (còn {Math.max(conLai, 0)}/{d.soLuongToiDa} chỗ)
                </option>
              );
            })}
          </select>
        </div>
      </Modal>

      <Modal
        open={!!rejecting}
        title="Từ chối đăng ký"
        onClose={() => setRejecting(null)}
        footer={
          <>
            <button
              className="btn-secondary"
              onClick={() => setRejecting(null)}
              disabled={rejectLoading}
            >
              Hủy
            </button>
            <button
              className="btn-delete-solid"
              onClick={handleReject}
              disabled={rejectLoading}
            >
              {rejectLoading ? "Đang xử lý..." : "Xác nhận từ chối"}
            </button>
          </>
        }
      >
        <div className="form-group">
          <label>Lý do từ chối *</label>
          <textarea
            rows={3}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Nhập lý do từ chối đăng ký"
          />
        </div>
      </Modal>

      <HoSoModal
        maDeTai={hoSoTarget?.maDeTai}
        fallbackTopic={hoSoTarget}
        onClose={() => setHoSoTarget(null)}
      />

      <KetQuaNghiemThuModal
        maDeTai={ketQuaTarget?.maDeTai}
        fallbackTenDeTai={ketQuaTarget?.tenDeTai}
        onClose={() => setKetQuaTarget(null)}
      />

      <KinhPhiModal
        maDeTai={kinhPhiTarget?.maDeTai}
        fallbackTenDeTai={kinhPhiTarget?.tenDeTai}
        onClose={() => setKinhPhiTarget(null)}
      />

      <ConfirmDialog
        open={!!deleting}
        title={role === "SV" ? "Xác nhận hủy đăng ký" : "Xác nhận xóa"}
        message={
          deleting
            ? `Hủy đăng ký #${deleting.maDangKy} của sinh viên ${deleting.maSV}?`
            : ""
        }
        confirmText={role === "SV" ? "Hủy đăng ký" : "Xóa"}
        loading={deleteLoading}
        onConfirm={handleDeleteOrCancel}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}

export default DangKy;
