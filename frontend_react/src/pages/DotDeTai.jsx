import { useCallback, useEffect, useState } from "react";
import { Plus, Pencil, Trash2, Lock } from "lucide-react";
import { api, auth } from "../api";
import { useToast } from "../components/Toast";
import Modal from "../components/Modal";
import ConfirmDialog from "../components/ConfirmDialog";
import "./DeTai.css";

const TRANG_THAI_DOT = {
  SAP_MO: { label: "Sắp mở", cls: "info" },
  DANG_MO: { label: "Đang mở", cls: "success" },
  DA_DONG: { label: "Đã đóng", cls: "danger" },
};

const EMPTY_FORM = {
  tenDot: "",
  namHoc: "2026-2027",
  ngayMoDangKy: "",
  ngayDongDangKy: "",
  hanTienDo: "",
  hanTongKet: "",
  ngayNghiemThu: "",
};

function toLocalInput(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fmtDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function DotDeTai() {
  const role = auth.getUser()?.role || "SV";
  const isQTV = role === "QTV";
  const toast = useToast();

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [q, setQ] = useState("");
  const [trangThai, setTrangThai] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [closeTarget, setCloseTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), size: "10" });
      if (q.trim()) params.set("q", q.trim());
      if (trangThai) params.set("trangThai", trangThai);
      const res = await api.get(`/dot-de-tai?${params}`);
      setRows(Array.isArray(res) ? res : res?.data || []);
      setTotalPages(res?.totalPages || 1);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, [page, q, trangThai, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (item) => {
    setEditing(item);
    setForm({
      tenDot: item.tenDot || "",
      namHoc: item.namHoc || "",
      ngayMoDangKy: toLocalInput(item.ngayMoDangKy),
      ngayDongDangKy: toLocalInput(item.ngayDongDangKy),
      hanTienDo: toLocalInput(item.hanTienDo),
      hanTongKet: toLocalInput(item.hanTongKet),
      ngayNghiemThu: toLocalInput(item.ngayNghiemThu),
    });
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!form.tenDot.trim() || !form.namHoc.trim()) {
      toast.error("Vui lòng nhập tên đợt và năm học");
      return;
    }
    const keys = [
      "ngayMoDangKy",
      "ngayDongDangKy",
      "hanTienDo",
      "hanTongKet",
      "ngayNghiemThu",
    ];
    if (keys.some((k) => !form[k])) {
      toast.error("Vui lòng chọn đầy đủ 5 mốc thời gian");
      return;
    }
    const times = keys.map((k) => new Date(form[k]).getTime());
    for (let i = 0; i < times.length - 1; i++) {
      if (times[i] >= times[i + 1]) {
        toast.error(
          "Các mốc phải theo thứ tự: mở ĐK < đóng ĐK < hạn tiến độ < hạn tổng kết < nghiệm thu",
        );
        return;
      }
    }

    try {
      setSaving(true);
      const isClosedEdit = editing?.trangThai === "DA_DONG";
      const payload = isClosedEdit
        ? { tenDot: form.tenDot.trim(), namHoc: form.namHoc.trim() }
        : {
            tenDot: form.tenDot.trim(),
            namHoc: form.namHoc.trim(),
            ngayMoDangKy: new Date(form.ngayMoDangKy).toISOString(),
            ngayDongDangKy: new Date(form.ngayDongDangKy).toISOString(),
            hanTienDo: new Date(form.hanTienDo).toISOString(),
            hanTongKet: new Date(form.hanTongKet).toISOString(),
            ngayNghiemThu: new Date(form.ngayNghiemThu).toISOString(),
          };

      if (editing) {
        await api.patch(`/dot-de-tai/${editing.maDot}`, payload);
        toast.success("Cập nhật đợt đề tài thành công");
      } else {
        await api.post("/dot-de-tai", payload);
        toast.success("Tạo đợt đề tài thành công");
      }
      setModalOpen(false);
      load();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleCloseEarly = async () => {
    if (!closeTarget) return;
    try {
      setBusy(true);
      await api.patch(`/dot-de-tai/${closeTarget.maDot}/dong`);
      toast.success("Đã đóng đợt đề tài");
      setCloseTarget(null);
      load();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      setBusy(true);
      await api.delete(`/dot-de-tai/${deleteTarget.maDot}`);
      toast.success("Đã xóa đợt đề tài");
      setDeleteTarget(null);
      load();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const isClosedEditing = editing?.trangThai === "DA_DONG";

  return (
    <div>
      <div className="page-header">
        <h2>Đợt đề tài</h2>
        {isQTV && (
          <button onClick={openCreate}>
            <Plus size={18} />
            Thêm đợt
          </button>
        )}
      </div>

      <div className="dt-filters">
        <input
          type="text"
          placeholder="Tìm theo tên đợt..."
          value={q}
          onChange={(e) => {
            setPage(1);
            setQ(e.target.value);
          }}
        />
        <select
          value={trangThai}
          onChange={(e) => {
            setPage(1);
            setTrangThai(e.target.value);
          }}
        >
          <option value="">Tất cả trạng thái</option>
          <option value="SAP_MO">Sắp mở</option>
          <option value="DANG_MO">Đang mở</option>
          <option value="DA_DONG">Đã đóng</option>
        </select>
      </div>

      <div className="card">
        {loading ? (
          <div className="loading-state">Đang tải danh sách đợt...</div>
        ) : rows.length === 0 ? (
          <div className="empty-state">Chưa có đợt đề tài nào.</div>
        ) : (
          <div className="table-responsive">
            <table>
              <thead>
                <tr>
                  <th>Mã</th>
                  <th>Tên đợt</th>
                  <th>Năm học</th>
                  <th>Mở ĐK</th>
                  <th>Đóng ĐK</th>
                  <th>Hạn tiến độ</th>
                  <th>Hạn tổng kết</th>
                  <th>Nghiệm thu</th>
                  <th>Trạng thái</th>
                  {isQTV && <th>Thao tác</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((item) => {
                  const tt = TRANG_THAI_DOT[item.trangThai] || {
                    label: item.trangThai,
                    cls: "info",
                  };
                  return (
                    <tr key={item.maDot}>
                      <td>{item.maDot}</td>
                      <td>{item.tenDot}</td>
                      <td style={{ whiteSpace: "nowrap" }}>{item.namHoc}</td>
                      <td>{fmtDateTime(item.ngayMoDangKy)}</td>
                      <td>{fmtDateTime(item.ngayDongDangKy)}</td>
                      <td>{fmtDateTime(item.hanTienDo)}</td>
                      <td>{fmtDateTime(item.hanTongKet)}</td>
                      <td>{fmtDateTime(item.ngayNghiemThu)}</td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        <span className={`badge ${tt.cls}`}>{tt.label}</span>
                      </td>
                      {isQTV && (
                        <td style={{ whiteSpace: "nowrap" }}>
                          <div className="table-actions">
                            <button
                              className="btn-edit dt-icon-btn"
                              title="Sửa đợt"
                              aria-label="Sửa đợt"
                              onClick={() => openEdit(item)}
                            >
                              <Pencil size={15} />
                            </button>
                            {item.trangThai !== "DA_DONG" && (
                              <button
                                className="btn-secondary dt-icon-btn"
                                title="Đóng đợt"
                                aria-label="Đóng đợt"
                                onClick={() => setCloseTarget(item)}
                              >
                                <Lock size={15} />
                              </button>
                            )}
                            <button
                              className="btn-delete dt-icon-btn"
                              title="Xóa đợt"
                              aria-label="Xóa đợt"
                              onClick={() => setDeleteTarget(item)}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="dt-pagination">
            <button
              className="btn-secondary"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              Trước
            </button>
            <span>
              Trang {page} / {totalPages}
            </span>
            <button
              className="btn-secondary"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Sau
            </button>
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        title={editing ? "Cập nhật đợt đề tài" : "Thêm đợt đề tài"}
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
              {saving ? "Đang lưu..." : "Lưu"}
            </button>
          </>
        }
      >
        <div className="form-group">
          <label>Tên đợt *</label>
          <input
            type="text"
            value={form.tenDot}
            onChange={(e) => setForm({ ...form, tenDot: e.target.value })}
            placeholder="Ví dụ: Đợt NCKH HK1"
          />
        </div>
        <div className="form-group">
          <label>Năm học *</label>
          <input
            type="text"
            value={form.namHoc}
            onChange={(e) => setForm({ ...form, namHoc: e.target.value })}
            placeholder="2026-2027"
          />
        </div>
        <div className="dt-grid-2">
          <div className="form-group">
            <label>Mở đăng ký *</label>
            <input
              type="datetime-local"
              value={form.ngayMoDangKy}
              disabled={isClosedEditing}
              onChange={(e) =>
                setForm({ ...form, ngayMoDangKy: e.target.value })
              }
            />
          </div>
          <div className="form-group">
            <label>Đóng đăng ký *</label>
            <input
              type="datetime-local"
              value={form.ngayDongDangKy}
              disabled={isClosedEditing}
              onChange={(e) =>
                setForm({ ...form, ngayDongDangKy: e.target.value })
              }
            />
          </div>
          <div className="form-group">
            <label>Hạn báo cáo tiến độ *</label>
            <input
              type="datetime-local"
              value={form.hanTienDo}
              disabled={isClosedEditing}
              onChange={(e) => setForm({ ...form, hanTienDo: e.target.value })}
            />
          </div>
          <div className="form-group">
            <label>Hạn báo cáo tổng kết *</label>
            <input
              type="datetime-local"
              value={form.hanTongKet}
              disabled={isClosedEditing}
              onChange={(e) => setForm({ ...form, hanTongKet: e.target.value })}
            />
          </div>
        </div>
        <div className="form-group">
          <label>Ngày nghiệm thu dự kiến *</label>
          <input
            type="datetime-local"
            value={form.ngayNghiemThu}
            disabled={isClosedEditing}
            onChange={(e) =>
              setForm({ ...form, ngayNghiemThu: e.target.value })
            }
          />
        </div>
        {isClosedEditing && (
          <small className="dt-hint">
            Đợt đã đóng: chỉ cho phép sửa tên đợt và năm học.
          </small>
        )}
      </Modal>

      <ConfirmDialog
        open={!!closeTarget}
        title="Đóng đợt đề tài"
        message={`Đóng đợt "${closeTarget?.tenDot}" sẽ chuyển toàn bộ đề tài đang mở trong đợt sang Đã đóng. Tiếp tục?`}
        confirmText="Đóng đợt"
        loading={busy}
        onConfirm={handleCloseEarly}
        onCancel={() => setCloseTarget(null)}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        message={`Bạn có chắc muốn xóa đợt "${deleteTarget?.tenDot}"?`}
        loading={busy}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
