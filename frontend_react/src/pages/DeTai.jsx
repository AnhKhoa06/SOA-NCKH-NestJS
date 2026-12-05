import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Plus,
  Pencil,
  Trash2,
  ClipboardCheck,
  Check,
  X,
  Lock,
  Unlock,
  FolderOpen,
  Play,
  Send,
  Eye,
  Download,
} from "lucide-react";
import mammoth from "mammoth";
import { api, auth } from "../api";
import { useToast } from "../components/Toast";
import Modal from "../components/Modal";
import ConfirmDialog from "../components/ConfirmDialog";
import "./DeTai.css";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:3000";
const toList = (res) => (Array.isArray(res) ? res : res?.data || []);

const TRANG_THAI_MAP = {
  CHO_DUYET: { label: "Chờ duyệt", cls: "warning" },
  DANG_MO: { label: "Đang mở", cls: "success" },
  DA_DONG: { label: "Đã đóng", cls: "info" },
  DANG_THUC_HIEN: { label: "Đang thực hiện", cls: "info" },
  CHO_NGHIEM_THU: { label: "Chờ nghiệm thu", cls: "warning" },
  DA_NGHIEM_THU: { label: "Đã nghiệm thu", cls: "success" },
  DA_HUY: { label: "Đã hủy", cls: "danger" },
  BI_TU_CHOI: { label: "Bị từ chối", cls: "danger" },
};

const MUC_TRUNG_MAP = {
  CHUA_KIEM_TRA: { label: "Chưa kiểm tra", cls: "info" },
  THAP: { label: "Trùng thấp", cls: "success" },
  TRUNG_BINH: { label: "Trùng TB", cls: "warning" },
  CAO: { label: "Trùng cao", cls: "danger" },
};

const LOAI_HO_SO_LABEL = {
  THUYET_MINH: "Thuyết minh",
  BAO_CAO_TIEN_DO: "Báo cáo tiến độ",
  BAO_CAO_TONG_KET: "Báo cáo tổng kết",
};

const EMPTY_FORM = {
  tenDeTai: "",
  moTa: "",
  tuKhoa: "",
  maGV: "",
  maNganh: "",
  maDot: "",
  gpaYeuCau: "0",
  chiTieu: "1",
};

export default function DeTai() {
  const user = auth.getUser() || {};
  const role = user.role || "SV";
  const canManage = role === "GV" || role === "QTV";
  const isQTV = role === "QTV";
  const myMaGV = (user.maDinhDanh || "").trim().toUpperCase();
  const toast = useToast();

  const [list, setList] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [q, setQ] = useState("");
  const [filterNganh, setFilterNganh] = useState("");
  const [filterTrangThai, setFilterTrangThai] = useState("");
  const [loading, setLoading] = useState(true);

  const [nganhList, setNganhList] = useState([]);
  const [dotList, setDotList] = useState([]);
  const [giangVien, setGiangVien] = useState([]);
  const [gvSearch, setGvSearch] = useState("");
  const [myGvName, setMyGvName] = useState("");
  const [approvedTopicIds, setApprovedTopicIds] = useState(() => new Set());

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState("");
  const [registerTarget, setRegisterTarget] = useState(null);
  const [actionBusy, setActionBusy] = useState(false);

  const [detailTarget, setDetailTarget] = useState(null);
  const [hoSoList, setHoSoList] = useState([]);
  const [hoSoLoading, setHoSoLoading] = useState(false);
  const [hoSoLoai, setHoSoLoai] = useState("THUYET_MINH");
  const [hoSoFile, setHoSoFile] = useState(null);
  const [uploading, setUploading] = useState(false);

  const [previewTarget, setPreviewTarget] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [previewHtml, setPreviewHtml] = useState("");

  const fetchList = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams({ page: String(page), size: "10" });
      if (q.trim()) params.set("q", q.trim());
      if (filterNganh) params.set("maNganh", filterNganh);
      if (role !== "SV" && filterTrangThai) {
        params.set("trangThai", filterTrangThai);
      }
      const res = await api.get(`/de-tai?${params}`);
      setList(toList(res));
      setTotalPages(res?.totalPages || 1);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, [page, q, filterNganh, filterTrangThai, role, toast]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  useEffect(() => {
    const reqs = [api.get("/nganh?size=100").catch(() => [])];
    if (canManage) {
      reqs.push(api.get("/dot-de-tai?size=100").catch(() => []));
    }
    if (isQTV) {
      reqs.push(api.get("/giang-vien?size=100").catch(() => []));
    } else if (role === "GV" && myMaGV) {
      reqs.push(
        api.get(`/giang-vien/${encodeURIComponent(myMaGV)}`).catch(() => null),
      );
    } else if (role === "SV") {
      reqs.push(api.get("/dang-ky?size=100").catch(() => []));
    }

    Promise.all(reqs).then(([nganhRes, dotOrExtra, extraRes]) => {
      setNganhList(toList(nganhRes));
      if (canManage) {
        setDotList(toList(dotOrExtra));
      }
      if (isQTV) {
        setGiangVien(toList(extraRes));
      } else if (role === "GV" && extraRes) {
        setMyGvName(extraRes.hoTen || extraRes.HoTen || "");
      } else if (role === "SV") {
        const dkList = toList(dotOrExtra);
        setApprovedTopicIds(
          new Set(
            dkList
              .filter((dk) => dk.trangThai === "DA_DUYET")
              .map((dk) => Number(dk.maDeTai)),
          ),
        );
      }
    });
  }, [canManage, isQTV, myMaGV, role]);

  const filteredGv = useMemo(() => {
    const kw = gvSearch.trim().toLowerCase();
    if (!kw) return giangVien;
    return giangVien.filter((g) =>
      `${g.maGV} ${g.hoTen} ${g.maKhoa}`.toLowerCase().includes(kw),
    );
  }, [giangVien, gvSearch]);

  const dotMap = useMemo(
    () => new Map(dotList.map((d) => [d.maDot, d])),
    [dotList],
  );

  const canModifyRow = (item) =>
    isQTV ||
    (role === "GV" &&
      myMaGV &&
      String(item.maGV || "").trim().toUpperCase() === myMaGV);

  const openAdd = () => {
    const openDot = dotList.find((d) => d.trangThai === "DANG_MO");
    setForm({
      ...EMPTY_FORM,
      maGV: role === "GV" ? myMaGV : "",
      maDot: openDot ? String(openDot.maDot) : "",
    });
    setGvSearch("");
    setEditingId(null);
    setModalOpen(true);
  };

  const openEdit = (item) => {
    setForm({
      tenDeTai: item.tenDeTai || "",
      moTa: item.moTa || "",
      tuKhoa: item.tuKhoa || "",
      maGV: item.maGV || "",
      maNganh: item.maNganh || "",
      maDot: item.maDot ? String(item.maDot) : "",
      gpaYeuCau: String(item.gpaYeuCau ?? 0),
      chiTieu: String(item.chiTieu ?? 1),
    });
    setGvSearch("");
    setEditingId(item.maDeTai);
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!form.tenDeTai.trim()) {
      toast.error("Tên đề tài là bắt buộc");
      return;
    }
    if (!form.maNganh) {
      toast.error("Vui lòng chọn ngành");
      return;
    }
    if (!form.maDot) {
      toast.error("Vui lòng chọn đợt đề tài");
      return;
    }
    if (isQTV && !form.maGV) {
      toast.error("Vui lòng chọn giảng viên hướng dẫn");
      return;
    }
    const chiTieu = parseInt(form.chiTieu, 10);
    if (!Number.isInteger(chiTieu) || chiTieu < 1) {
      toast.error("Chỉ tiêu phải là số nguyên từ 1 trở lên");
      return;
    }
    const gpa = Number(form.gpaYeuCau);
    if (Number.isNaN(gpa) || gpa < 0 || gpa > 4) {
      toast.error("GPA yêu cầu phải từ 0 đến 4.0");
      return;
    }

    try {
      setSaving(true);
      const payload = {
        tenDeTai: form.tenDeTai.trim(),
        moTa: form.moTa,
        tuKhoa: form.tuKhoa,
        maNganh: form.maNganh,
        maDot: Number(form.maDot),
        gpaYeuCau: gpa,
        chiTieu,
        ...(isQTV ? { maGV: form.maGV } : {}),
      };

      if (editingId) {
        await api.patch(`/de-tai/${editingId}`, payload);
        toast.success("Cập nhật đề tài thành công");
      } else {
        await api.post("/de-tai", payload);
        toast.success("Đề xuất đề tài thành công");
      }
      setModalOpen(false);
      fetchList();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  const runAction = async (fn, okMsg, after) => {
    try {
      setActionBusy(true);
      await fn();
      toast.success(okMsg);
      after?.();
      fetchList();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setActionBusy(false);
    }
  };

  const openDetailAndHoSo = async (item) => {
    setDetailTarget(item);
    setHoSoFile(null);
    setHoSoList([]);
    setHoSoLoading(true);
    try {
      const [detailRes, hoSoRes] = await Promise.all([
        api.get(`/de-tai/${item.maDeTai}`).catch(() => item),
        api.get(`/de-tai/${item.maDeTai}/ho-so`).catch(() => []),
      ]);
      setDetailTarget(detailRes || item);
      setHoSoList(toList(hoSoRes));
    } finally {
      setHoSoLoading(false);
    }
  };

  const handleUploadHoSo = async () => {
    if (!detailTarget || !hoSoFile) {
      toast.error("Vui lòng chọn tệp .pdf hoặc .docx");
      return;
    }
    try {
      setUploading(true);
      const fd = new FormData();
      fd.append("loai", hoSoLoai);
      fd.append("file", hoSoFile);

      const res = await fetch(`${API_BASE}/de-tai/${detailTarget.maDeTai}/ho-so`, {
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
      toast.success(`Đã nộp phiên bản ${data.phienBan} thành công`);
      setHoSoFile(null);
      const updated = await api
        .get(`/de-tai/${detailTarget.maDeTai}/ho-so`)
        .catch(() => []);
      setHoSoList(toList(updated));
    } catch (e) {
      toast.error(e.message);
    } finally {
      setUploading(false);
    }
  };

  const closePreview = () => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setPreviewTarget(null);
    setPreviewLoading(false);
    setPreviewError("");
    setPreviewUrl("");
    setPreviewHtml("");
  };

  const openPreview = async (hoSo) => {
    if (!detailTarget) return;
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setPreviewTarget(hoSo);
    setPreviewLoading(true);
    setPreviewError("");
    setPreviewUrl("");
    setPreviewHtml("");
    try {
      const res = await fetch(
        `${API_BASE}/de-tai/${detailTarget.maDeTai}/ho-so/${hoSo.maHoSo}/tai`,
        {
          headers: { Authorization: `Bearer ${auth.getAccess()}` },
        },
      );
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.message || `Không thể tải tệp (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      setPreviewUrl(url);

      const lowerName = (hoSo.tenTep || "").toLowerCase();
      if (lowerName.endsWith(".docx")) {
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

  const canUploadHoSo =
    detailTarget &&
    ((role === "GV" &&
      myMaGV &&
      String(detailTarget.maGV || "").toUpperCase() === myMaGV) ||
      role === "SV");

  return (
    <div>
      <div className="page-header">
        <h2>{role === "SV" ? "Đề tài đang mở" : "Quản lý đề tài"}</h2>
        {canManage && (
          <button onClick={openAdd}>
            <Plus size={18} />
            Đề xuất đề tài
          </button>
        )}
      </div>

      <div className="dt-filters">
        <input
          type="text"
          placeholder="Tìm tên, mô tả, từ khóa..."
          value={q}
          onChange={(e) => {
            setPage(1);
            setQ(e.target.value);
          }}
        />
        <select
          value={filterNganh}
          onChange={(e) => {
            setPage(1);
            setFilterNganh(e.target.value);
          }}
        >
          <option value="">Tất cả ngành</option>
          {nganhList.map((n) => (
            <option key={n.maNganh} value={n.maNganh}>
              {n.maNganh} – {n.tenNganh}
            </option>
          ))}
        </select>
        {role !== "SV" && (
          <select
            value={filterTrangThai}
            onChange={(e) => {
              setPage(1);
              setFilterTrangThai(e.target.value);
            }}
          >
            <option value="">Tất cả trạng thái</option>
            {Object.entries(TRANG_THAI_MAP).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="card">
        {loading ? (
          <div className="loading-state">Đang tải danh sách đề tài...</div>
        ) : list.length === 0 ? (
          <div className="empty-state">Chưa có đề tài nào.</div>
        ) : (
          <div className="dt-table-wrap">
            <table className="dt-table">
              <thead>
                <tr>
                  <th className="dt-col-id">Mã</th>
                  <th className="dt-col-title">Tên đề tài</th>
                  <th>Ngành / Đợt</th>
                  <th>Giảng viên</th>
                  <th>GPA / Chỉ tiêu</th>
                  <th>Trùng AI</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {list.map((item) => {
                  const tt = TRANG_THAI_MAP[item.trangThai] || {
                    label: item.trangThai,
                    cls: "info",
                  };
                  const mt = MUC_TRUNG_MAP[item.mucTrung] || {
                    label: item.mucTrung || "Chưa kiểm tra",
                    cls: "info",
                  };
                  const conLai =
                    item.soChoConLai ??
                    Math.max(0, (item.chiTieu || 1) - (item.soDaDuyet || 0));
                  const dotInfo = dotMap.get(item.maDot);
                  const canSeeHoSo =
                    role !== "SV" || approvedTopicIds.has(Number(item.maDeTai));
                  return (
                    <tr key={item.maDeTai}>
                      <td className="dt-col-id">{item.maDeTai}</td>
                      <td className="dt-col-title">
                        <strong>{item.tenDeTai}</strong>
                        {item.tuKhoa && (
                          <div>
                            <small>{item.tuKhoa}</small>
                          </div>
                        )}
                      </td>
                      <td className="dt-nowrap">
                        {item.maNganh || "—"}
                        <div>
                          <small>
                            {dotInfo
                              ? dotInfo.tenDot
                              : item.maDot
                                ? `Đợt ${item.maDot}`
                                : "—"}
                          </small>
                        </div>
                      </td>
                      <td className="dt-nowrap">
                        {item.giangVienHuongDan || "—"}
                        {item.maGV && (
                          <div>
                            <small>{item.maGV}</small>
                          </div>
                        )}
                      </td>
                      <td className="dt-nowrap">
                        GPA ≥ {item.gpaYeuCau ?? 0}
                        <div>
                          <small>
                            Đã duyệt {item.soDaDuyet ?? 0}/{item.chiTieu ?? 1} (còn{" "}
                            {conLai})
                          </small>
                        </div>
                      </td>
                      <td className="dt-nowrap">
                        <span className={`badge ${mt.cls}`}>{mt.label}</span>
                      </td>
                      <td className="dt-nowrap">
                        <span className={`badge ${tt.cls}`}>{tt.label}</span>
                        {item.trangThai === "BI_TU_CHOI" && item.lyDoTuChoi && (
                          <div className="dt-reject-reason">
                            <small>{item.lyDoTuChoi}</small>
                          </div>
                        )}
                      </td>
                      <td className="dt-nowrap">
                        <div className="table-actions">
                          {canSeeHoSo && (
                            <button
                              className="btn-secondary"
                              onClick={() => openDetailAndHoSo(item)}
                            >
                              <FolderOpen size={15} />
                              Hồ sơ
                            </button>
                          )}

                          {role === "SV" &&
                            item.trangThai === "DANG_MO" &&
                            conLai > 0 && (
                              <button
                                className="btn-edit"
                                onClick={() => setRegisterTarget(item)}
                              >
                                <ClipboardCheck size={15} />
                                Đăng ký
                              </button>
                            )}

                          {canModifyRow(item) && (
                            <>
                              <button
                                className={`btn-edit ${isQTV ? "dt-icon-btn" : ""}`}
                                title="Sửa đề tài"
                                aria-label="Sửa đề tài"
                                onClick={() => openEdit(item)}
                              >
                                <Pencil size={15} />
                                {!isQTV && "Sửa"}
                              </button>
                              <button
                                className={`btn-delete ${isQTV ? "dt-icon-btn" : ""}`}
                                title="Xóa đề tài"
                                aria-label="Xóa đề tài"
                                onClick={() => setDeleteTarget(item)}
                              >
                                <Trash2 size={15} />
                                {!isQTV && "Xóa"}
                              </button>
                            </>
                          )}

                          {isQTV && item.trangThai === "CHO_DUYET" && (
                            <>
                              <button
                                className="btn-edit dt-icon-btn"
                                title="Duyệt đề tài"
                                aria-label="Duyệt đề tài"
                                onClick={() =>
                                  runAction(
                                    () =>
                                      api.patch(`/de-tai/${item.maDeTai}/duyet`),
                                    "Đã duyệt đề tài",
                                  )
                                }
                              >
                                <Check size={15} />
                              </button>
                              <button
                                className="btn-delete dt-icon-btn"
                                title="Từ chối đề tài"
                                aria-label="Từ chối đề tài"
                                onClick={() => {
                                  setRejectTarget(item);
                                  setRejectReason("");
                                }}
                              >
                                <X size={15} />
                              </button>
                            </>
                          )}

                          {isQTV && item.trangThai === "DANG_MO" && (
                            <button
                              className="btn-secondary dt-icon-btn"
                              title="Đóng đề tài"
                              aria-label="Đóng đề tài"
                              onClick={() =>
                                runAction(
                                  () => api.patch(`/de-tai/${item.maDeTai}/dong`),
                                  "Đã đóng đề tài",
                                )
                              }
                            >
                              <Lock size={15} />
                            </button>
                          )}

                          {isQTV && item.trangThai === "DA_DONG" && (
                            <>
                              <button
                                className="btn-secondary dt-icon-btn"
                                title="Mở lại đề tài"
                                aria-label="Mở lại đề tài"
                                onClick={() =>
                                  runAction(
                                    () => api.patch(`/de-tai/${item.maDeTai}/mo`),
                                    "Đã mở lại đề tài",
                                  )
                                }
                              >
                                <Unlock size={15} />
                              </button>
                              <button
                                className="btn-edit dt-icon-btn"
                                title="Chuyển sang Đang thực hiện"
                                aria-label="Chuyển sang Đang thực hiện"
                                onClick={() =>
                                  runAction(
                                    () =>
                                      api.patch(
                                        `/de-tai/${item.maDeTai}/trang-thai`,
                                        {
                                          trangThai: "DANG_THUC_HIEN",
                                        },
                                      ),
                                    "Đã chuyển sang Đang thực hiện",
                                  )
                                }
                              >
                                <Play size={15} />
                              </button>
                            </>
                          )}

                          {canModifyRow(item) &&
                            item.trangThai === "DANG_THUC_HIEN" && (
                              <button
                                className={`btn-edit ${isQTV ? "dt-icon-btn" : ""}`}
                                title="Chuyển sang Chờ nghiệm thu"
                                aria-label="Chuyển sang Chờ nghiệm thu"
                                onClick={() =>
                                  runAction(
                                    () =>
                                      api.patch(
                                        `/de-tai/${item.maDeTai}/trang-thai`,
                                        {
                                          trangThai: "CHO_NGHIEM_THU",
                                        },
                                      ),
                                    "Đã chuyển sang Chờ nghiệm thu",
                                  )
                                }
                              >
                                <Send size={15} />
                                {!isQTV && "Nghiệm thu"}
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

      {/* Modal thêm / sửa đề tài */}
      <Modal
        open={modalOpen}
        title={editingId ? "Cập nhật đề tài" : "Đề xuất đề tài mới"}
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
          <label>Tên đề tài *</label>
          <input
            type="text"
            value={form.tenDeTai}
            onChange={(e) => setForm({ ...form, tenDeTai: e.target.value })}
            placeholder="Nhập tên đề tài"
          />
        </div>
        <div className="form-group">
          <label>Mô tả</label>
          <textarea
            rows={3}
            value={form.moTa}
            onChange={(e) => setForm({ ...form, moTa: e.target.value })}
            placeholder="Mô tả chi tiết"
          />
        </div>
        <div className="form-group">
          <label>Từ khóa (phân cách bằng dấu phẩy)</label>
          <input
            type="text"
            value={form.tuKhoa}
            onChange={(e) => setForm({ ...form, tuKhoa: e.target.value })}
            placeholder="RAG, LLM, NestJS"
          />
        </div>
        <div className="dt-grid-2">
          <div className="form-group">
            <label>Ngành *</label>
            <select
              value={form.maNganh}
              onChange={(e) => setForm({ ...form, maNganh: e.target.value })}
            >
              <option value="">-- Chọn ngành --</option>
              {nganhList.map((n) => (
                <option key={n.maNganh} value={n.maNganh}>
                  {n.maNganh} – {n.tenNganh}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label>Đợt đề tài *</label>
            <select
              value={form.maDot}
              onChange={(e) => setForm({ ...form, maDot: e.target.value })}
            >
              <option value="">-- Chọn đợt --</option>
              {dotList.map((d) => (
                <option key={d.maDot} value={d.maDot}>
                  {d.tenDot} ({d.trangThai})
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label>GPA yêu cầu (0 – 4.0)</label>
            <input
              type="number"
              step="0.1"
              min="0"
              max="4"
              value={form.gpaYeuCau}
              onChange={(e) => setForm({ ...form, gpaYeuCau: e.target.value })}
            />
          </div>
          <div className="form-group">
            <label>Chỉ tiêu *</label>
            <input
              type="number"
              min="1"
              value={form.chiTieu}
              onChange={(e) => setForm({ ...form, chiTieu: e.target.value })}
            />
          </div>
        </div>
        {role === "GV" ? (
          <div className="form-group">
            <label>Giảng viên hướng dẫn</label>
            <input
              type="text"
              value={myGvName ? `${myMaGV} - ${myGvName}` : myMaGV}
              disabled
            />
          </div>
        ) : (
          <div className="form-group">
            <label>Giảng viên hướng dẫn *</label>
            <input
              type="text"
              placeholder="Tìm mã, tên giảng viên hoặc khoa..."
              value={gvSearch}
              onChange={(e) => setGvSearch(e.target.value)}
              style={{ marginBottom: 8 }}
            />
            <select
              value={form.maGV}
              onChange={(e) => setForm({ ...form, maGV: e.target.value })}
            >
              <option value="">-- Chọn giảng viên --</option>
              {filteredGv.map((g) => (
                <option key={g.maGV} value={g.maGV}>
                  {g.maGV} – {g.hoTen} – {g.maKhoa}
                </option>
              ))}
            </select>
          </div>
        )}
      </Modal>

      {/* Modal từ chối đề tài */}
      <Modal
        open={!!rejectTarget}
        title={`Từ chối đề tài "${rejectTarget?.tenDeTai || ""}"`}
        onClose={() => setRejectTarget(null)}
        footer={
          <>
            <button
              className="btn-secondary"
              onClick={() => setRejectTarget(null)}
              disabled={actionBusy}
            >
              Hủy
            </button>
            <button
              className="btn-delete-solid"
              disabled={actionBusy}
              onClick={() => {
                if (!rejectReason.trim()) {
                  toast.error("Phải nhập lý do từ chối");
                  return;
                }
                runAction(
                  () =>
                    api.patch(`/de-tai/${rejectTarget.maDeTai}/tu-choi`, {
                      lyDo: rejectReason.trim(),
                    }),
                  "Đã từ chối đề tài",
                  () => setRejectTarget(null),
                );
              }}
            >
              Xác nhận từ chối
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
            placeholder="Nhập lý do rõ ràng..."
          />
        </div>
      </Modal>

      {/* Modal chi tiết & hồ sơ đề tài */}
      <Modal
        open={!!detailTarget}
        title={`Chi tiết & Hồ sơ đề tài #${detailTarget?.maDeTai || ""}`}
        onClose={() => setDetailTarget(null)}
      >
        {detailTarget && (
          <>
            <div className="dt-detail-box">
              <div>
                <strong>Tên:</strong> {detailTarget.tenDeTai}
              </div>
              <div>
                <strong>Mô tả:</strong> {detailTarget.moTa || "—"}
              </div>
              <div>
                <strong>Từ khóa:</strong> {detailTarget.tuKhoa || "—"}
              </div>
              <div>
                <strong>Mức trùng AI:</strong>{" "}
                {MUC_TRUNG_MAP[detailTarget.mucTrung]?.label ||
                  detailTarget.mucTrung}
                {detailTarget.diemTuongDongMax != null &&
                  ` (${detailTarget.diemTuongDongMax})`}
              </div>
            </div>

            {canUploadHoSo && (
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
                      type="file"
                      accept=".pdf,.docx"
                      onChange={(e) => setHoSoFile(e.target.files?.[0] || null)}
                    />
                  </div>
                </div>
                <button onClick={handleUploadHoSo} disabled={uploading}>
                  {uploading ? "Đang tải lên..." : "Nộp hồ sơ"}
                </button>
              </div>
            )}

            <div className="dt-hoso-list">
              <strong>Các phiên bản đã nộp</strong>
              {hoSoLoading ? (
                <div className="loading-state">Đang tải hồ sơ...</div>
              ) : hoSoList.length === 0 ? (
                <div className="empty-state">Chưa có hồ sơ nào.</div>
              ) : (
                hoSoList.map((h) => (
                  <div key={h.maHoSo} className="dt-hoso-item">
                    <div className="dt-hoso-info">
                      <div className="dt-hoso-head">
                        <strong>{LOAI_HO_SO_LABEL[h.loai] || h.loai}</strong>
                        <span className="dt-hoso-ver">v{h.phienBan}</span>
                      </div>
                      <button
                        type="button"
                        className="dt-hoso-link"
                        title={h.tenTep}
                        onClick={() => openPreview(h)}
                      >
                        {h.tenTep}
                      </button>
                      <div className="dt-hoso-meta">
                        {h.nguoiNop} •{" "}
                        {h.ngayNop
                          ? new Date(h.ngayNop).toLocaleString("vi-VN")
                          : ""}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-secondary dt-hoso-preview-btn"
                      onClick={() => openPreview(h)}
                    >
                      <Eye size={15} />
                      Xem
                    </button>
                  </div>
                ))
              )}
            </div>
          </>
        )}
      </Modal>

      {/* Modal xem trước & tải xuống tài liệu */}
      <div className="dt-preview-modal-scope">
        <Modal
          open={!!previewTarget}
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

      <ConfirmDialog
        open={!!deleteTarget}
        message={`Bạn có chắc muốn xóa đề tài "${deleteTarget?.tenDeTai}"?`}
        loading={actionBusy}
        onConfirm={() =>
          runAction(
            () => api.delete(`/de-tai/${deleteTarget.maDeTai}`),
            "Xóa đề tài thành công",
            () => setDeleteTarget(null),
          )
        }
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={!!registerTarget}
        title="Xác nhận đăng ký"
        message={`Bạn muốn đăng ký đề tài "${registerTarget?.tenDeTai}"?`}
        confirmText="Đăng ký"
        confirmClassName=""
        loading={actionBusy}
        onConfirm={() =>
          runAction(
            () => api.post("/dang-ky", { maDeTai: registerTarget.maDeTai }),
            "Đăng ký đề tài thành công",
            () => setRegisterTarget(null),
          )
        }
        onCancel={() => setRegisterTarget(null)}
      />
    </div>
  );
}
