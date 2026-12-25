import { useCallback, useEffect, useState } from "react";
import { Plus, Pencil, Trash2, Upload, Download, KeyRound, Power } from "lucide-react";
import { api } from "../api";
import { useToast } from "../components/Toast";
import Modal from "../components/Modal";
import ConfirmDialog from "../components/ConfirmDialog";
import ImportModal from "../components/ImportModal";

export default function GiangVien() {
  const toast = useToast();
  const [list, setList] = useState([]);
  const [khoaOptions, setKhoaOptions] = useState([]);
  const [loading, setLoading] = useState(true);

  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    maGV: "",
    hoTen: "",
    email: "",
    maKhoa: "",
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

      const res = await api.get(`/giang-vien?${params.toString()}`);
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

  const fetchKhoaOptions = useCallback(async () => {
    try {
      const res = await api.get("/khoa?size=100");
      setKhoaOptions(res.data ?? []);
    } catch (e) {
      toast.error(`Không tải được danh sách khoa: ${e.message}`);
    }
  }, [toast]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  useEffect(() => {
    fetchKhoaOptions();
  }, [fetchKhoaOptions]);

  const openAdd = () => {
    setEditing(null);
    setForm({
      maGV: "",
      hoTen: "",
      email: "",
      maKhoa: khoaOptions[0]?.maKhoa ?? "",
    });
    setModalOpen(true);
  };

  const openEdit = (gv) => {
    setEditing(gv);
    setForm({
      maGV: gv.maGV,
      hoTen: gv.hoTen,
      email: gv.email ?? "",
      maKhoa: gv.maKhoa,
    });
    setModalOpen(true);
  };

  const handleSave = async () => {
    const maGV = form.maGV.trim();
    const hoTen = form.hoTen.trim();
    if (!maGV || !hoTen || !form.maKhoa) {
      toast.error("Vui lòng nhập đủ thông tin");
      return;
    }

    const email = form.email.trim() || null;
    setSaving(true);
    try {
      if (editing) {
        await api.patch(`/giang-vien/${editing.maGV}`, {
          hoTen,
          email,
          maKhoa: form.maKhoa,
        });
        toast.success("Cập nhật giảng viên thành công");
      } else {
        await api.post("/giang-vien", { maGV, hoTen, email, maKhoa: form.maKhoa });
        toast.success("Thêm giảng viên thành công");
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
      await api.delete(`/giang-vien/${deleteTarget.maGV}`);
      toast.success("Xóa giảng viên thành công");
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
        <h2>Quản lý Giảng viên</h2>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              const a = document.createElement("a");
              a.href = "/data/giang-vien-mau.csv";
              a.download = "giang-vien-mau.csv";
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
                  vaiTro: "GV",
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
            <Plus size={16} /> Thêm giảng viên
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
            placeholder="Tìm theo mã hoặc tên giảng viên..."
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
          <div className="empty-state">Không có giảng viên nào</div>
        ) : (
          <>
            <div className="table-responsive">
              <table>
                <thead>
                  <tr>
                    <th>Mã GV</th>
                    <th>Họ Tên</th>
                    <th>Email</th>
                    <th>Mã Khoa</th>
                    <th>Trạng thái</th>
                    <th style={{ width: 220 }}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((gv) => {
                    const isActive = gv.trangThai === "HOAT_DONG";
                    return (
                      <tr key={gv.maGV}>
                        <td>{gv.maGV}</td>
                        <td>{gv.hoTen}</td>
                        <td>{gv.email || "—"}</td>
                        <td>{gv.maKhoa}</td>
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
                              onClick={() => openEdit(gv)}
                            >
                              <Pencil size={14} /> Sửa
                            </button>
                            {isActive ? (
                              <button
                                className="btn-delete"
                                onClick={() => setDeleteTarget(gv)}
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
                                      `/giang-vien/${gv.maGV}/trang-thai`,
                                      { trangThai: "HOAT_DONG" },
                                    );
                                    toast.success(`Đã kích hoạt ${gv.maGV}`);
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
        title={editing ? "Sửa Giảng viên" : "Thêm Giảng viên"}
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
          <label>Mã Giảng viên *</label>
          <input
            value={form.maGV}
            onChange={(e) => setForm({ ...form, maGV: e.target.value })}
            disabled={Boolean(editing)}
            placeholder="VD: GV002"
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
            placeholder="gv@example.com"
          />
        </div>
        <div className="form-group">
          <label>Thuộc Khoa *</label>
          <select
            value={form.maKhoa}
            onChange={(e) => setForm({ ...form, maKhoa: e.target.value })}
          >
            <option value="">-- Chọn Khoa --</option>
            {khoaOptions.map((khoa) => (
              <option key={khoa.maKhoa} value={khoa.maKhoa}>
                {khoa.maKhoa} - {khoa.tenKhoa}
              </option>
            ))}
          </select>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        message={`Bạn có chắc muốn xóa giảng viên "${deleteTarget?.hoTen}"?`}
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <ImportModal
        open={importOpen}
        title="Import danh sách Giảng viên"
        endpoint="/giang-vien/import"
        columnsHint="maGV, hoTen, email, maKhoa"
        onClose={() => setImportOpen(false)}
        onSuccess={fetchList}
      />
    </div>
  );
}
