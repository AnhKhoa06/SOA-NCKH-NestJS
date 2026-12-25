import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  Lock,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  UserPlus,
} from "lucide-react";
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

const TRANG_THAI_HOI_DONG = {
  NHAP: { label: "Nháp", cls: "warning" },
  DA_CHOT: { label: "Đã chốt (đang chấm)", cls: "info" },
  DA_CHOT_DIEM: { label: "Đã chốt điểm", cls: "success" },
};

const DEFAULT_CRITERIA = [
  { ma: "NOI_DUNG", ten: "Nội dung", trongSo: 0.2 },
  { ma: "PHUONG_PHAP", ten: "Phương pháp", trongSo: 0.2 },
  { ma: "KET_QUA", ten: "Kết quả", trongSo: 0.4 },
  { ma: "BAO_CAO", ten: "Báo cáo", trongSo: 0.2 },
];

function pickNextRole(currentMembers) {
  const roles = new Set(currentMembers.map((m) => m.vaiTro));
  if (!roles.has("CHU_TICH")) return "CHU_TICH";
  if (!roles.has("THU_KY")) return "THU_KY";
  if (!roles.has("PHAN_BIEN")) return "PHAN_BIEN";
  return "UY_VIEN";
}

function toDatetimeLocal(val) {
  if (!val) return "";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatDateTime(val) {
  if (!val) return "Chưa hẹn lịch";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function HoiDong() {
  const user = auth.getUser() || {};
  const isQTV = user.role === "QTV";
  const isGV = user.role === "GV";
  const myGV = String(user.maDinhDanh || "").trim().toUpperCase();
  const toast = useToast();

  const [councils, setCouncils] = useState([]);
  const [topics, setTopics] = useState([]);
  const [lecturers, setLecturers] = useState([]);
  const [studentGroups, setStudentGroups] = useState({});
  const [loading, setLoading] = useState(true);

  // Bộ lọc (B7)
  const [filterDeTai, setFilterDeTai] = useState("");
  const [filterTrangThai, setFilterTrangThai] = useState("");

  // Modal lập / sửa hội đồng (B2, B3, D8)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [tenHoiDong, setTenHoiDong] = useState("");
  const [selectedTopicId, setSelectedTopicId] = useState("");
  const [ngayHop, setNgayHop] = useState("");
  const [diaDiem, setDiaDiem] = useState("");
  const [members, setMembers] = useState([]);
  const [manualGv, setManualGv] = useState("");
  const [manualRole, setManualRole] = useState("CHU_TICH");
  const [xacNhanNgoaiLe, setXacNhanNgoaiLe] = useState(false);
  const [lyDoNgoaiLe, setLyDoNgoaiLe] = useState("");
  const [saving, setSaving] = useState(false);

  // Xóa hội đồng
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Chốt hội đồng (B4 - QTV)
  const [chotTarget, setChotTarget] = useState(null);
  const [chotNgayHop, setChotNgayHop] = useState("");
  const [chotDiaDiem, setChotDiaDiem] = useState("");
  const [chotting, setChotting] = useState(false);

  // Chấm điểm (B5 - GV thành viên)
  const [scoreTarget, setScoreTarget] = useState(null);
  const [scoreInputs, setScoreInputs] = useState({});
  const [submittingScore, setSubmittingScore] = useState(false);

  // Xem chi tiết / bảng điểm (B7)
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState(null);

  // Chốt điểm & kết luận (B6 - GV Chủ tịch)
  const [chotDiemTarget, setChotDiemTarget] = useState(null);
  const [chotDiemLoading, setChotDiemLoading] = useState(false);

  // D4 / D8: Gợi ý thành viên hội đồng bằng AI
  const [aiLoading, setAiLoading] = useState(false);
  const [aiData, setAiData] = useState(null);
  const [aiError, setAiError] = useState("");

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (filterDeTai) params.set("maDeTai", filterDeTai);
      if (filterTrangThai) params.set("trangThai", filterTrangThai);
      const hdQuery = params.toString() ? `/hoi-dong?${params.toString()}` : "/hoi-dong";

      const [hdRes, dtRes, gvRes] = await Promise.all([
        api.get(hdQuery).catch(() => []),
        api.get("/de-tai?size=100").catch(() => []),
        api.get("/giang-vien?size=100").catch(() => []),
      ]);
      const hdList = toList(hdRes);
      const dtList = toList(dtRes);
      setCouncils(hdList);
      setTopics(dtList);
      setLecturers(toList(gvRes));

      const topicIds = [
        ...new Set([
          ...hdList.map((h) => Number(h.maDeTai)),
          ...dtList
            .filter((t) => t.trangThai === "CHO_NGHIEM_THU")
            .map((t) => Number(t.maDeTai)),
        ].filter((n) => Number.isInteger(n) && n > 0)),
      ];
      if (topicIds.length > 0) {
        api
          .get(`/dang-ky/nhom-sinh-vien?maDeTai=${topicIds.join(",")}`)
          .then((res) => {
            if (res?.byDeTai) {
              setStudentGroups((prev) => ({ ...prev, ...res.byDeTai }));
            }
          })
          .catch(() => null);
      }
    } catch (e) {
      toast.error(e.message || "Không tải được danh sách hội đồng");
    } finally {
      setLoading(false);
    }
  }, [isQTV, filterDeTai, filterTrangThai, toast]);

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

  // Phát hiện sớm xung đột lợi ích BR-20 ngay trên form lập hội đồng
  const selectedTopic = useMemo(
    () => topicMap.get(Number(selectedTopicId)) || null,
    [topicMap, selectedTopicId],
  );
  const gvhdCode = useMemo(
    () => String(selectedTopic?.maGV || "").trim().toUpperCase(),
    [selectedTopic],
  );
  const gvhdKhoa = useMemo(() => {
    if (!gvhdCode) return "";
    return String(gvMap.get(gvhdCode)?.maKhoa || "").trim().toUpperCase();
  }, [gvhdCode, gvMap]);

  const conflictSummary = useMemo(() => {
    const gvhdMatches = [];
    const sameFaculty = [];
    for (const m of members) {
      const code = String(m.maGV).toUpperCase();
      if (gvhdCode && code === gvhdCode) {
        gvhdMatches.push(code);
        continue;
      }
      const info = gvMap.get(code);
      const khoa = String(info?.maKhoa || "").trim().toUpperCase();
      if (gvhdKhoa && khoa && khoa === gvhdKhoa) {
        sameFaculty.push({ maGV: code, hoTen: info?.hoTen || code, maKhoa: khoa });
      }
    }
    return { gvhdMatches, sameFaculty };
  }, [members, gvhdCode, gvhdKhoa, gvMap]);

  const formatStudentLabel = (sv) =>
    sv.hoTen
      ? `${sv.hoTen} (${sv.maSV}${sv.lop ? ` • ${sv.lop}` : ""})`
      : `${sv.maSV}${sv.lop ? ` (${sv.lop})` : ""}`;

  const renderStudentGroupBox = (maDeTai, compact = false) => {
    const list = studentGroups[String(maDeTai)] || [];
    if (compact) {
      return (
        <div className="hd-hint hd-sv-inline" style={{ marginTop: 4 }}>
          <strong className="hd-sv-inline-label">
            Nhóm SV ({list.length}):
          </strong>
          {list.length === 0 ? (
            <span>Chưa có sinh viên được duyệt</span>
          ) : (
            <div className="hd-sv-inline-list">
              {list.map((sv, idx) => (
                <div key={sv.maSV || idx} className="hd-sv-inline-item">
                  {formatStudentLabel(sv)}
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }
    return (
      <div className="hd-ai-meta" style={{ marginTop: 8 }}>
        <strong>Nhóm sinh viên thực hiện ({list.length}):</strong>{" "}
        {list.length === 0 ? (
          <span>Chưa có sinh viên được duyệt</span>
        ) : (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
            {list.map((sv) => (
              <span key={sv.maSV} className="badge info">
                {formatStudentLabel(sv)}
              </span>
            ))}
          </div>
        )}
      </div>
    );
  };

  useEffect(() => {
    if (!selectedTopicId || studentGroups[String(selectedTopicId)]) return;
    api
      .get(`/dang-ky/nhom-sinh-vien?maDeTai=${selectedTopicId}`)
      .then((res) => {
        if (res?.byDeTai) {
          setStudentGroups((prev) => ({ ...prev, ...res.byDeTai }));
        }
      })
      .catch(() => null);
  }, [selectedTopicId, studentGroups]);

  const openCreateModal = () => {
    setEditingId(null);
    setTenHoiDong("");
    setSelectedTopicId("");
    setNgayHop("");
    setDiaDiem("");
    setMembers([]);
    setManualGv("");
    setManualRole("CHU_TICH");
    setXacNhanNgoaiLe(false);
    setLyDoNgoaiLe("");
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
    setNgayHop(toDatetimeLocal(hd.ngayHop));
    setDiaDiem(hd.diaDiem || "");
    setMembers(currentMembers);
    setManualGv("");
    setManualRole(pickNextRole(currentMembers));
    setXacNhanNgoaiLe(Boolean(hd.lyDoNgoaiLe));
    setLyDoNgoaiLe(hd.lyDoNgoaiLe || "");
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
    if (conflictSummary.gvhdMatches.length > 0) {
      toast.error("Giảng viên hướng dẫn không được tham gia hội đồng của đề tài này");
      return;
    }
    if (xacNhanNgoaiLe && !lyDoNgoaiLe.trim()) {
      toast.error("Vui lòng nhập lý do khi xác nhận ngoại lệ cùng khoa (BR-20)");
      return;
    }

    try {
      setSaving(true);
      const payload = {
        tenHoiDong: tenHoiDong.trim(),
        maDeTai: Number(selectedTopicId),
        thanhViens: members,
        ...(ngayHop ? { ngayHop: new Date(ngayHop).toISOString() } : {}),
        ...(diaDiem.trim() ? { diaDiem: diaDiem.trim() } : {}),
        ...(xacNhanNgoaiLe
          ? { xacNhanNgoaiLe: true, lyDoNgoaiLe: lyDoNgoaiLe.trim() }
          : {}),
      };
      if (editingId) {
        await api.patch(`/hoi-dong/${editingId}`, payload);
        toast.success("Cập nhật hội đồng thành công");
      } else {
        await api.post("/hoi-dong", payload);
        toast.success("Lập hội đồng nghiệm thu thành công (trạng thái Nháp)");
      }
      setModalOpen(false);
      fetchData();
    } catch (e) {
      if (e.status === 422 && /cùng khoa|BR-20|ngoại lệ/i.test(e.message || "")) {
        setXacNhanNgoaiLe(true);
      }
      toast.error(e.message || "Không thể lưu hội đồng");
    } finally {
      setSaving(false);
    }
  };

  // B4: QTV chốt hội đồng
  const openChotModal = (hd) => {
    setChotTarget(hd);
    setChotNgayHop(toDatetimeLocal(hd.ngayHop) || toDatetimeLocal(new Date(Date.now() + 3 * 86400_000)));
    setChotDiaDiem(hd.diaDiem || "");
  };

  const handleChotHoiDong = async () => {
    if (!chotTarget) return;
    const id = chotTarget.maHoiDong ?? chotTarget.id;
    try {
      setChotting(true);
      const body = {
        ...(chotNgayHop ? { ngayHop: new Date(chotNgayHop).toISOString() } : {}),
        ...(chotDiaDiem.trim() ? { diaDiem: chotDiaDiem.trim() } : {}),
      };
      await api.patch(`/hoi-dong/${id}/chot`, body);
      toast.success("Đã chốt hội đồng và phát thông báo mời họp (EV-15)");
      setChotTarget(null);
      fetchData();
    } catch (e) {
      toast.error(e.message || "Không thể chốt hội đồng");
    } finally {
      setChotting(false);
    }
  };

  // B7: Xem chi tiết & bảng điểm
  const openDetailModal = async (hd) => {
    const id = hd.maHoiDong ?? hd.id;
    setDetailModalOpen(true);
    setDetailLoading(true);
    setDetailData(hd);
    try {
      const fresh = await api.get(`/hoi-dong/${id}`);
      setDetailData(fresh);
    } catch (e) {
      toast.error(e.message || "Không tải được chi tiết hội đồng");
    } finally {
      setDetailLoading(false);
    }
  };

  // B5: GV thành viên chấm điểm
  const openScoreModal = (hd) => {
    const criteria = hd.tieuChiTrongSo?.length ? hd.tieuChiTrongSo : DEFAULT_CRITERIA;
    const myRow = (hd.chiTietDiemThanhVien || []).find(
      (x) => String(x.maGV).toUpperCase() === myGV,
    );
    const initial = {};
    for (const c of criteria) {
      const existing = (myRow?.chiTiet || []).find((d) => d.tieuChi === c.ma);
      initial[c.ma] = {
        diem: existing && existing.diem !== null && existing.diem !== undefined ? String(existing.diem) : "",
        nhanXet: existing?.nhanXet || "",
      };
    }
    setScoreInputs(initial);
    setScoreTarget(hd);
  };

  const scoreCriteria = useMemo(
    () => (scoreTarget?.tieuChiTrongSo?.length ? scoreTarget.tieuChiTrongSo : DEFAULT_CRITERIA),
    [scoreTarget],
  );

  const previewWeightedScore = useMemo(() => {
    if (!scoreTarget) return null;
    const totalWeight = scoreCriteria.reduce((s, c) => s + Number(c.trongSo || 0), 0);
    if (totalWeight <= 0) return null;
    let weighted = 0;
    for (const c of scoreCriteria) {
      const raw = scoreInputs[c.ma]?.diem;
      if (raw === "" || raw === undefined) return null;
      const val = Number(raw);
      if (!Number.isFinite(val) || val < 0 || val > 10) return null;
      weighted += val * Number(c.trongSo || 0);
    }
    return (weighted / totalWeight).toFixed(2);
  }, [scoreTarget, scoreCriteria, scoreInputs]);

  const handleSubmitScore = async () => {
    if (!scoreTarget) return;
    const diems = [];
    for (const c of scoreCriteria) {
      const entry = scoreInputs[c.ma] || {};
      const val = Number(entry.diem);
      if (entry.diem === "" || entry.diem === undefined || !Number.isFinite(val)) {
        toast.error(`Vui lòng nhập điểm cho tiêu chí "${c.ten}"`);
        return;
      }
      if (val < 0 || val > 10) {
        toast.error(`Điểm tiêu chí "${c.ten}" phải nằm trong khoảng 0 đến 10`);
        return;
      }
      diems.push({
        tieuChi: c.ma,
        diem: val,
        ...(entry.nhanXet?.trim() ? { nhanXet: entry.nhanXet.trim() } : {}),
      });
    }

    const id = scoreTarget.maHoiDong ?? scoreTarget.id;
    try {
      setSubmittingScore(true);
      const updated = await api.put(`/hoi-dong/${id}/diem`, { diems });
      toast.success("Đã lưu điểm nghiệm thu của bạn");
      setScoreTarget(null);
      if (detailModalOpen && detailData?.maHoiDong === id) {
        setDetailData(updated);
      }
      fetchData();
    } catch (e) {
      toast.error(e.message || "Không thể lưu điểm nghiệm thu");
    } finally {
      setSubmittingScore(false);
    }
  };

  // B6: Chủ tịch chốt điểm & kết luận
  const handleChotDiem = async () => {
    if (!chotDiemTarget) return;
    const id = chotDiemTarget.maHoiDong ?? chotDiemTarget.id;
    try {
      setChotDiemLoading(true);
      const res = await api.patch(`/hoi-dong/${id}/chot-diem`, {});
      const ketLuanLabel = res.ketLuan === "DAT" ? "ĐẠT" : "CHƯA ĐẠT";
      const extraNote = res.canQtvQuyetDinh
        ? " (Đã vượt quá 1 lần chỉnh sửa, chờ QTV quyết định)"
        : "";
      toast.success(
        `Đã chốt điểm: ${res.diemTrungBinh} điểm — Kết luận ${ketLuanLabel}${extraNote}`,
      );
      setChotDiemTarget(null);
      if (detailModalOpen && detailData?.maHoiDong === id) {
        setDetailData(res);
      }
      fetchData();
    } catch (e) {
      toast.error(e.message || "Không thể chốt điểm hội đồng");
    } finally {
      setChotDiemLoading(false);
    }
  };

  // Đề tài đủ điều kiện lập hội đồng ưu tiên lên đầu dropdown
  const sortedTopics = useMemo(() => {
    return [...topics].sort((a, b) => {
      const aReady = a.trangThai === "CHO_NGHIEM_THU" ? 0 : 1;
      const bReady = b.trangThai === "CHO_NGHIEM_THU" ? 0 : 1;
      if (aReady !== bReady) return aReady - bReady;
      return Number(b.maDeTai) - Number(a.maDeTai);
    });
  }, [topics]);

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

      {/* Bộ lọc tra cứu (B7) */}
      <div className="card hd-filter-bar">
        <div className="hd-filter-group">
          <label>Lọc theo đề tài</label>
          <select
            value={filterDeTai}
            onChange={(e) => setFilterDeTai(e.target.value)}
          >
            <option value="">Tất cả đề tài</option>
            {topics.map((t) => (
              <option key={t.maDeTai} value={t.maDeTai}>
                #{t.maDeTai} — {t.tenDeTai}
              </option>
            ))}
          </select>
        </div>
        <div className="hd-filter-group">
          <label>Trạng thái hội đồng</label>
          <select
            value={filterTrangThai}
            onChange={(e) => setFilterTrangThai(e.target.value)}
          >
            <option value="">Tất cả trạng thái</option>
            <option value="NHAP">Nháp (chưa chốt)</option>
            <option value="DA_CHOT">Đã chốt (đang chấm điểm)</option>
            <option value="DA_CHOT_DIEM">Đã chốt điểm &amp; kết luận</option>
          </select>
        </div>
      </div>

      <div className="card">
        {loading ? (
          <div className="loading-state">Đang tải danh sách hội đồng...</div>
        ) : councils.length === 0 ? (
          <div className="empty-state">
            Chưa có hội đồng nghiệm thu nào phù hợp.{" "}
            {isQTV && 'Bấm "Lập hội đồng" để tạo mới cho đề tài đang chờ nghiệm thu.'}
          </div>
        ) : (
          <div className="hd-table-wrap">
            <table className="hd-table">
              <thead>
                <tr>
                  <th>Mã</th>
                  <th>Hội đồng &amp; Lịch họp</th>
                  <th>Đề tài</th>
                  <th>Thành viên hội đồng</th>
                  <th>Trạng thái &amp; Kết quả</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {councils.map((hd) => {
                  const id = hd.maHoiDong ?? hd.id;
                  const dt = topicMap.get(Number(hd.maDeTai));
                  const tvs = hd.thanhViens || [];
                  const statusMeta =
                    TRANG_THAI_HOI_DONG[hd.trangThai] || TRANG_THAI_HOI_DONG.NHAP;

                  const myMembership = isGV
                    ? tvs.find((tv) => String(tv.maGV).toUpperCase() === myGV)
                    : null;
                  const isChuTich = myMembership?.vaiTro === "CHU_TICH";
                  const canScore = Boolean(myMembership && hd.trangThai === "DA_CHOT");
                  const canFinalizeScores = Boolean(
                    isChuTich && hd.trangThai === "DA_CHOT",
                  );

                  return (
                    <tr key={id}>
                      <td>#{id}</td>
                      <td>
                        <strong>{hd.tenHoiDong}</strong>
                        <div className="hd-hint">
                          Họp: {formatDateTime(hd.ngayHop)}
                          {hd.diaDiem ? ` • ${hd.diaDiem}` : ""}
                        </div>
                        {hd.lyDoNgoaiLe && (
                          <div className="hd-exception-pill">
                            Ngoại lệ BR-20: {hd.lyDoNgoaiLe}
                          </div>
                        )}
                      </td>
                      <td>
                        <div>
                          <strong>#{hd.maDeTai}</strong>{" "}
                          {hd.tenDeTai || dt?.tenDeTai || ""}
                        </div>
                        {(hd.trangThaiDeTai || dt?.trangThai) && (
                          <div className="hd-hint">
                            Trạng thái đề tài: {hd.trangThaiDeTai || dt?.trangThai}
                          </div>
                        )}
                        {renderStudentGroupBox(hd.maDeTai, true)}
                      </td>
                      <td>
                        <div className="hd-member-tags">
                          {tvs.map((tv, idx) => {
                            const gvInfo = gvMap.get(String(tv.maGV).toUpperCase());
                            const isMe =
                              isGV && String(tv.maGV).toUpperCase() === myGV;
                            return (
                              <span
                                key={`${tv.maGV}-${idx}`}
                                className={`badge ${isMe ? "success" : "info"}`}
                              >
                                {VAI_TRO_LABEL[tv.vaiTro] || tv.vaiTro}: {tv.maGV}
                                {gvInfo ? ` (${gvInfo.hoTen})` : ""}
                              </span>
                            );
                          })}
                        </div>
                      </td>
                      <td>
                        <div className="hd-status-col">
                          <span className={`badge ${statusMeta.cls}`}>
                            {statusMeta.label}
                          </span>
                          {hd.trangThai === "DA_CHOT" && (
                            <span className="hd-hint">
                              Đã chấm: {hd.soThanhVienDaCham ?? 0}/
                              {hd.tongThanhVien ?? tvs.length} thành viên
                            </span>
                          )}
                          {hd.trangThai === "DA_CHOT_DIEM" && (
                            <div className="hd-result-row">
                              <span
                                className={`badge ${
                                  hd.ketLuan === "DAT" ? "success" : "danger"
                                }`}
                              >
                                <Award size={12} />
                                {hd.ketLuan === "DAT" ? "Đạt" : "Chưa đạt"} (
                                {hd.diemTrungBinh ?? "—"})
                              </span>
                            </div>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className="table-actions">
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ whiteSpace: "nowrap" }}
                            title="Xem chi tiết và bảng điểm"
                            onClick={() => openDetailModal(hd)}
                          >
                            Chi tiết
                          </button>

                          {isQTV && hd.trangThai === "NHAP" && (
                            <>
                              <button
                                type="button"
                                className="btn-edit"
                                title="Chốt hội đồng và phát lịch họp (EV-15)"
                                onClick={() => openChotModal(hd)}
                              >
                                <CheckCircle2 size={15} />
                                Chốt HĐ
                              </button>
                              <button
                                type="button"
                                className="btn-secondary"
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
                            </>
                          )}

                          {canScore && (
                            <button
                              type="button"
                              className="btn-edit"
                              style={{ whiteSpace: "nowrap" }}
                              title="Nhập / sửa điểm nghiệm thu"
                              onClick={() => openScoreModal(hd)}
                            >
                              Chấm điểm
                            </button>
                          )}

                          {canFinalizeScores && (
                            <button
                              type="button"
                              style={{ whiteSpace: "nowrap" }}
                              title="Chủ tịch chốt điểm và kết luận nghiệm thu"
                              onClick={() => setChotDiemTarget(hd)}
                            >
                              <Lock size={15} />
                              Chốt điểm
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

      {/* Modal lập / sửa hội đồng kèm nút Gợi ý thành viên AI (B2, B3, D4 / D8) */}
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
            <label>Đề tài cần lập hội đồng * (chỉ đề tài CHO_NGHIEM_THU)</label>
            <select
              value={selectedTopicId}
              onChange={(e) => handleSelectTopic(e.target.value)}
            >
              <option value="">-- Chọn đề tài --</option>
              {sortedTopics.map((t) => (
                <option key={t.maDeTai} value={t.maDeTai}>
                  #{t.maDeTai} — {t.tenDeTai} ({t.maGV || "N/A"} • {t.trangThai})
                </option>
              ))}
            </select>
            {selectedTopic && selectedTopic.trangThai !== "CHO_NGHIEM_THU" && (
              <div className="hd-ai-alert">
                <AlertTriangle size={16} />
                <span>
                  Đề tài đang ở trạng thái <strong>{selectedTopic.trangThai}</strong>.
                  Hệ thống chỉ cho phép lập hội đồng khi đề tài ở trạng thái{" "}
                  <strong>CHO_NGHIEM_THU</strong>.
                </span>
              </div>
            )}
            {selectedTopicId && renderStudentGroupBox(selectedTopicId)}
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

          <div className="hd-two-col">
            <div className="form-group">
              <label>Ngày giờ họp (dùng để gửi nhắc lịch)</label>
              <input
                type="datetime-local"
                value={ngayHop}
                onChange={(e) => setNgayHop(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label>Địa điểm / Phòng họp</label>
              <input
                type="text"
                value={diaDiem}
                onChange={(e) => setDiaDiem(e.target.value)}
                placeholder="Ví dụ: Phòng B204 / Google Meet"
              />
            </div>
          </div>

          {/* Khu vực AI gợi ý thành viên hội đồng (FR-33, D4, D8) */}
          <div className="hd-ai-section">
            <div className="hd-ai-toolbar">
              <div>
                <strong>Gợi ý thành viên theo chuyên môn (AI)</strong>
                <div className="hd-hint">
                  Tự động loại giảng viên hướng dẫn (BR-20), ưu tiên giảng viên cùng khoa theo chuyên môn ngành &amp; đề tài đã hướng dẫn.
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
                  GVHD bị loại (BR-20): <strong>{aiData.maGVHuongDan || "—"}</strong> • Khoa ưu tiên:{" "}
                  <strong>{aiData.maKhoaUuTien || "—"}</strong> (đã loại{" "}
                  {aiData.soBiLoaiXungDot} GVHD, còn {aiData.tongGiangVienHopLe} GV hợp lệ)
                </div>

                {aiData.danhSachGoiY.length === 0 ? (
                  <div className="empty-state">
                    Không có giảng viên hợp lệ nào để gợi ý.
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
                              {Array.isArray(cand.nganhChuyenMon) &&
                                cand.nganhChuyenMon.length > 0 && (
                                  <span className="badge">
                                    Ngành: {cand.nganhChuyenMon.join(", ")}
                                  </span>
                                )}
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

          {/* Cảnh báo xung đột BR-20 */}
          {conflictSummary.gvhdMatches.length > 0 && (
            <div className="hd-conflict-danger">
              <AlertTriangle size={16} />
              <span>
                Xung đột cứng: Thành viên{" "}
                <strong>{conflictSummary.gvhdMatches.join(", ")}</strong> là giảng viên hướng dẫn
                của đề tài, không được tham gia hội đồng.
              </span>
            </div>
          )}

          {xacNhanNgoaiLe && (
            <div className="hd-exception-box">
              <div className="hd-exception-head">
                <AlertTriangle size={16} />
                <span>
                  Phát hiện thành viên cùng khoa ({gvhdKhoa}) với GVHD:{" "}
                  <strong>
                    {conflictSummary.sameFaculty.map((x) => x.maGV).join(", ") || "—"}
                  </strong>
                  . Theo BR-20 cần xác nhận ngoại lệ kèm lý do (được ghi nhật ký EV-11).
                </span>
              </div>
              <label className="hd-checkbox-row">
                <input
                  type="checkbox"
                  checked={xacNhanNgoaiLe}
                  onChange={(e) => setXacNhanNgoaiLe(e.target.checked)}
                />
                <span>Xác nhận ngoại lệ thành viên cùng khoa (BR-20)</span>
              </label>
              {xacNhanNgoaiLe && (
                <input
                  type="text"
                  value={lyDoNgoaiLe}
                  onChange={(e) => setLyDoNgoaiLe(e.target.value)}
                  placeholder="Nhập lý do ngoại lệ (bắt buộc)..."
                />
              )}
            </div>
          )}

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

      {/* Modal chốt hội đồng (B4 - QTV) */}
      <Modal
        open={!!chotTarget}
        title={`Chốt hội đồng #${chotTarget?.maHoiDong ?? ""}`}
        onClose={() => setChotTarget(null)}
        footer={
          <>
            <button
              className="btn-secondary"
              onClick={() => setChotTarget(null)}
              disabled={chotting}
            >
              Hủy
            </button>
            <button onClick={handleChotHoiDong} disabled={chotting}>
              {chotting ? "Đang chốt..." : "Xác nhận chốt hội đồng"}
            </button>
          </>
        }
      >
        <p className="hd-modal-desc">
          Sau khi chốt hội đồng <strong>{chotTarget?.tenHoiDong}</strong>, hệ thống sẽ
          phát sự kiện <code>HoiDongDuocLap</code> (EV-15) gửi thông báo mời họp, tạo
          lịch nhắc tự động và mở quyền chấm điểm cho các thành viên hội đồng.
        </p>
        <div className="form-group">
          <label>Ngày giờ họp chính thức</label>
          <input
            type="datetime-local"
            value={chotNgayHop}
            onChange={(e) => setChotNgayHop(e.target.value)}
          />
        </div>
        <div className="form-group">
          <label>Địa điểm / Phòng họp</label>
          <input
            type="text"
            value={chotDiaDiem}
            onChange={(e) => setChotDiaDiem(e.target.value)}
            placeholder="Ví dụ: Phòng B204"
          />
        </div>
      </Modal>

      {/* Modal chấm điểm cho thành viên hội đồng (B5 - GV) */}
      <div className="hd-modal-scope">
        <Modal
          open={!!scoreTarget}
          title={`Chấm điểm nghiệm thu — ${scoreTarget?.tenHoiDong ?? ""}`}
          onClose={() => setScoreTarget(null)}
          footer={
            <>
              <button
                className="btn-secondary"
                onClick={() => setScoreTarget(null)}
                disabled={submittingScore}
              >
                Hủy
              </button>
              <button onClick={handleSubmitScore} disabled={submittingScore}>
                {submittingScore ? "Đang lưu điểm..." : "Lưu điểm"}
              </button>
            </>
          }
        >
          {scoreTarget && (
            <>
              <div className="hd-ai-meta">
                Đề tài: <strong>#{scoreTarget.maDeTai}</strong>{" "}
                {scoreTarget.tenDeTai || topicMap.get(Number(scoreTarget.maDeTai))?.tenDeTai || ""}
                {" • "}Thành viên chấm:{" "}
                <strong>
                  {myGV}
                  {gvMap.get(myGV)?.hoTen ? ` (${gvMap.get(myGV).hoTen})` : ""}
                </strong>
              </div>
              {renderStudentGroupBox(scoreTarget.maDeTai)}
              <div className="hd-hint" style={{ marginTop: 6, marginBottom: 12 }}>
                Nhập điểm từ 0 đến 10 cho từng tiêu chí. Bạn có thể chỉnh sửa lại điểm
                cho đến khi Chủ tịch hội đồng chốt điểm.
              </div>

              <div className="hd-score-grid">
                {scoreCriteria.map((c) => {
                  const pct = Math.round(Number(c.trongSo || 0) * 100);
                  const current = scoreInputs[c.ma] || { diem: "", nhanXet: "" };
                  return (
                    <div key={c.ma} className="hd-score-row">
                      <div className="hd-score-label">
                        <strong>{c.ten}</strong>
                        <span className="badge info">Trọng số {pct}%</span>
                      </div>
                      <div className="hd-score-inputs">
                        <input
                          type="number"
                          min={0}
                          max={10}
                          step={0.25}
                          placeholder="0 - 10"
                          value={current.diem}
                          onChange={(e) =>
                            setScoreInputs((prev) => ({
                              ...prev,
                              [c.ma]: { ...current, diem: e.target.value },
                            }))
                          }
                        />
                        <input
                          type="text"
                          placeholder="Nhận xét (không bắt buộc)"
                          value={current.nhanXet}
                          onChange={(e) =>
                            setScoreInputs((prev) => ({
                              ...prev,
                              [c.ma]: { ...current, nhanXet: e.target.value },
                            }))
                          }
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hd-score-preview">
                <span>Điểm trung bình có trọng số của bạn:</span>
                <strong>
                  {previewWeightedScore !== null ? `${previewWeightedScore} / 10` : "Chưa nhập đủ"}
                </strong>
              </div>
            </>
          )}
        </Modal>
      </div>

      {/* Modal chi tiết & bảng điểm tổng hợp (B6, B7) */}
      <div className="hd-modal-scope">
        <Modal
          open={detailModalOpen}
          title={
            detailData
              ? `Chi tiết hội đồng #${detailData.maHoiDong} — ${detailData.tenHoiDong}`
              : "Chi tiết hội đồng"
          }
          onClose={() => setDetailModalOpen(false)}
          footer={
            <>
              <button
                className="btn-secondary"
                onClick={() => setDetailModalOpen(false)}
              >
                Đóng
              </button>
              {isGV &&
                detailData?.trangThai === "DA_CHOT" &&
                (detailData.thanhViens || []).some(
                  (tv) =>
                    String(tv.maGV).toUpperCase() === myGV &&
                    tv.vaiTro === "CHU_TICH",
                ) && (
                  <button
                    onClick={() => setChotDiemTarget(detailData)}
                    disabled={chotDiemLoading}
                  >
                    <Lock size={15} />
                    Chốt điểm &amp; Kết luận
                  </button>
                )}
            </>
          }
        >
          {detailLoading && !detailData ? (
            <div className="loading-state">Đang tải chi tiết hội đồng...</div>
          ) : detailData ? (
            <div className="hd-detail-body">
              <div className="hd-detail-summary">
                <div>
                  <span className="hd-hint">Đề tài</span>
                  <div>
                    <strong>#{detailData.maDeTai}</strong>{" "}
                    {detailData.tenDeTai ||
                      topicMap.get(Number(detailData.maDeTai))?.tenDeTai ||
                      ""}
                  </div>
                </div>
                <div>
                  <span className="hd-hint">Lịch họp</span>
                  <div>
                    {formatDateTime(detailData.ngayHop)}
                    {detailData.diaDiem ? ` • ${detailData.diaDiem}` : ""}
                  </div>
                </div>
                <div>
                  <span className="hd-hint">Trạng thái hội đồng</span>
                  <div>
                    <span
                      className={`badge ${
                        (TRANG_THAI_HOI_DONG[detailData.trangThai] || TRANG_THAI_HOI_DONG.NHAP)
                          .cls
                      }`}
                    >
                      {
                        (TRANG_THAI_HOI_DONG[detailData.trangThai] || TRANG_THAI_HOI_DONG.NHAP)
                          .label
                      }
                    </span>
                  </div>
                </div>
                <div>
                  <span className="hd-hint">
                    Kết luận (ngưỡng đạt ≥ {detailData.passScore ?? 5})
                  </span>
                  <div>
                    {detailData.ketLuan ? (
                      <span
                        className={`badge ${
                          detailData.ketLuan === "DAT" ? "success" : "danger"
                        }`}
                      >
                        {detailData.ketLuan === "DAT" ? "ĐẠT" : "CHƯA ĐẠT"} —{" "}
                        {detailData.diemTrungBinh} điểm
                      </span>
                    ) : (
                      <span className="hd-hint">Chưa chốt điểm</span>
                    )}
                  </div>
                </div>
              </div>

              {renderStudentGroupBox(detailData.maDeTai)}

              {detailData.lyDoNgoaiLe && (
                <div className="hd-ai-alert">
                  <AlertTriangle size={16} />
                  <span>
                    <strong>Ngoại lệ cùng khoa (BR-20):</strong>{" "}
                    {detailData.lyDoNgoaiLe}
                  </span>
                </div>
              )}

              <div className="hd-table-wrap">
                <table className="hd-table hd-scoreboard-table">
                  <thead>
                    <tr>
                      <th>Thành viên</th>
                      <th>Vai trò</th>
                      {(detailData.tieuChiTrongSo || DEFAULT_CRITERIA).map((c) => (
                        <th key={c.ma}>
                          {c.ten} ({Math.round(c.trongSo * 100)}%)
                        </th>
                      ))}
                      <th>Điểm TV</th>
                      <th>Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(detailData.chiTietDiemThanhVien || []).map((row) => {
                      const info = gvMap.get(String(row.maGV).toUpperCase());
                      return (
                        <tr key={row.maGV}>
                          <td>
                            <strong>{row.maGV}</strong>
                            {info ? <div className="hd-hint">{info.hoTen}</div> : null}
                          </td>
                          <td>{VAI_TRO_LABEL[row.vaiTro] || row.vaiTro}</td>
                          {(row.chiTiet || []).map((cell) => (
                            <td key={cell.tieuChi} title={cell.nhanXet || ""}>
                              {cell.diem !== null && cell.diem !== undefined
                                ? cell.diem
                                : "—"}
                            </td>
                          ))}
                          <td>
                            <strong>
                              {row.diemThanhVien !== null &&
                              row.diemThanhVien !== undefined
                                ? row.diemThanhVien
                                : "—"}
                            </strong>
                          </td>
                          <td>
                            <span
                              className={`badge ${
                                row.daChamDu ? "success" : "warning"
                              }`}
                            >
                              {row.daChamDu ? "Đã chấm đủ" : "Chưa đủ"}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </Modal>
      </div>

      {/* Xác nhận xóa hội đồng */}
      <ConfirmDialog
        open={!!deleteTarget}
        message={`Bạn có chắc muốn xóa hội đồng "${deleteTarget?.tenHoiDong}" (#${deleteTarget?.maHoiDong ?? deleteTarget?.id})?`}
        loading={deleting}
        onConfirm={handleDeleteCouncil}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Xác nhận Chủ tịch chốt điểm & kết luận (B6) */}
      <ConfirmDialog
        open={!!chotDiemTarget}
        title="Xác nhận chốt điểm & kết luận"
        confirmText="Chốt điểm"
        confirmClassName=""
        message={`Chốt điểm và kết luận nghiệm thu cho hội đồng "${chotDiemTarget?.tenHoiDong}"? Sau khi chốt sẽ không thể sửa điểm, hệ thống tự động tính điểm trung bình, chuyển trạng thái đề tài và phát sự kiện kết quả nghiệm thu (EV-16).`}
        loading={chotDiemLoading}
        onConfirm={handleChotDiem}
        onCancel={() => setChotDiemTarget(null)}
      />
    </div>
  );
}
