import { useCallback, useEffect, useMemo, useState } from "react";
import { Pencil, Plus, Sparkles, Trash2, UserPlus, AlertTriangle } from "lucide-react";
import { api, auth } from "../api";
import { useToast } from "../components/Toast";
import Modal from "../components/Modal";
import ConfirmDialog from "../components/ConfirmDialog";
import "./HoiDong.css";

const toList = (res) => (Array.isArray(res) ? res : res?.data || []);

const VAI_TRO_OPTIONS = [
  { value: "CHU_TICH", label: "Chủ tịch" },
  { value: "THU_KY", label: "Thư ký" },
  { value: "PHAN_BIEN", label: "Phản biện" },
  { value: "UY_VIEN", label: "Ủy viên" },
];

const VAI_TRO_LABEL = Object.fromEntries(
  VAI_TRO_OPTIONS.map((o) => [o.value, o.label]),
);

function pickNextRole(currentMembers) {
  const roles = new Set(currentMembers.map((m) => m.vaiTro));
  if (!roles.has("CHU_TICH")) return "CHU_TICH";
  if (!roles.has("THU_KY")) return "THU_KY";
  if (!roles.has("PHAN_BIEN")) return "PHAN_BIEN";
  return "UY_VIEN";
}

export default function HoiDong() {
  const user = auth.getUser() || {};
  const isQTV = user.role === "QTV";
  const toast = useToast();

  const [councils, setCouncils] = useState([]);
  const [topics, setTopics] = useState([]);
  const [lecturers, setLecturers] = useState([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [tenHoiDong, setTenHoiDong] = useState("");
  const [selectedTopicId, setSelectedTopicId] = useState("");
  const [members, setMembers] = useState([]);
  const [manualGv, setManualGv] = useState("");
  const [manualRole, setManualRole] = useState("CHU_TICH");
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // D4 / D8: Gợi ý thành viên hội đồng bằng AI
  const [aiLoading, setAiLoading] = useState(false);
  const [aiData, setAiData] = useState(null);
  const [aiError, setAiError] = useState("");

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const reqs = [
        api.get("/hoi-dong").catch(() => []),
        api.get("/de-tai?size=100").catch(() => []),
      ];
      if (isQTV) {
        reqs.push(api.get("/giang-vien?size=100").catch(() => []));
      }
      const [hdRes, dtRes, gvRes] = await Promise.all(reqs);
      setCouncils(toList(hdRes));
      setTopics(toList(dtRes));
      if (isQTV) setLecturers(toList(gvRes));
    } catch (e) {
      toast.error(e.message || "Không tải được danh sách hội đồng");
    } finally {
      setLoading(false);
    }
  }, [isQTV, toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const topicMap = useMemo(
    () => new Map(topics.map((t) => [Number(t.maDeTai), t])),
    [topics],
  );
  const gvMap = useMemo(
    () => new Map(lecturers.map((g) => [String(g.maGV).toUpperCase(), g])),
    [lecturers],
  );
  const selectedCodes = useMemo(
    () => new Set(members.map((m) => String(m.maGV).toUpperCase())),
    [members],
  );

  const openCreateModal = () => {
    setEditingId(null);
    setTenHoiDong("");
    setSelectedTopicId("");
    setMembers([]);
    setManualGv("");
    setManualRole("CHU_TICH");
    setAiData(null);
    setAiError("");
    setModalOpen(true);
  };

  const openEditModal = (hd) => {
    const id = hd.maHoiDong ?? hd.id;
    const currentMembers = (hd.thanhViens || []).map((tv) => ({
      maGV: String(tv.maGV || "").trim().toUpperCase(),
      vaiTro: String(tv.vaiTro || "UY_VIEN").trim().toUpperCase(),
    }));
    setEditingId(id);
    setTenHoiDong(hd.tenHoiDong || "");
    setSelectedTopicId(hd.maDeTai ? String(hd.maDeTai) : "");
    setMembers(currentMembers);
    setManualGv("");
    setManualRole(pickNextRole(currentMembers));
    setAiData(null);
    setAiError("");
    setModalOpen(true);
  };

  const handleDeleteCouncil = async () => {
    if (!deleteTarget) return;
    const id = deleteTarget.maHoiDong ?? deleteTarget.id;
    try {
      setDeleting(true);
      await api.delete(`/hoi-dong/${id}`);
      toast.success("Đã xóa hội đồng thành công");
      setDeleteTarget(null);
      fetchData();
    } catch (e) {
      toast.error(e.message || "Không thể xóa hội đồng");
    } finally {
      setDeleting(false);
    }
  };

  const handleSelectTopic = (val) => {
    setSelectedTopicId(val);
    setAiData(null);
    setAiError("");
    const t = topicMap.get(Number(val));
    if (t && !tenHoiDong.trim()) {
      setTenHoiDong(`Hội đồng nghiệm thu đề tài #${t.maDeTai}`);
    }
  };

  const handleRecommendAi = async () => {
    if (!selectedTopicId) {
      toast.error("Vui lòng chọn đề tài trước khi gọi AI gợi ý thành viên");
      return;
    }
    try {
      setAiLoading(true);
      setAiError("");
      const res = await api.get(
        `/ai/goi-y-hoi-dong?maDeTai=${encodeURIComponent(selectedTopicId)}&soNguoi=8`,
      );
      setAiData(res);
    } catch (e) {
      setAiData(null);
      setAiError(
        e.message ||
          "AI Service hiện không phản hồi (503). Bạn vẫn có thể chọn thành viên thủ công bên dưới.",
      );
    } finally {
      setAiLoading(false);
    }
  };

  const addMember = (maGV, preferredRole) => {
    const code = String(maGV || "").trim().toUpperCase();
    if (!code) return;
    if (selectedCodes.has(code)) {
      toast.error(`Giảng viên ${code} đã có trong hội đồng`);
      return;
    }
    const nextRole = preferredRole || pickNextRole(members);
    const updated = [...members, { maGV: code, vaiTro: nextRole }];
    setMembers(updated);
    setManualRole(pickNextRole(updated));
  };

  const updateMemberRole = (maGV, newRole) => {
    setMembers((prev) =>
      prev.map((m) => (m.maGV === maGV ? { ...m, vaiTro: newRole } : m)),
    );
  };

  const removeMember = (maGV) => {
    setMembers((prev) => prev.filter((m) => m.maGV !== maGV));
  };

  const handleSaveCouncil = async () => {
    if (!tenHoiDong.trim()) {
      toast.error("Vui lòng nhập tên hội đồng");
      return;
    }
    if (!selectedTopicId) {
      toast.error("Vui lòng chọn đề tài");
      return;
    }
    if (members.length < 3 || members.length % 2 === 0) {
      toast.error("Hội đồng cần tối thiểu 3 thành viên và là số lẻ (3, 5, ...)");
      return;
    }
    const chuTichCount = members.filter((m) => m.vaiTro === "CHU_TICH").length;
    const thuKyCount = members.filter((m) => m.vaiTro === "THU_KY").length;
    if (chuTichCount !== 1 || thuKyCount !== 1) {
      toast.error("Hội đồng phải có đúng 1 Chủ tịch và 1 Thư ký");
      return;
    }

    try {
      setSaving(true);
      const payload = {
        tenHoiDong: tenHoiDong.trim(),
        maDeTai: Number(selectedTopicId),
        thanhViens: members,
      };
      if (editingId) {
        await api.patch(`/hoi-dong/${editingId}`, payload);
        toast.success("Cập nhật hội đồng thành công");
      } else {
        await api.post("/hoi-dong", payload);
        toast.success("Lập hội đồng nghiệm thu thành công");
      }
      setModalOpen(false);
      fetchData();
    } catch (e) {
      toast.error(e.message || "Không thể lưu hội đồng");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <h2>Hội đồng nghiệm thu</h2>
        {isQTV && (
          <button onClick={openCreateModal}>
            <Plus size={18} />
            Lập hội đồng
          </button>
        )}
      </div>

      <div className="card">
        {loading ? (
          <div className="loading-state">Đang tải danh sách hội đồng...</div>
        ) : councils.length === 0 ? (
          <div className="empty-state">
            Chưa có hội đồng nghiệm thu nào.{" "}
            {isQTV && 'Bấm "Lập hội đồng" để tạo mới và thử tính năng AI gợi ý thành viên.'}
          </div>
        ) : (
          <div className="hd-table-wrap">
            <table className="hd-table">
              <thead>
                <tr>
                  <th>Mã</th>
                  <th>Tên hội đồng</th>
                  <th>Đề tài</th>
                  <th>Thành viên hội đồng</th>
                  {isQTV && <th>Thao tác</th>}
                </tr>
              </thead>
              <tbody>
                {councils.map((hd) => {
                  const id = hd.maHoiDong ?? hd.id;
                  const dt = topicMap.get(Number(hd.maDeTai));
                  const tvs = hd.thanhViens || [];
                  return (
                    <tr key={id}>
                      <td>#{id}</td>
                      <td>
                        <strong>{hd.tenHoiDong}</strong>
                      </td>
                      <td>
                        #{hd.maDeTai} {dt ? `— ${dt.tenDeTai}` : ""}
                      </td>
                      <td>
                        <div className="hd-member-tags">
                          {tvs.map((tv, idx) => {
                            const gvInfo = gvMap.get(String(tv.maGV).toUpperCase());
                            return (
                              <span key={`${tv.maGV}-${idx}`} className="badge info">
                                {VAI_TRO_LABEL[tv.vaiTro] || tv.vaiTro}: {tv.maGV}
                                {gvInfo ? ` (${gvInfo.hoTen})` : ""}
                              </span>
                            );
                          })}
                        </div>
                      </td>
                      {isQTV && (
                        <td>
                          <div className="table-actions">
                            <button
                              type="button"
                              className="btn-edit"
                              title="Sửa hội đồng"
                              onClick={() => openEditModal(hd)}
                            >
                              <Pencil size={15} />
                              Sửa
                            </button>
                            <button
                              type="button"
                              className="btn-delete"
                              title="Xóa hội đồng"
                              onClick={() => setDeleteTarget(hd)}
                            >
                              <Trash2 size={15} />
                              Xóa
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
      </div>

      {/* Modal lập hội đồng kèm nút Gợi ý thành viên AI (D4 / D8) */}
      <div className="hd-modal-scope">
        <Modal
          open={modalOpen}
          title={editingId ? `Cập nhật hội đồng #${editingId}` : "Lập hội đồng nghiệm thu"}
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
              <button onClick={handleSaveCouncil} disabled={saving}>
                {saving ? "Đang lưu..." : "Lưu hội đồng"}
              </button>
            </>
          }
        >
          <div className="form-group">
            <label>Đề tài cần lập hội đồng *</label>
            <select
              value={selectedTopicId}
              onChange={(e) => handleSelectTopic(e.target.value)}
            >
              <option value="">-- Chọn đề tài --</option>
              {topics.map((t) => (
                <option key={t.maDeTai} value={t.maDeTai}>
                  #{t.maDeTai} — {t.tenDeTai} ({t.maGV || "N/A"} • {t.trangThai})
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label>Tên hội đồng *</label>
            <input
              type="text"
              value={tenHoiDong}
              onChange={(e) => setTenHoiDong(e.target.value)}
              placeholder="Ví dụ: Hội đồng nghiệm thu đợt 1 - Đề tài #23"
            />
          </div>

          {/* Khu vực AI gợi ý thành viên hội đồng (FR-33, D4, D8) */}
          <div className="hd-ai-section">
            <div className="hd-ai-toolbar">
              <div>
                <strong>Gợi ý thành viên theo chuyên môn (AI)</strong>
                <div className="hd-hint">
                  Tự động loại giảng viên hướng dẫn &amp; người cùng khoa (BR-20), xếp hạng theo đề tài đã hướng dẫn.
                </div>
              </div>
              <button
                type="button"
                className="btn-edit"
                onClick={handleRecommendAi}
                disabled={aiLoading || !selectedTopicId}
              >
                <Sparkles size={15} />
                {aiLoading ? "Đang gợi ý..." : "Gợi ý thành viên"}
              </button>
            </div>

            {aiError && (
              <div className="hd-ai-alert">
                <AlertTriangle size={16} />
                <span>{aiError}</span>
              </div>
            )}

            {aiData && (
              <div className="hd-ai-results">
                <div className="hd-ai-meta">
                  GVHD: <strong>{aiData.maGVHuongDan || "—"}</strong> • Khoa bị loại (BR-20):{" "}
                  <strong>{aiData.maKhoaBiLoai || "—"}</strong> (đã loại{" "}
                  {aiData.soBiLoaiXungDot} GV xung đột, còn {aiData.tongGiangVienHopLe} GV hợp lệ)
                </div>

                {aiData.danhSachGoiY.length === 0 ? (
                  <div className="empty-state">
                    Không có giảng viên hợp lệ nào khác khoa để gợi ý.
                  </div>
                ) : (
                  <div className="hd-ai-list">
                    {aiData.danhSachGoiY.map((cand) => {
                      const added = selectedCodes.has(cand.maGV);
                      const pct = `${(Number(cand.diem || 0) * 100).toFixed(1)}%`;
                      return (
                        <div key={cand.maGV} className="hd-ai-card">
                          <div className="hd-ai-card-info">
                            <div className="hd-ai-card-head">
                              <strong>
                                {cand.maGV} — {cand.hoTen}
                              </strong>
                              <span className="badge info">{cand.maKhoa}</span>
                              {cand.itDuLieu ? (
                                <span className="badge warning">Ít dữ liệu</span>
                              ) : (
                                <span className="badge success">Phù hợp {pct}</span>
                              )}
                            </div>
                            <div className="hd-ai-reason">{cand.lyDo}</div>
                            {cand.ghiChu && (
                              <div className="hd-ai-note">Lưu ý: {cand.ghiChu}</div>
                            )}
                          </div>
                          <button
                            type="button"
                            className="btn-secondary hd-add-btn"
                            disabled={added}
                            onClick={() => addMember(cand.maGV)}
                          >
                            <UserPlus size={14} />
                            {added ? "Đã thêm" : "Thêm"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
                <div className="hd-ai-disclaimer">{aiData.luuY}</div>
              </div>
            )}
          </div>

          {/* Chọn thủ công & danh sách thành viên đã chọn */}
          <div className="hd-manual-row">
            <select
              value={manualGv}
              onChange={(e) => setManualGv(e.target.value)}
            >
              <option value="">-- Chọn giảng viên thủ công --</option>
              {lecturers.map((g) => (
                <option key={g.maGV} value={g.maGV}>
                  {g.maGV} — {g.hoTen} ({g.maKhoa})
                </option>
              ))}
            </select>
            <select
              value={manualRole}
              onChange={(e) => setManualRole(e.target.value)}
            >
              {VAI_TRO_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn-secondary"
              disabled={!manualGv}
              onClick={() => {
                addMember(manualGv, manualRole);
                setManualGv("");
              }}
            >
              <Plus size={15} />
              Thêm
            </button>
          </div>

          <div className="hd-selected-box">
            <strong>
              Thành viên đã chọn ({members.length} — cần số lẻ ≥ 3, gồm 1 Chủ tịch &amp; 1 Thư ký):
            </strong>
            {members.length === 0 ? (
              <div className="hd-hint">
                Chưa chọn thành viên nào. Bấm "Gợi ý thành viên" hoặc chọn thủ công ở trên.
              </div>
            ) : (
              <div className="hd-selected-list">
                {members.map((m) => {
                  const info = gvMap.get(m.maGV);
                  return (
                    <div key={m.maGV} className="hd-selected-item">
                      <span>
                        <strong>{m.maGV}</strong>
                        {info ? ` — ${info.hoTen} (${info.maKhoa})` : ""}
                      </span>
                      <div className="hd-selected-actions">
                        <select
                          value={m.vaiTro}
                          onChange={(e) => updateMemberRole(m.maGV, e.target.value)}
                        >
                          {VAI_TRO_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="btn-delete"
                          onClick={() => removeMember(m.maGV)}
                          title="Bỏ thành viên"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </Modal>
      </div>

      <ConfirmDialog
        open={!!deleteTarget}
        message={`Bạn có chắc muốn xóa hội đồng "${deleteTarget?.tenHoiDong}" (#${deleteTarget?.maHoiDong ?? deleteTarget?.id})?`}
        loading={deleting}
        onConfirm={handleDeleteCouncil}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
