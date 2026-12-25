import { useCallback, useEffect, useState } from "react";
import { Plus, Pencil, Trash2, Upload, Download, KeyRound, Power } from "lucide-react";
import { api } from "../api";
import { useToast } from "../components/Toast";
import Modal from "../components/Modal";
import ConfirmDialog from "../components/ConfirmDialog";
import ImportModal from "../components/ImportModal";

const KHOA_OPTIONS = ["45", "46", "47", "48", "49"];
const LOP_SUFFIXES = ["A", "B", "C", "E", "F"];
const ALL_LOP_OPTIONS = KHOA_OPTIONS.flatMap((k) =>
  LOP_SUFFIXES.map((s) => `${k}${s}`),
);

export default function SinhVien() {
  const toast = useToast();
  const [list, setList] = useState([]);
  const [nganhOptions, setNganhOptions] = useState([]);
  const [loading, setLoading] = useState(true);

  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    maSV: "",
    hoTen: "",
    email: "",
    khoaHoc: "",
    lop: "",
    maNganh: "",
    gpa: "",
  });
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [filterTrangThai, setFilterTrangThai] = useState("HOAT_DONG");
  const [syncing, setSyncing] = useState(false);

  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        size: "10",
        trangThai: filterTrangThai || "TAT_CA",
      });
      if (search.trim()) params.set("q", search.trim());

      const res = await api.get(`/sinh-vien?${params.toString()}`);
      const pages = Math.max(res.totalPages || 0, 1);
      setList(res.data ?? []);
      setTotalPages(pages);
      if (page > pages) setPage(pages);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, [page, search, filterTrangThai, toast]);

  const fetchNganhOptions = useCallback(async () => {
    try {
      const res = await api.get("/nganh?size=100");
      setNganhOptions(res.data ?? []);
    } catch (e) {
      toast.error(`Không tải được danh sách ngành: ${e.message}`);
    }
  }, [toast]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  useEffect(() => {
    fetchNganhOptions();
  }, [fetchNganhOptions]);

  const openAdd = () => {
    setEditing(null);
    setForm({
      maSV: "",
      hoTen: "",
      email: "",
      khoaHoc: "",
      lop: "",
      maNganh: nganhOptions[0]?.maNganh ?? "",
      gpa: "",
    });
    setModalOpen(true);
  };

  const openEdit = (sv) => {
    setEditing(sv);
    const lop = sv.lop ?? "";
    const khoaHoc = sv.khoaHoc || lop.match(/^(4[5-9])/)?.[1] || "";
    setForm({
      maSV: sv.maSV,
      hoTen: sv.hoTen ?? "",
      email: sv.email ?? "",
      khoaHoc,
      lop,
      maNganh: sv.maNganh ?? "",
      gpa: sv.gpa == null ? "" : String(sv.gpa),
    });
    setModalOpen(true);
  };

  const handleSave = async () => {
    const maSV = form.maSV.trim();
    const hoTen = form.hoTen.trim();
    if (!maSV || !hoTen) {
      toast.error("Vui lòng nhập Mã SV và Họ tên");
      return;
    }

    const gpa = form.gpa.trim() ? Number(form.gpa) : null;
    if (gpa !== null && (!Number.isFinite(gpa) || gpa < 0 || gpa > 4)) {
      toast.error("GPA phải là số từ 0 đến 4");
      return;
    }

    const data = {
      hoTen,
      email: form.email.trim() || null,
      khoaHoc: form.khoaHoc || null,
      lop: form.lop.trim() || null,
      maNganh: form.maNganh || null,
      gpa,
    };

    setSaving(true);
    try {
      if (editing) {
        await api.patch(`/sinh-vien/${editing.maSV}`, data);
        toast.success("Cập nhật sinh viên thành công");
      } else {
        await api.post("/sinh-vien", { maSV, ...data });
        toast.success("Thêm sinh viên thành công");
      }
      setModalOpen(false);
      fetchList();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/sinh-vien/${deleteTarget.maSV}`);
      toast.success("Xóa sinh viên thành công");
      setDeleteTarget(null);
      fetchList();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <h2>Quản lý Sinh viên</h2>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              const a = document.createElement("a");
              a.href = "/data/sinh-vien-mau.csv";
              a.download = "sinh-vien-mau.csv";
              a.click();
            }}
          >
            <Download size={16} /> Tải file mẫu
          </button>
          <button
            className="btn-secondary"
            onClick={() => setImportOpen(true)}
          >
            <Upload size={16} /> Import CSV/Excel
          </button>
          <button
            type="button"
            className="btn-secondary"
            disabled={syncing}
            onClick={async () => {
              setSyncing(true);
              try {
                const res = await api.post("/tai-khoan/dong-bo-ho-so", {
                  vaiTro: "SV",
                });
                toast.success(
                  res.created > 0
                    ? `${res.message} (MK tạm: ${res.matKhauMacDinh})`
                    : res.message,
                );
              } catch (e) {
                toast.error(e.message);
              } finally {
                setSyncing(false);
              }
            }}
          >
            <KeyRound size={16} />{" "}
            {syncing ? "Đang cấp..." : "Cấp tài khoản"}
          </button>
          <button onClick={openAdd}>
            <Plus size={16} /> Thêm sinh viên
          </button>
        </div>
      </div>

      <div className="card">
        <div
          style={{
            marginBottom: 16,
            display: "flex",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <input
            placeholder="Tìm theo mã hoặc tên sinh viên..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            style={{ maxWidth: 300, padding: 8 }}
          />
          <select
            value={filterTrangThai}
            onChange={(e) => {
              setFilterTrangThai(e.target.value);
              setPage(1);
            }}
            style={{ maxWidth: 200, padding: 8 }}
          >
            <option value="TAT_CA">Tất cả trạng thái</option>
            <option value="HOAT_DONG">Hoạt động</option>
            <option value="NGUNG_HOAT_DONG">Ngừng hoạt động</option>
          </select>
        </div>

        {loading ? (
          <div className="loading-state">Đang tải dữ liệu...</div>
        ) : list.length === 0 ? (
          <div className="empty-state">Không có sinh viên nào</div>
        ) : (
          <>
            <div className="table-responsive">
              <table>
                <thead>
                  <tr>
                    <th>Mã SV</th>
                    <th>Họ Tên</th>
                    <th>Lớp</th>
                    <th>Mã Ngành</th>
                    <th>GPA</th>
                    <th>Trạng thái</th>
                    <th style={{ width: 220 }}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((sv) => {
                    const isActive = sv.trangThai === "HOAT_DONG";
                    return (
                      <tr key={sv.maSV}>
                        <td>{sv.maSV}</td>
                        <td>{sv.hoTen}</td>
                        <td>{sv.lop || "—"}</td>
                        <td>{sv.maNganh || "—"}</td>
                        <td>{sv.gpa ?? "—"}</td>
                        <td>
                          <span
                            className={`badge ${isActive ? "success" : "danger"}`}
                          >
                            {isActive ? "Hoạt động" : "Ngừng hoạt động"}
                          </span>
                        </td>
                        <td>
                          <div className="table-actions">
                            <button
                              className="btn-edit"
                              onClick={() => openEdit(sv)}
                            >
                              <Pencil size={14} /> Sửa
                            </button>
                            {isActive ? (
                              <button
                                className="btn-delete"
                                onClick={() => setDeleteTarget(sv)}
                              >
                                <Trash2 size={14} /> Xóa
                              </button>
                            ) : (
                              <button
                                className="btn-secondary"
                                title="Kích hoạt lại"
                                onClick={async () => {
                                  try {
                                    await api.patch(
                                      `/sinh-vien/${sv.maSV}/trang-thai`,
                                      { trangThai: "HOAT_DONG" },
                                    );
                                    toast.success(`Đã kích hoạt ${sv.maSV}`);
                                    fetchList();
                                  } catch (e) {
                                    toast.error(e.message);
                                  }
                                }}
                              >
                                <Power size={14} /> Kích hoạt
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
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                gap: 10,
                marginTop: 20,
              }}
            >
              <button
                disabled={page === 1}
                onClick={() => setPage((current) => current - 1)}
              >
                Trang trước
              </button>
              <span style={{ alignSelf: "center" }}>
                Trang {page} / {totalPages}
              </span>
              <button
                disabled={page === totalPages}
                onClick={() => setPage((current) => current + 1)}
              >
                Trang sau
              </button>
            </div>
          </>
        )}
      </div>

      <Modal
        open={modalOpen}
        title={editing ? "Sửa Sinh viên" : "Thêm Sinh viên"}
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
          <label>Mã Sinh viên *</label>
          <input
            value={form.maSV}
            onChange={(e) => setForm({ ...form, maSV: e.target.value })}
            disabled={Boolean(editing)}
            placeholder="VD: SV001"
          />
        </div>
        <div className="form-group">
          <label>Họ Tên *</label>
          <input
            value={form.hoTen}
            onChange={(e) => setForm({ ...form, hoTen: e.target.value })}
            placeholder="VD: Nguyễn Văn A"
          />
        </div>
        <div className="form-group">
          <label>Email</label>
          <input
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="sv@example.com"
          />
        </div>
        <div className="form-group">
          <label>Khóa</label>
          <select
            value={form.khoaHoc}
            onChange={(e) => {
              const nextKhoa = e.target.value;
              setForm((prev) => ({
                ...prev,
                khoaHoc: nextKhoa,
                lop:
                  prev.lop && nextKhoa && !prev.lop.startsWith(nextKhoa)
                    ? ""
                    : prev.lop,
              }));
            }}
          >
            <option value="">-- Chọn Khóa --</option>
            {KHOA_OPTIONS.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </div>
        <div className="form-group">
          <label>Lớp</label>
          <select
            value={form.lop}
            onChange={(e) => {
              const nextLop = e.target.value;
              const inferredKhoa = nextLop ? nextLop.slice(0, 2) : "";
              setForm((prev) => ({
                ...prev,
                lop: nextLop,
                khoaHoc: inferredKhoa || prev.khoaHoc,
              }));
            }}
          >
            <option value="">-- Chọn Lớp --</option>
            {(form.khoaHoc
              ? ALL_LOP_OPTIONS.filter((l) => l.startsWith(form.khoaHoc))
              : ALL_LOP_OPTIONS
            ).map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
            {form.lop && !ALL_LOP_OPTIONS.includes(form.lop) && (
              <option value={form.lop}>{form.lop}</option>
            )}
          </select>
        </div>
        <div className="form-group">
          <label>Thuộc Ngành</label>
          <select
            value={form.maNganh}
            onChange={(e) => setForm({ ...form, maNganh: e.target.value })}
          >
            <option value="">-- Chọn Ngành --</option>
            {nganhOptions.map((nganh) => (
              <option key={nganh.maNganh} value={nganh.maNganh}>
                {nganh.maNganh} - {nganh.tenNganh}
              </option>
            ))}
          </select>
        </div>
        <div className="form-group">
          <label>Điểm GPA (Hệ 4)</label>
          <input
            type="number"
            step="0.01"
            min="0"
            max="4"
            value={form.gpa}
            onChange={(e) => setForm({ ...form, gpa: e.target.value })}
            placeholder="VD: 3.5"
          />
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        message={`Bạn có chắc muốn xóa sinh viên "${deleteTarget?.hoTen}" (${deleteTarget?.maSV})?`}
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <ImportModal
        open={importOpen}
        title="Import danh sách Sinh viên"
        endpoint="/sinh-vien/import"
        columnsHint="maSV, hoTen, email, khoaHoc, lop, maNganh, gpa"
        onClose={() => setImportOpen(false)}
        onSuccess={fetchList}
      />
    </div>
  );
}
