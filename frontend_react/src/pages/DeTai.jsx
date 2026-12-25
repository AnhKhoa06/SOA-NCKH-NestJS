import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  Sparkles,
  RefreshCw,
  AlertTriangle,
  Wallet,
  MoreVertical,
} from "lucide-react";
import mammoth from "mammoth";
import { api, auth } from "../api";
import { useToast } from "../components/Toast";
import Modal from "../components/Modal";
import ConfirmDialog from "../components/ConfirmDialog";
import KinhPhiModal, {
  TRANG_THAI_KINH_PHI_MAP,
  fmtVnd,
} from "../components/KinhPhiModal";
import {
  TINH_TRANG_HAN_OPTIONS,
  computePresetTimeline,
  dateInputToIso,
  fmtDate,
  getDeadlineBadge,
  toDateInput,
} from "../utils/deadline";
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
  ngayBatDauThucHien: "",
  hanBaoCaoTienDo: "",
  hanKetThuc: "",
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
  const [filterNamHoc, setFilterNamHoc] = useState("");
  const [filterTrangThai, setFilterTrangThai] = useState("");
  const [filterHan, setFilterHan] = useState("");
  const [loading, setLoading] = useState(true);

  const [nganhList, setNganhList] = useState([]);
  const [dotList, setDotList] = useState([]);
  const [giangVien, setGiangVien] = useState([]);
  const [gvSearch, setGvSearch] = useState("");
  const [myGvName, setMyGvName] = useState("");
  const [mySvNganh, setMySvNganh] = useState("");
  const [approvedTopicIds, setApprovedTopicIds] = useState(() => new Set());
  const [activeReg, setActiveReg] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [editingGvLabel, setEditingGvLabel] = useState("");
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState("");
  const [registerTarget, setRegisterTarget] = useState(null);
  const [actionBusy, setActionBusy] = useState(false);

  const [detailTarget, setDetailTarget] = useState(null);
  const [kinhPhiTarget, setKinhPhiTarget] = useState(null);
  const [svDetailTarget, setSvDetailTarget] = useState(null);
  const [timelinePreset, setTimelinePreset] = useState(null);
  const [budgetByTopic, setBudgetByTopic] = useState({});
  const [actionMenu, setActionMenu] = useState(null); // { item, top, left, openUp }
  const [hoSoList, setHoSoList] = useState([]);
  const [detailStudents, setDetailStudents] = useState([]);
  const [hoSoLoading, setHoSoLoading] = useState(false);
  const [hoSoLoai, setHoSoLoai] = useState("THUYET_MINH");
  const [hoSoFile, setHoSoFile] = useState(null);
  const [hoSoInputKey, setHoSoInputKey] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [openSwipeHoSoId, setOpenSwipeHoSoId] = useState(null);
  const [deletingHoSoId, setDeletingHoSoId] = useState(null);

  const [previewTarget, setPreviewTarget] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [previewHtml, setPreviewHtml] = useState("");

  // D8: Kiểm tra trùng AI (xem trước khi đề xuất, cảnh báo khi QTV duyệt, đồng bộ kho)
  const [syncingAi, setSyncingAi] = useState(false);
  const [formAiLoading, setFormAiLoading] = useState(false);
  const [formAiResult, setFormAiResult] = useState(null);
  const [formAiError, setFormAiError] = useState("");

  const [approveTarget, setApproveTarget] = useState(null);
  const [approveAiLoading, setApproveAiLoading] = useState(false);
  const [approveAiResult, setApproveAiResult] = useState(null);
  const [approveAiError, setApproveAiError] = useState("");
  const [approveMode, setApproveMode] = useState("approve"); // "approve" | "inspect"

  const fetchList = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams({ page: String(page), size: "10" });
      if (q.trim()) params.set("q", q.trim());
      if (filterNganh) params.set("maNganh", filterNganh);
      if (filterNamHoc) params.set("namHoc", filterNamHoc);
      if (role !== "SV" && filterTrangThai) {
        params.set("trangThai", filterTrangThai);
      }
      if (role !== "SV" && filterHan) {
        params.set("tinhTrangHan", filterHan);
      }
      const res = await api.get(`/de-tai?${params}`);
      setList(toList(res));
      setTotalPages(res?.totalPages || 1);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, [page, q, filterNganh, filterNamHoc, filterTrangThai, filterHan, role, toast]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const fetchBudgetSummary = useCallback(() => {
    if (!canManage) return;
    api
      .get("/de-tai/kinh-phi/tong-hop")
      .then((res) => setBudgetByTopic(res?.byDeTai || {}))
      .catch(() => null);
  }, [canManage]);

  useEffect(() => {
    fetchBudgetSummary();
  }, [fetchBudgetSummary]);

  useEffect(() => {
    if (!actionMenu) return;
    const close = () => setActionMenu(null);
    const onKey = (e) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("click", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [actionMenu]);

  const toggleActionMenu = (e, item) => {
    e.stopPropagation();
    if (actionMenu?.item?.maDeTai === item.maDeTai) {
      setActionMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 216;
    const estimatedHeight = 250;
    const openUp = window.innerHeight - rect.bottom < estimatedHeight && rect.top > estimatedHeight;
    const left = Math.max(
      12,
      Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12),
    );
    const top = openUp ? rect.top - 6 : rect.bottom + 6;
    setActionMenu({ item, top, left, openUp });
  };

  useEffect(() => {
    const reqs = [
      api.get("/nganh?size=100").catch(() => []),
      api.get("/dot-de-tai?size=100").catch(() => []),
    ];
    if (isQTV) {
      reqs.push(api.get("/giang-vien?size=100").catch(() => []));
    } else if (role === "GV" && myMaGV) {
      reqs.push(
        api.get(`/giang-vien/${encodeURIComponent(myMaGV)}`).catch(() => null),
      );
    } else if (role === "SV") {
      reqs.push(api.get("/dang-ky?size=100").catch(() => []));
      if (myMaGV) {
        reqs.push(
          api.get(`/sinh-vien/${encodeURIComponent(myMaGV)}`).catch(() => null),
        );
      }
    }

    Promise.all(reqs).then(([nganhRes, dotRes, extraRes, extraRes2]) => {
      setNganhList(toList(nganhRes));
      setDotList(toList(dotRes));
      if (isQTV) {
        setGiangVien(toList(extraRes));
      } else if (role === "GV" && extraRes) {
        setMyGvName(extraRes.hoTen || extraRes.HoTen || "");
      } else if (role === "SV") {
        const dkList = toList(extraRes);
        setApprovedTopicIds(
          new Set(
            dkList
              .filter((dk) => dk.trangThai === "DA_DUYET")
              .map((dk) => Number(dk.maDeTai)),
          ),
        );
        const currentActive = dkList.find(
          (dk) => dk.trangThai === "DA_DUYET" || dk.trangThai === "CHO_DUYET",
        );
        setActiveReg(
          currentActive
            ? {
                maDeTai: Number(currentActive.maDeTai),
                trangThai: currentActive.trangThai,
              }
            : null,
        );
        const svNganh = String(extraRes2?.maNganh || extraRes2?.MaNganh || "")
          .trim()
          .toUpperCase();
        if (svNganh) {
          setMySvNganh(svNganh);
          setFilterNganh((prev) => prev || svNganh);
        }
      }
    });
  }, [isQTV, myMaGV, role]);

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

  const namHocOptions = useMemo(
    () =>
      [...new Set(dotList.map((d) => (d.namHoc || "").trim()).filter(Boolean))]
        .sort()
        .reverse(),
    [dotList],
  );

  const canModifyRow = (item) =>
    isQTV ||
    (role === "GV" &&
      myMaGV &&
      String(item.maGV || "")
        .trim()
        .toUpperCase() === myMaGV);

  const openKinhPhi = (target) => {
    if (!target) return;
    if (target.trangThai === "CHO_DUYET") {
      toast.error(
        "Đề tài đang chờ Quản trị viên duyệt — vui lòng duyệt đề tài trước khi quản lý kinh phí!",
      );
      return;
    }
    if (target.trangThai === "BI_TU_CHOI" || target.trangThai === "DA_HUY") {
      toast.error(
        "Đề tài đã bị từ chối hoặc đã hủy, không thể lập hoặc quản lý kinh phí!",
      );
      return;
    }
    setKinhPhiTarget(target);
  };

  const openAdd = () => {
    const openDot = dotList.find((d) => d.trangThai === "DANG_MO");
    setForm({
      ...EMPTY_FORM,
      maGV: role === "GV" ? myMaGV : "",
      maDot: openDot ? String(openDot.maDot) : "",
      ngayBatDauThucHien: openDot ? toDateInput(openDot.ngayDongDangKy) : "",
      hanBaoCaoTienDo: openDot ? toDateInput(openDot.hanTienDo) : "",
      hanKetThuc: openDot ? toDateInput(openDot.ngayNghiemThu) : "",
    });
    setTimelinePreset(openDot ? "dot" : null);
    setGvSearch("");
    setEditingId(null);
    setEditingGvLabel("");
    setFormAiResult(null);
    setFormAiError("");
    setModalOpen(true);
  };

  const openEdit = (item) => {
    const startStr = toDateInput(item.ngayBatDauThucHien);
    const midStr = toDateInput(item.hanBaoCaoTienDo);
    const endStr = toDateInput(item.hanKetThuc);

    let detectedPreset = null;
    const dot = item.maDot ? dotMap.get(Number(item.maDot)) : null;
    if (
      dot &&
      startStr === toDateInput(dot.ngayDongDangKy) &&
      midStr === toDateInput(dot.hanTienDo) &&
      endStr === toDateInput(dot.ngayNghiemThu)
    ) {
      detectedPreset = "dot";
    } else if (startStr) {
      const p3 = computePresetTimeline(startStr, 3);
      const p4 = computePresetTimeline(startStr, 4);
      if (p3 && p3.hanBaoCaoTienDo === midStr && p3.hanKetThuc === endStr) {
        detectedPreset = "3m";
      } else if (p4 && p4.hanBaoCaoTienDo === midStr && p4.hanKetThuc === endStr) {
        detectedPreset = "4m";
      }
    }

    setForm({
      tenDeTai: item.tenDeTai || "",
      moTa: item.moTa || "",
      tuKhoa: item.tuKhoa || "",
      maGV: item.maGV || "",
      maNganh: item.maNganh || "",
      maDot: item.maDot ? String(item.maDot) : "",
      gpaYeuCau: String(item.gpaYeuCau ?? 0),
      chiTieu: String(item.chiTieu ?? 1),
      ngayBatDauThucHien: startStr,
      hanBaoCaoTienDo: midStr,
      hanKetThuc: endStr,
    });
    setTimelinePreset(detectedPreset);
    setGvSearch("");
    setEditingId(item.maDeTai);
    setEditingGvLabel(item.giangVienHuongDan || "");
    setFormAiResult(null);
    setFormAiError("");
    setModalOpen(true);
  };

  const applyTimelineFromDot = (maDotStr) => {
    const d = dotMap.get(Number(maDotStr));
    if (!d) return;
    setForm((prev) => ({
      ...prev,
      ngayBatDauThucHien: toDateInput(d.ngayDongDangKy),
      hanBaoCaoTienDo: toDateInput(d.hanTienDo),
      hanKetThuc: toDateInput(d.ngayNghiemThu),
    }));
    setTimelinePreset("dot");
  };

  const applyPresetMonths = (months) => {
    const preset = computePresetTimeline(form.ngayBatDauThucHien, months);
    if (!preset) return;
    setForm((prev) => ({ ...prev, ...preset }));
    setTimelinePreset(months === 3 ? "3m" : "4m");
  };

  const handleSyncAiKho = async () => {
    try {
      setSyncingAi(true);
      const res = await api.post("/ai/nap-kho", {
        lamSachTruoc: true,
        napGiangVien: true,
      });
      toast.success(
        `Đã đồng bộ kho AI: ${res.soDeTaiDaNap ?? 0} đề tài, ${res.soGiangVienDaNap ?? 0} giảng viên (${res.thoiGianGiay ?? 0}s)`,
      );
    } catch (e) {
      toast.error(e.message || "Không thể đồng bộ kho AI");
    } finally {
      setSyncingAi(false);
    }
  };

  const handleCheckFormDuplicate = async () => {
    if (!form.tenDeTai.trim() || form.tenDeTai.trim().length < 3) {
      toast.error(
        "Nhập tên đề tài (ít nhất 3 ký tự) trước khi kiểm tra trùng AI",
      );
      return;
    }
    try {
      setFormAiLoading(true);
      setFormAiError("");
      const res = await api.post("/ai/kiem-tra-trung", {
        tenDeTai: form.tenDeTai.trim(),
        moTa: form.moTa || undefined,
        tuKhoa: form.tuKhoa || undefined,
        maDeTai: editingId || undefined,
        maNganh: form.maNganh || undefined,
        luuKetQua: false,
      });
      setFormAiResult(res);
    } catch (e) {
      setFormAiResult(null);
      setFormAiError(
        e.message ||
          "AI Service hiện không phản hồi. Bạn vẫn có thể lưu đề tài bình thường.",
      );
    } finally {
      setFormAiLoading(false);
    }
  };

  const syncTopicMucTrung = async (maDeTai, aiRes) => {
    if (!aiRes?.mucTrung) return;
    const diem =
      aiRes.diemCaoNhat !== undefined && aiRes.diemCaoNhat !== null
        ? Number(aiRes.diemCaoNhat)
        : null;
    try {
      await api.patch(`/de-tai/${maDeTai}/muc-trung`, {
        mucTrung: aiRes.mucTrung,
        diemTuongDongMax: diem,
      });
    } catch {
      // Không chặn giao diện nếu đồng bộ trạng thái phụ gặp lỗi
    }
    setList((prev) =>
      prev.map((row) =>
        Number(row.maDeTai) === Number(maDeTai)
          ? { ...row, mucTrung: aiRes.mucTrung, diemTuongDongMax: diem }
          : row,
      ),
    );
  };

  const openApproveOrInspectAi = async (
    item,
    mode = "approve",
    forceRecheck = false,
  ) => {
    setApproveTarget(item);
    setApproveMode(mode);
    setApproveAiResult(null);
    setApproveAiError("");
    setApproveAiLoading(true);
    try {
      let result = null;
      if (!forceRecheck) {
        try {
          result = await api.get(`/ai/ket-qua-trung/${item.maDeTai}`);
        } catch (err) {
          if (err.status !== 404) throw err;
        }
      }
      if (!result) {
        result = await api.post("/ai/kiem-tra-trung", {
          maDeTai: item.maDeTai,
          tenDeTai: item.tenDeTai,
          moTa: item.moTa || undefined,
          tuKhoa: item.tuKhoa || undefined,
          maNganh: item.maNganh || undefined,
          maGV: item.maGV || undefined,
          trangThai: item.trangThai || "CHO_DUYET",
          luuKetQua: true,
        });
      }
      setApproveAiResult(result);
      await syncTopicMucTrung(item.maDeTai, result);
    } catch (e) {
      setApproveAiError(
        e.message ||
          "AI Service hiện không phản hồi (503). Bạn vẫn có thể tự xem xét và quyết định duyệt hoặc từ chối.",
      );
    } finally {
      setApproveAiLoading(false);
    }
  };

  const renderAiResultCard = (res, errText, isLoading) => {
    if (isLoading) {
      return (
        <div className="ai-box info">
          Đang phân tích độ tương đồng bằng AI (RAG)...
        </div>
      );
    }
    if (errText) {
      return (
        <div className="ai-box warning">
          <div className="ai-box-head">
            <AlertTriangle size={16} />
            <strong>Không thể kiểm tra bằng AI</strong>
          </div>
          <p className="ai-comment">{errText}</p>
        </div>
      );
    }
    if (!res) return null;
    const mt = MUC_TRUNG_MAP[res.mucTrung] || {
      label: res.mucTrung || "Chưa rõ",
      cls: "info",
    };
    const pct = `${(Number(res.diemCaoNhat || 0) * 100).toFixed(1)}%`;
    const matches = res.danhSachTuongDong || [];
    return (
      <div className={`ai-box ${mt.cls}`}>
        <div className="ai-box-head">
          <div className="ai-box-title">
            <Sparkles size={16} />
            <strong>Mức trùng AI: {mt.label}</strong>
            <span className={`badge ${mt.cls}`}>{pct}</span>
          </div>
          {res.nguonNhanXet && (
            <span className="ai-source">
              Nguồn: {res.nguonNhanXet === "LLM" ? "LLM" : "Mẫu phân tích"}
            </span>
          )}
        </div>
        <p className="ai-comment">{res.nhanXet}</p>
        {matches.length > 0 && (
          <div className="ai-match-list">
            <div className="ai-match-heading">
              Top đề tài tương đồng trong kho:
            </div>
            {matches.slice(0, 5).map((m) => (
              <div key={m.maDeTai} className="ai-match-item">
                <span>
                  <strong>#{m.maDeTai}</strong> {m.tenDeTai}
                  {m.maNganh ? ` (${m.maNganh})` : ""}
                </span>
                <span className="ai-match-score">
                  {(Number(m.diem || 0) * 100).toFixed(1)}%
                </span>
              </div>
            ))}
          </div>
        )}
        <div className="ai-disclaimer">
          {res.luuY ||
            "Kết quả kiểm tra trùng lặp từ AI chỉ mang tính tham khảo, không tự động duyệt hay từ chối đề tài (BR-22)."}
        </div>
      </div>
    );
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
        ...(form.ngayBatDauThucHien
          ? {
              ngayBatDauThucHien: dateInputToIso(
                form.ngayBatDauThucHien,
                false,
              ),
            }
          : {}),
        ...(form.hanBaoCaoTienDo
          ? { hanBaoCaoTienDo: dateInputToIso(form.hanBaoCaoTienDo, true) }
          : {}),
        ...(form.hanKetThuc
          ? { hanKetThuc: dateInputToIso(form.hanKetThuc, true) }
          : {}),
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
    setOpenSwipeHoSoId(null);
    setHoSoList([]);
    setDetailStudents([]);
    setHoSoLoading(true);
    try {
      const [detailRes, hoSoRes, groupRes] = await Promise.all([
        api.get(`/de-tai/${item.maDeTai}`).catch(() => item),
        api.get(`/de-tai/${item.maDeTai}/ho-so`).catch(() => []),
        api
          .get(`/dang-ky/nhom-sinh-vien?maDeTai=${item.maDeTai}`)
          .catch(() => ({ byDeTai: {} })),
      ]);
      setDetailTarget(detailRes || item);
      setHoSoList(toList(hoSoRes));
      setDetailStudents(groupRes?.byDeTai?.[String(item.maDeTai)] || []);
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

      const res = await fetch(
        `${API_BASE}/de-tai/${detailTarget.maDeTai}/ho-so`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${auth.getAccess()}` },
          body: fd,
        },
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = Array.isArray(data?.message)
          ? data.message.join(", ")
          : data?.message || `Lỗi ${res.status}`;
        throw new Error(msg);
      }
      toast.success(`Đã nộp phiên bản ${data.phienBan} thành công`);
      setHoSoFile(null);
      setHoSoInputKey((k) => k + 1);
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

  const canDeleteHoSoItem = (hoSo) => {
    if (!detailTarget || !hoSo) return false;
    if (isQTV) return true;
    const nguoiNop = String(hoSo.nguoiNop || "")
      .trim()
      .toUpperCase();
    const maGvDeTai = String(detailTarget.maGV || "")
      .trim()
      .toUpperCase();
    if (role === "GV") {
      return Boolean(myMaGV) && (myMaGV === maGvDeTai || myMaGV === nguoiNop);
    }
    if (role === "SV") {
      return Boolean(myMaGV) && myMaGV === nguoiNop;
    }
    return false;
  };

  const handleDeleteHoSo = async (hoSo) => {
    if (!detailTarget || !hoSo) return;
    try {
      setDeletingHoSoId(hoSo.maHoSo);
      await api.delete(`/de-tai/${detailTarget.maDeTai}/ho-so/${hoSo.maHoSo}`);
      toast.success("Đã xóa tệp hồ sơ thành công");
      setOpenSwipeHoSoId(null);
      setHoSoList((prev) => prev.filter((item) => item.maHoSo !== hoSo.maHoSo));
    } catch (e) {
      toast.error(e.message || "Không thể xóa hồ sơ");
    } finally {
      setDeletingHoSoId(null);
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
        throw new Error(
          errData?.message || `Không thể tải tệp (${res.status})`,
        );
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      setPreviewUrl(url);

      const lowerName = (hoSo.tenTep || "").toLowerCase();
      if (lowerName.endsWith(".docx")) {
        const arrayBuffer = await blob.arrayBuffer();
        const result = await mammoth.convertToHtml({ arrayBuffer });
        setPreviewHtml(
          result.value ||
            "<p>Tài liệu trống hoặc không có nội dung văn bản.</p>",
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
          <div className="dt-header-actions">
            {isQTV && (
              <button
                type="button"
                className="btn-secondary"
                onClick={handleSyncAiKho}
                disabled={syncingAi}
                title="Đồng bộ toàn bộ đề tài và hồ sơ giảng viên vào kho vector Chroma (POST /ai/nap-kho)"
              >
                <RefreshCw size={16} className={syncingAi ? "dt-spin" : ""} />
                {syncingAi ? "Đang đồng bộ AI..." : "Đồng bộ kho AI"}
              </button>
            )}
            <button onClick={openAdd}>
              <Plus size={18} />
              Đề xuất đề tài
            </button>
          </div>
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
        <select
          value={filterNamHoc}
          onChange={(e) => {
            setPage(1);
            setFilterNamHoc(e.target.value);
          }}
        >
          <option value="">Tất cả năm học</option>
          {namHocOptions.map((nh) => (
            <option key={nh} value={nh}>
              Năm học {nh}
            </option>
          ))}
        </select>
        {role !== "SV" && (
          <>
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
            <select
              value={filterHan}
              onChange={(e) => {
                setPage(1);
                setFilterHan(e.target.value);
              }}
            >
              {TINH_TRANG_HAN_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </>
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
                  <th>Ngành / Năm học</th>
                  <th>Giảng viên</th>
                  <th>GPA / Chỉ tiêu</th>
                  {canManage && <th>Trùng AI</th>}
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
                      <td className="dt-col-wrap">
                        <strong>{item.maNganh || "—"}</strong>
                        {(item.namHoc || dotInfo?.namHoc) && (
                          <div>
                            <span className="dt-year-tag">
                              {item.namHoc || dotInfo?.namHoc}
                            </span>
                          </div>
                        )}
                        <div>
                          <small>
                            {item.tenDot ||
                              (dotInfo
                                ? dotInfo.tenDot
                                : item.maDot
                                  ? `Đợt ${item.maDot}`
                                  : "—")}
                          </small>
                        </div>
                      </td>
                      <td className="dt-col-wrap">
                        {item.giangVienHuongDan || "—"}
                        {item.maGV && (
                          <div>
                            <small>{item.maGV}</small>
                          </div>
                        )}
                      </td>
                      <td className="dt-col-wrap">
                        GPA ≥ {item.gpaYeuCau ?? 0}
                        <div>
                          <small>
                            Duyệt {item.soDaDuyet ?? 0}/{item.chiTieu ?? 1}{" "}
                            (còn {conLai})
                          </small>
                        </div>
                      </td>
                      {canManage && (
                        <td className="dt-nowrap">
                          {item.mucTrung === "CHUA_KIEM_TRA" ||
                          !item.mucTrung ? (
                            <button
                              type="button"
                              className="btn-secondary dt-ai-trigger-btn"
                              title="Bấm để chạy kiểm tra trùng lặp bằng AI (RAG)"
                              onClick={() =>
                                openApproveOrInspectAi(item, "inspect", true)
                              }
                            >
                              <Sparkles size={13} />
                              Kiểm tra AI
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="dt-badge-btn"
                              title="Bấm để xem chi tiết kết quả kiểm tra trùng AI"
                              onClick={() =>
                                openApproveOrInspectAi(item, "inspect")
                              }
                            >
                              <span className={`badge ${mt.cls}`}>
                                {mt.label}
                                {item.diemTuongDongMax != null
                                  ? ` (${Math.round(Number(item.diemTuongDongMax) * 100)}%)`
                                  : ""}
                              </span>
                            </button>
                          )}
                        </td>
                      )}
                      <td className="dt-col-status">
                        <div className="dt-status-stack">
                          <span className={`badge ${tt.cls}`}>{tt.label}</span>
                          {(() => {
                            const dl = getDeadlineBadge(item);
                            return dl ? (
                              <span
                                className={`badge ${dl.cls}`}
                                title={
                                  item.hanKetThuc
                                    ? `Bắt đầu: ${fmtDate(item.ngayBatDauThucHien)} • Hạn nghiệm thu: ${fmtDate(item.hanKetThuc)}`
                                    : ""
                                }
                              >
                                {dl.label}
                              </span>
                            ) : null;
                          })()}
                          {role === "SV" ? (
                            <div className="dt-sv-timeline-mini">
                              {(item.ngayMoDangKy || item.ngayDongDangKy) && (
                                <span>
                                  Mở ĐK: {fmtDate(item.ngayMoDangKy)} –{" "}
                                  {fmtDate(item.ngayDongDangKy)}
                                </span>
                              )}
                              {(item.ngayBatDauThucHien || item.hanKetThuc) && (
                                <span>
                                  Thực hiện: {fmtDate(item.ngayBatDauThucHien)}{" "}
                                  → {fmtDate(item.hanKetThuc)}
                                </span>
                              )}
                              {item.hanBaoCaoTienDo && (
                                <span>
                                  Báo cáo tiến độ:{" "}
                                  {fmtDate(item.hanBaoCaoTienDo)}
                                </span>
                              )}
                            </div>
                          ) : (
                            item.hanKetThuc && (
                              <small style={{ color: "#64748b", fontSize: 11 }}>
                                Hạn: {fmtDate(item.hanKetThuc)}
                              </small>
                            )
                          )}
                          {canManage && budgetByTopic[String(item.maDeTai)] && (
                            <small className="dt-kp-line">
                              KP:{" "}
                              {fmtVnd(
                                budgetByTopic[String(item.maDeTai)].tongDuToan,
                              )}{" "}
                              (
                              {TRANG_THAI_KINH_PHI_MAP[
                                budgetByTopic[String(item.maDeTai)].trangThai
                              ]?.label ||
                                budgetByTopic[String(item.maDeTai)].trangThai}
                              )
                            </small>
                          )}
                        </div>
                        {item.trangThai === "BI_TU_CHOI" && item.lyDoTuChoi && (
                          <div className="dt-reject-reason">
                            <small>{item.lyDoTuChoi}</small>
                          </div>
                        )}
                      </td>
                      <td className="dt-col-actions">
                        <div className="dt-actions-inline">
                          {canSeeHoSo && (
                            <button
                              className="btn-secondary dt-compact-btn"
                              onClick={() => openDetailAndHoSo(item)}
                            >
                              <FolderOpen size={14} />
                              Hồ sơ
                            </button>
                          )}

                          {role === "SV" && !canSeeHoSo && (
                            <button
                              type="button"
                              className="btn-secondary dt-compact-btn"
                              title="Xem mô tả và lộ trình chi tiết đề tài"
                              onClick={() => setSvDetailTarget(item)}
                            >
                              <Eye size={14} />
                              Chi tiết
                            </button>
                          )}

                          {role === "SV" &&
                            approvedTopicIds.has(Number(item.maDeTai)) && (
                              <button
                                className="btn-secondary dt-icon-btn"
                                title="Xem dự toán kinh phí đề tài"
                                aria-label="Kinh phí đề tài"
                                onClick={() => openKinhPhi(item)}
                              >
                                <Wallet size={14} />
                              </button>
                            )}

                          {role === "SV" &&
                            item.trangThai === "DANG_MO" &&
                            (activeReg &&
                            Number(activeReg.maDeTai) ===
                              Number(item.maDeTai) ? (
                              <span
                                className={`badge ${
                                  activeReg.trangThai === "DA_DUYET"
                                    ? "success"
                                    : "warning"
                                }`}
                              >
                                {activeReg.trangThai === "DA_DUYET"
                                  ? "Đã được duyệt"
                                  : "Đang chờ duyệt"}
                              </span>
                            ) : activeReg ? null : conLai > 0 ? (
                              mySvNganh &&
                              item.maNganh &&
                              String(item.maNganh).trim().toUpperCase() !==
                                mySvNganh ? (
                                <span
                                  className="badge info"
                                  title="Đề tài thuộc ngành khác (BR-02)"
                                >
                                  Khác ngành
                                </span>
                              ) : (
                                <button
                                  className="btn-edit dt-compact-btn"
                                  onClick={() => setRegisterTarget(item)}
                                >
                                  <ClipboardCheck size={14} />
                                  Đăng ký
                                </button>
                              )
                            ) : null)}

                          {(canModifyRow(item) || isQTV) && (
                            <button
                              type="button"
                              className={`btn-secondary dt-more-btn ${
                                actionMenu?.item?.maDeTai === item.maDeTai
                                  ? "is-active"
                                  : ""
                              }`}
                              title="Thao tác khác (Kinh phí, Duyệt, Sửa, Xóa...)"
                              aria-label="Mở menu thao tác"
                              onClick={(e) => toggleActionMenu(e, item)}
                            >
                              <MoreVertical size={15} />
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
        <div className="ai-check-row">
          <button
            type="button"
            className="btn-secondary"
            onClick={handleCheckFormDuplicate}
            disabled={formAiLoading}
          >
            <Sparkles size={15} />
            {formAiLoading
              ? "Đang kiểm tra trùng..."
              : "Kiểm tra trùng AI (xem trước)"}
          </button>
          <span className="dt-hint">
            So khớp ý nghĩa với kho đề tài cũ bằng RAG trước khi nộp.
          </span>
        </div>
        {renderAiResultCard(formAiResult, formAiError, formAiLoading)}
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
              onChange={(e) => {
                const nextDot = e.target.value;
                const d = dotMap.get(Number(nextDot));
                if (d && !editingId) setTimelinePreset("dot");
                setForm((prev) => ({
                  ...prev,
                  maDot: nextDot,
                  ...(d && !editingId
                    ? {
                        ngayBatDauThucHien: toDateInput(d.ngayDongDangKy),
                        hanBaoCaoTienDo: toDateInput(d.hanTienDo),
                        hanKetThuc: toDateInput(d.ngayNghiemThu),
                      }
                    : {}),
                }));
              }}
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
        <div
          style={{
            marginBottom: 14,
            padding: 12,
            borderRadius: 10,
            background: "#f8fafc",
            border: "1px solid #e2e8f0",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 8,
              marginBottom: 10,
            }}
          >
            <strong style={{ fontSize: 13, color: "#0f172a" }}>
              Lộ trình thực hiện đề tài (chuẩn 3–4 tháng)
            </strong>
            <div className="dt-preset-group">
              {form.maDot && (
                <button
                  type="button"
                  className={`dt-preset-btn ${timelinePreset === "dot" ? "is-active" : ""}`}
                  aria-pressed={timelinePreset === "dot"}
                  onClick={() => applyTimelineFromDot(form.maDot)}
                >
                  {timelinePreset === "dot" && <Check size={13} />}
                  Theo đợt
                </button>
              )}
              <button
                type="button"
                className={`dt-preset-btn ${timelinePreset === "3m" ? "is-active" : ""}`}
                aria-pressed={timelinePreset === "3m"}
                onClick={() => applyPresetMonths(3)}
              >
                {timelinePreset === "3m" && <Check size={13} />}
                Chuẩn 3 tháng
              </button>
              <button
                type="button"
                className={`dt-preset-btn ${timelinePreset === "4m" ? "is-active" : ""}`}
                aria-pressed={timelinePreset === "4m"}
                onClick={() => applyPresetMonths(4)}
              >
                {timelinePreset === "4m" && <Check size={13} />}
                Chuẩn 4 tháng
              </button>
            </div>
          </div>
          <div className="dt-grid-3">
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>Bắt đầu thực hiện</label>
              <input
                type="date"
                value={form.ngayBatDauThucHien}
                onChange={(e) => {
                  setTimelinePreset(null);
                  setForm({ ...form, ngayBatDauThucHien: e.target.value });
                }}
              />
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>Hạn báo cáo tiến độ</label>
              <input
                type="date"
                value={form.hanBaoCaoTienDo}
                onChange={(e) => {
                  setTimelinePreset(null);
                  setForm({ ...form, hanBaoCaoTienDo: e.target.value });
                }}
              />
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>Hạn nghiệm thu/KT</label>
              <input
                type="date"
                value={form.hanKetThuc}
                onChange={(e) => {
                  setTimelinePreset(null);
                  setForm({ ...form, hanKetThuc: e.target.value });
                }}
              />
            </div>
          </div>
          <small className="dt-hint">
            Để trống hệ thống sẽ tự kế thừa từ mốc của Đợt đề tài đã chọn.
          </small>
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
              {form.maGV &&
                !filteredGv.some(
                  (g) =>
                    String(g.maGV || "").toUpperCase() ===
                    String(form.maGV || "").toUpperCase(),
                ) && (
                  <option value={form.maGV}>
                    {form.maGV}
                    {editingGvLabel ? ` – ${editingGvLabel}` : ""} (Chưa kích hoạt / Ngoài bộ lọc)
                  </option>
                )}
              {filteredGv.map((g) => (
                <option key={g.maGV} value={g.maGV}>
                  {g.maGV} – {g.hoTen} – {g.maKhoa}
                </option>
              ))}
            </select>
          </div>
        )}
      </Modal>

      {/* Modal cảnh báo trùng AI & duyệt đề tài (D8) */}
      <Modal
        open={!!approveTarget}
        title={
          approveMode === "approve"
            ? `Cảnh báo trùng AI & Duyệt đề tài #${approveTarget?.maDeTai || ""}`
            : `Phân tích trùng lặp AI — Đề tài #${approveTarget?.maDeTai || ""}`
        }
        onClose={() => setApproveTarget(null)}
        footer={
          approveMode === "approve" ? (
            <>
              <button
                className="btn-secondary"
                onClick={() => setApproveTarget(null)}
                disabled={actionBusy}
              >
                Đóng
              </button>
              <button
                className="btn-delete-solid"
                disabled={actionBusy}
                onClick={() => {
                  const t = approveTarget;
                  setApproveTarget(null);
                  setRejectTarget(t);
                  setRejectReason("");
                }}
              >
                <X size={15} />
                Từ chối
              </button>
              <button
                disabled={actionBusy}
                onClick={() =>
                  runAction(
                    () => api.patch(`/de-tai/${approveTarget.maDeTai}/duyet`),
                    "Đã duyệt đề tài",
                    () => setApproveTarget(null),
                  )
                }
              >
                <Check size={15} />
                {actionBusy ? "Đang duyệt..." : "Xác nhận duyệt"}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn-secondary"
                disabled={approveAiLoading}
                onClick={() =>
                  approveTarget &&
                  openApproveOrInspectAi(approveTarget, "inspect", true)
                }
              >
                <RefreshCw
                  size={14}
                  className={approveAiLoading ? "dt-spin" : ""}
                />
                Kiểm tra lại
              </button>
              <button
                className="btn-secondary"
                onClick={() => setApproveTarget(null)}
              >
                Đóng
              </button>
            </>
          )
        }
      >
        {approveTarget && (
          <>
            <div className="dt-detail-box">
              <div>
                <strong>Tên đề tài:</strong> {approveTarget.tenDeTai}
              </div>
              <div>
                <strong>Giảng viên:</strong>{" "}
                {approveTarget.giangVienHuongDan || approveTarget.maGV || "—"} |{" "}
                <strong>Ngành:</strong> {approveTarget.maNganh || "—"}
              </div>
              {approveTarget.moTa && (
                <div>
                  <strong>Mô tả:</strong> {approveTarget.moTa}
                </div>
              )}
              {approveTarget.tuKhoa && (
                <div>
                  <strong>Từ khóa:</strong> {approveTarget.tuKhoa}
                </div>
              )}
            </div>
            {renderAiResultCard(
              approveAiResult,
              approveAiError,
              approveAiLoading,
            )}
          </>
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
              {(detailTarget.ngayBatDauThucHien || detailTarget.hanKetThuc) && (
                <div>
                  <strong>Lộ trình thực hiện:</strong> Bắt đầu{" "}
                  {fmtDate(detailTarget.ngayBatDauThucHien)} → Tiến độ{" "}
                  {fmtDate(detailTarget.hanBaoCaoTienDo)} → Hạn nghiệm thu{" "}
                  <strong>{fmtDate(detailTarget.hanKetThuc)}</strong>
                  {detailTarget.soThangThucHien
                    ? ` (~${detailTarget.soThangThucHien} tháng)`
                    : ""}
                  {(() => {
                    const dl = getDeadlineBadge(detailTarget);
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
              <div>
                <strong>
                  Nhóm sinh viên thực hiện ({detailStudents.length}):
                </strong>
                {detailStudents.length === 0 ? (
                  <span style={{ color: "#64748b", marginLeft: 6 }}>
                    Chưa có sinh viên được duyệt
                  </span>
                ) : (
                  <div className="dt-group-list">
                    {[...detailStudents]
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
              {canManage && (
                <div>
                  <strong>Mức trùng AI:</strong>{" "}
                  {MUC_TRUNG_MAP[detailTarget.mucTrung]?.label ||
                    detailTarget.mucTrung}
                  {detailTarget.diemTuongDongMax != null &&
                    ` (${Math.round(Number(detailTarget.diemTuongDongMax) * 100)}%)`}
                </div>
              )}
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
                      key={hoSoInputKey}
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
              <div className="dt-hoso-list-head">
                <strong>Các phiên bản đã nộp</strong>
                {hoSoList.some((h) => canDeleteHoSoItem(h)) && (
                  <span className="dt-hoso-swipe-hint">
                    Giữ chuột kéo sang trái để xóa
                  </span>
                )}
              </div>
              {hoSoLoading ? (
                <div className="loading-state">Đang tải hồ sơ...</div>
              ) : hoSoList.length === 0 ? (
                <div className="empty-state">Chưa có hồ sơ nào.</div>
              ) : (
                hoSoList.map((h) => (
                  <SwipeableHoSoItem
                    key={h.maHoSo}
                    hoSo={h}
                    canDelete={canDeleteHoSoItem(h)}
                    isOpen={openSwipeHoSoId === h.maHoSo}
                    deleting={deletingHoSoId === h.maHoSo}
                    onOpenChange={setOpenSwipeHoSoId}
                    onPreview={openPreview}
                    onDelete={handleDeleteHoSo}
                  />
                ))
              )}
            </div>
          </>
        )}
      </Modal>

      {/* Menu thao tác nổi (Cách 1 — chuẩn SaaS) */}
      {actionMenu?.item && (
        <div
          className={`dt-dropdown-menu ${actionMenu.openUp ? "open-up" : ""}`}
          style={{
            top: actionMenu.top,
            left: actionMenu.left,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className={`dt-dropdown-item ${
              ["CHO_DUYET", "BI_TU_CHOI", "DA_HUY"].includes(
                actionMenu.item.trangThai,
              )
                ? "is-locked"
                : ""
            }`}
            title={
              actionMenu.item.trangThai === "CHO_DUYET"
                ? "Cần Quản trị viên duyệt đề tài trước khi quản lý kinh phí"
                : undefined
            }
            onClick={() => {
              const target = actionMenu.item;
              setActionMenu(null);
              openKinhPhi(target);
            }}
          >
            <Wallet
              size={15}
              color={
                ["CHO_DUYET", "BI_TU_CHOI", "DA_HUY"].includes(
                  actionMenu.item.trangThai,
                )
                  ? "#94a3b8"
                  : "#0369a1"
              }
            />
            <span>Kinh phí đề tài</span>
          </button>

          {isQTV && actionMenu.item.trangThai === "CHO_DUYET" && (
            <>
              <button
                type="button"
                className="dt-dropdown-item success"
                onClick={() => {
                  const target = actionMenu.item;
                  setActionMenu(null);
                  openApproveOrInspectAi(target, "approve");
                }}
              >
                <Check size={15} />
                <span>Duyệt đề tài</span>
              </button>
              <button
                type="button"
                className="dt-dropdown-item danger"
                onClick={() => {
                  const target = actionMenu.item;
                  setActionMenu(null);
                  setRejectTarget(target);
                  setRejectReason("");
                }}
              >
                <X size={15} />
                <span>Từ chối đề tài</span>
              </button>
            </>
          )}

          {isQTV && actionMenu.item.trangThai === "DANG_MO" && (
            <button
              type="button"
              className="dt-dropdown-item"
              onClick={() => {
                const target = actionMenu.item;
                setActionMenu(null);
                runAction(
                  () => api.patch(`/de-tai/${target.maDeTai}/dong`),
                  "Đã đóng đề tài",
                );
              }}
            >
              <Lock size={15} />
              <span>Đóng đăng ký</span>
            </button>
          )}

          {isQTV && actionMenu.item.trangThai === "DA_DONG" && (
            <>
              <button
                type="button"
                className="dt-dropdown-item"
                onClick={() => {
                  const target = actionMenu.item;
                  setActionMenu(null);
                  runAction(
                    () => api.patch(`/de-tai/${target.maDeTai}/mo`),
                    "Đã mở lại đề tài",
                  );
                }}
              >
                <Unlock size={15} />
                <span>Mở lại đăng ký</span>
              </button>
              <button
                type="button"
                className="dt-dropdown-item primary"
                onClick={() => {
                  const target = actionMenu.item;
                  setActionMenu(null);
                  runAction(
                    () =>
                      api.patch(`/de-tai/${target.maDeTai}/trang-thai`, {
                        trangThai: "DANG_THUC_HIEN",
                      }),
                    "Đã chuyển sang Đang thực hiện",
                  );
                }}
              >
                <Play size={15} />
                <span>Bắt đầu thực hiện</span>
              </button>
            </>
          )}

          {canModifyRow(actionMenu.item) &&
            actionMenu.item.trangThai === "DANG_THUC_HIEN" && (
              <button
                type="button"
                className="dt-dropdown-item primary"
                onClick={() => {
                  const target = actionMenu.item;
                  setActionMenu(null);
                  runAction(
                    () =>
                      api.patch(`/de-tai/${target.maDeTai}/trang-thai`, {
                        trangThai: "CHO_NGHIEM_THU",
                      }),
                    "Đã chuyển sang Chờ nghiệm thu",
                  );
                }}
              >
                <Send size={15} />
                <span>Đề nghị nghiệm thu</span>
              </button>
            )}

          {canModifyRow(actionMenu.item) && (
            <>
              <div className="dt-dropdown-divider" />
              <button
                type="button"
                className="dt-dropdown-item"
                onClick={() => {
                  const target = actionMenu.item;
                  setActionMenu(null);
                  openEdit(target);
                }}
              >
                <Pencil size={15} color="#2563eb" />
                <span>Sửa đề tài</span>
              </button>
              <button
                type="button"
                className="dt-dropdown-item danger"
                onClick={() => {
                  const target = actionMenu.item;
                  setActionMenu(null);
                  setDeleteTarget(target);
                }}
              >
                <Trash2 size={15} />
                <span>Xóa đề tài</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Modal chi tiết & lộ trình đề tài cho Sinh viên trước khi đăng ký */}
      <Modal
        open={!!svDetailTarget}
        title={
          svDetailTarget
            ? `Chi tiết đề tài #${svDetailTarget.maDeTai}`
            : "Chi tiết đề tài"
        }
        onClose={() => setSvDetailTarget(null)}
        footer={(() => {
          if (!svDetailTarget) return null;
          const conLaiDetail = Math.max(
            0,
            (svDetailTarget.chiTieu ?? 1) - (svDetailTarget.soDaDuyet ?? 0),
          );
          const sameMajor =
            !mySvNganh ||
            !svDetailTarget.maNganh ||
            String(svDetailTarget.maNganh).trim().toUpperCase() === mySvNganh;
          const canRegisterNow =
            role === "SV" &&
            svDetailTarget.trangThai === "DANG_MO" &&
            !activeReg &&
            conLaiDetail > 0 &&
            sameMajor;
          return (
            <>
              <button
                className="btn-secondary"
                onClick={() => setSvDetailTarget(null)}
              >
                Đóng
              </button>
              {canRegisterNow && (
                <button
                  onClick={() => {
                    const target = svDetailTarget;
                    setSvDetailTarget(null);
                    setRegisterTarget(target);
                  }}
                >
                  <ClipboardCheck size={15} />
                  Đăng ký đề tài này
                </button>
              )}
            </>
          );
        })()}
      >
        {svDetailTarget && (
          <div>
            <div className="dt-detail-box">
              <div>
                <strong>Tên đề tài:</strong> {svDetailTarget.tenDeTai}
              </div>
              <div>
                <strong>Giảng viên hướng dẫn:</strong>{" "}
                {svDetailTarget.giangVienHuongDan || "—"}
                {svDetailTarget.maGV ? ` (${svDetailTarget.maGV})` : ""}
              </div>
              <div>
                <strong>Ngành:</strong> {svDetailTarget.maNganh || "—"}
                {(svDetailTarget.namHoc ||
                  dotMap.get(svDetailTarget.maDot)?.namHoc) && (
                  <>
                    {" "}
                    &nbsp;|&nbsp; <strong>Năm học:</strong>{" "}
                    {svDetailTarget.namHoc ||
                      dotMap.get(svDetailTarget.maDot)?.namHoc}
                  </>
                )}{" "}
                &nbsp;|&nbsp;{" "}
                <strong>Yêu cầu:</strong> GPA ≥ {svDetailTarget.gpaYeuCau ?? 0}{" "}
                &nbsp;|&nbsp; <strong>Chỉ tiêu:</strong>{" "}
                {svDetailTarget.soDaDuyet ?? 0}/{svDetailTarget.chiTieu ?? 1}{" "}
                (còn{" "}
                {Math.max(
                  0,
                  (svDetailTarget.chiTieu ?? 1) -
                    (svDetailTarget.soDaDuyet ?? 0),
                )}{" "}
                chỗ)
              </div>
              {svDetailTarget.tuKhoa && (
                <div>
                  <strong>Từ khóa:</strong> {svDetailTarget.tuKhoa}
                </div>
              )}
              <div>
                <strong>Mô tả:</strong>{" "}
                {svDetailTarget.moTa || "Chưa có mô tả chi tiết."}
              </div>
            </div>

            <div className="dt-sv-roadmap">
              <div className="dt-sv-roadmap-head">
                <strong>Lộ trình thực hiện đề tài</strong>
                {svDetailTarget.soThangThucHien != null && (
                  <span className="badge info">
                    Khoảng {svDetailTarget.soThangThucHien} tháng
                  </span>
                )}
              </div>
              <div className="dt-sv-roadmap-grid">
                <div className="dt-sv-milestone">
                  <span className="dt-sv-milestone-label">
                    1. Thời gian mở đăng ký
                  </span>
                  <strong className="dt-sv-milestone-val">
                    {svDetailTarget.ngayMoDangKy || svDetailTarget.ngayDongDangKy
                      ? `${fmtDate(svDetailTarget.ngayMoDangKy)} – ${fmtDate(svDetailTarget.ngayDongDangKy)}`
                      : "Theo thông báo đợt"}
                  </strong>
                </div>
                <div className="dt-sv-milestone">
                  <span className="dt-sv-milestone-label">
                    2. Bắt đầu thực hiện
                  </span>
                  <strong className="dt-sv-milestone-val">
                    {fmtDate(svDetailTarget.ngayBatDauThucHien)}
                  </strong>
                </div>
                <div className="dt-sv-milestone">
                  <span className="dt-sv-milestone-label">
                    3. Hạn báo cáo tiến độ
                  </span>
                  <strong className="dt-sv-milestone-val">
                    {fmtDate(svDetailTarget.hanBaoCaoTienDo)}
                  </strong>
                </div>
                <div className="dt-sv-milestone">
                  <span className="dt-sv-milestone-label">
                    4. Hạn nghiệm thu / kết thúc
                  </span>
                  <strong className="dt-sv-milestone-val">
                    {fmtDate(svDetailTarget.hanKetThuc)}
                  </strong>
                  {(() => {
                    const dl = getDeadlineBadge(svDetailTarget);
                    return dl ? (
                      <span
                        className={`badge ${dl.cls}`}
                        style={{ marginTop: 4, alignSelf: "flex-start" }}
                      >
                        {dl.label}
                      </span>
                    ) : null;
                  })()}
                </div>
              </div>
              {svDetailTarget.hanTongKet && (
                <div className="dt-hint" style={{ marginTop: 8 }}>
                  Hạn nộp báo cáo tổng kết (theo đợt):{" "}
                  <strong>{fmtDate(svDetailTarget.hanTongKet)}</strong>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Modal kinh phí đề tài (Đợt 2) */}
      <KinhPhiModal
        maDeTai={kinhPhiTarget?.maDeTai}
        fallbackTenDeTai={kinhPhiTarget?.tenDeTai}
        onClose={() => setKinhPhiTarget(null)}
        onSaved={() => fetchBudgetSummary()}
      />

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
            () => {
              setActiveReg({
                maDeTai: Number(registerTarget.maDeTai),
                trangThai: "CHO_DUYET",
              });
              setRegisterTarget(null);
            },
          )
        }
        onCancel={() => setRegisterTarget(null)}
      />
    </div>
  );
}
