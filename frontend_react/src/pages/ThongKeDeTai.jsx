import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Filter,
  RefreshCw,
  Wallet,
} from "lucide-react";
import { api, auth } from "../api";
import { useToast } from "../components/Toast";
import {
  TINH_TRANG_HAN_OPTIONS,
  fmtDate,
  getDeadlineBadge,
} from "../utils/deadline";
import { TRANG_THAI_KINH_PHI_MAP, fmtVnd } from "../components/KinhPhiModal";

const TRANG_THAI_MAP = {
  CHO_DUYET: { label: "Chờ duyệt", color: "#f59e0b", bg: "#fef3c7" },
  DANG_MO: { label: "Đang mở", color: "#10b981", bg: "#d1fae5" },
  DA_DONG: { label: "Đã đóng", color: "#64748b", bg: "#f1f5f9" },
  DANG_THUC_HIEN: { label: "Đang làm", color: "#3b82f6", bg: "#dbeafe" },
  CHO_NGHIEM_THU: { label: "Chờ nghiệm thu", color: "#8b5cf6", bg: "#ede9fe" },
  DA_NGHIEM_THU: { label: "Đã nghiệm thu", color: "#059669", bg: "#ecfdf5" },
  BI_TU_CHOI: { label: "Từ chối", color: "#dc2626", bg: "#fee2e2" },
  DA_HUY: { label: "Đã hủy", color: "#ef4444", bg: "#fee2e2" },
};

function ThongKeDeTai() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const user = auth.getUser() || {};
  const isQtv = user.role === "QTV";

  const [loading, setLoading] = useState(true);
  const [nganhList, setNganhList] = useState([]);
  const [namHocList, setNamHocList] = useState([]);
  const [data, setData] = useState({
    data: [],
    total: 0,
    page: 1,
    size: 15,
    totalPages: 1,
    tongChiTieu: 0,
    tongDaDuyet: 0,
    tyLeLapDayTrungBinh: 0,
    soDeTaiChuaCoSinhVien: 0,
    soDeTaiHoanThanh: 0,
    soDeTaiQuaHan: 0,
    soDeTaiSapDenHan: 0,
    soDeTaiDungHan: 0,
    tongKinhPhiDuToan: 0,
    tongKinhPhiDaCap: 0,
    thongKeTheoNganh: [],
    thongKeTheoGiangVien: [],
  });

  const [filter, setFilter] = useState(() => ({
    maNganh: searchParams.get("maNganh") || "",
    namHoc: searchParams.get("namHoc") || "",
    maGV: searchParams.get("maGV") || "",
    trangThai: searchParams.get("trangThai") || "",
    tinhTrangHan: searchParams.get("tinhTrangHan") || "",
    page: 1,
  }));

  useEffect(() => {
    Promise.all([
      api.get("/nganh?size=100").catch(() => []),
      api.get("/dot-de-tai?size=100").catch(() => []),
    ]).then(([nganhRes, dotRes]) => {
      setNganhList(Array.isArray(nganhRes) ? nganhRes : nganhRes?.data || []);
      const dots = Array.isArray(dotRes) ? dotRes : dotRes?.data || [];
      const years = [
        ...new Set(dots.map((d) => (d.namHoc || "").trim()).filter(Boolean)),
      ]
        .sort()
        .reverse();
      setNamHocList(years);
    });
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(filter.page),
        size: "15",
      });
      if (filter.maNganh) params.set("maNganh", filter.maNganh);
      if (filter.namHoc) params.set("namHoc", filter.namHoc);
      if (filter.maGV && isQtv) params.set("maGV", filter.maGV);
      if (filter.trangThai) params.set("trangThai", filter.trangThai);
      if (filter.tinhTrangHan) params.set("tinhTrangHan", filter.tinhTrangHan);

      const res = await api.get(`/bao-cao/de-tai?${params}`);
      setData(res);
    } catch (err) {
      toast.error(err.message || "Không thể tải dữ liệu thống kê đề tài");
    } finally {
      setLoading(false);
    }
  }, [filter, isQtv]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectHanFilter = (val) => {
    const next = filter.tinhTrangHan === val ? "" : val;
    setFilter((f) => ({ ...f, tinhTrangHan: next, page: 1 }));
    if (next) setSearchParams({ tinhTrangHan: next });
    else setSearchParams({});
  };

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleExportCsv = async () => {
    try {
      toast.info("Đang tạo file xuất...");
      const params = new URLSearchParams({ loai: "de-tai", dinhDang: "json" });
      if (filter.maNganh) params.set("maNganh", filter.maNganh);
      if (filter.namHoc) params.set("namHoc", filter.namHoc);
      if (filter.maGV && isQtv) params.set("maGV", filter.maGV);
      if (filter.trangThai) params.set("trangThai", filter.trangThai);
      if (filter.tinhTrangHan) params.set("tinhTrangHan", filter.tinhTrangHan);
      const res = await api.get(`/bao-cao/xuat?${params}`);

      if (res?.data && res.data.length > 0) {
        const HAN_LABEL = {
          DA_HOAN_THANH: "Đã hoàn thành",
          DUNG_HAN: "Đúng hạn",
          SAP_DEN_HAN: "Sắp đến hạn",
          QUA_HAN: "Quá hạn",
          CHUA_CO_HAN: "Chưa có hạn",
        };
        const headers = [
          "STT",
          "Mã đề tài",
          "Tên đề tài",
          "Năm học",
          "Đợt đề tài",
          "Mã ngành",
          "Mã GV",
          "Giảng viên hướng dẫn",
          "Chỉ tiêu",
          "Đã duyệt",
          "Còn trống",
          "Tỷ lệ lấp đầy (%)",
          "Bắt đầu thực hiện",
          "Hạn báo cáo tiến độ",
          "Hạn nghiệm thu/KT",
          "Tình trạng hạn",
          "Kinh phí dự toán (VNĐ)",
          "Kinh phí đã cấp (VNĐ)",
          "Trạng thái kinh phí",
          "Trạng thái đề tài",
        ];
        const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
        const csvRows = res.data.map((row, idx) => [
          idx + 1,
          `#${row.maDeTai}`,
          row.tenDeTai || "",
          row.namHoc || "",
          row.tenDot || "",
          row.maNganh || "",
          row.maGV || "",
          row.giangVienHuongDan || "",
          row.chiTieu ?? 0,
          row.soDaDuyet ?? 0,
          row.soChoTrong ?? 0,
          row.tyLeLapDay ?? 0,
          row.ngayBatDauThucHien ? fmtDate(row.ngayBatDauThucHien) : "",
          row.hanBaoCaoTienDo ? fmtDate(row.hanBaoCaoTienDo) : "",
          row.hanKetThuc ? fmtDate(row.hanKetThuc) : "",
          HAN_LABEL[row.tinhTrangHan] || row.tinhTrangHan || "",
          Number(row.kinhPhiDuToan || 0),
          Number(row.kinhPhiDaCap || 0),
          row.trangThaiKinhPhi
            ? TRANG_THAI_KINH_PHI_MAP[row.trangThaiKinhPhi]?.label ||
              row.trangThaiKinhPhi
            : "Chưa lập",
          TRANG_THAI_MAP[row.trangThai]?.label || row.trangThai || "",
        ]);

        const csvContent =
          "\uFEFF" +
          [headers, ...csvRows].map((r) => r.map(esc).join(",")).join("\r\n");

        const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        const suffix = filter.namHoc ? `_${filter.namHoc}` : "";
        a.download = `BaoCao_ThongKe_DeTai${suffix}_${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        toast.success(`Đã xuất ${res.data.length} đề tài thành công!`);
      } else {
        toast.warning("Không có dữ liệu phù hợp bộ lọc để xuất");
      }
    } catch (err) {
      toast.error(err.message || "Lỗi khi xuất báo cáo");
    }
  };

  return (
    <div>
      <div className="page-header" style={{ marginBottom: "20px" }}>
        <div>
          <h2 style={{ fontSize: "22px", fontWeight: 700, color: "#0f172a", margin: 0 }}>
            Thống kê đề tài nghiên cứu khoa học
          </h2>
          <div style={{ fontSize: "13px", color: "#64748b", marginTop: "4px" }}>
            Tỷ lệ lấp đầy chỉ tiêu theo đề tài, chuyên ngành và giảng viên hướng dẫn (FR-17)
          </div>
        </div>

        <div style={{ display: "flex", gap: "10px" }}>
          <button
            onClick={handleExportCsv}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "8px 14px",
              background: "#10b981",
              color: "white",
              borderRadius: "8px",
              border: "none",
              cursor: "pointer",
              fontSize: "13px",
              fontWeight: 600,
            }}
          >
            <Download size={15} />
            Xuất Excel/CSV
          </button>
          <button
            className="btn-secondary"
            onClick={loadData}
            disabled={loading}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "8px 14px",
              background: "white",
              color: "#475569",
              border: "1px solid #cbd5e1",
              borderRadius: "8px",
              cursor: "pointer",
              fontSize: "13px",
              fontWeight: 500,
            }}
          >
            <RefreshCw size={14} className={loading ? "spin" : ""} />
            Tải lại
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))",
          gap: "16px",
          marginBottom: "20px",
        }}
      >
        <div className="card" style={{ padding: "16px", margin: 0 }}>
          <div style={{ fontSize: "12px", color: "#64748b", fontWeight: 600 }}>TỔNG ĐỀ TÀI</div>
          <div style={{ fontSize: "24px", fontWeight: 700, color: "#1e293b", marginTop: "4px" }}>
            {data.total}
          </div>
          <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "4px" }}>
            Đang quản lý trong hệ thống
          </div>
        </div>

        <div className="card" style={{ padding: "16px", margin: 0 }}>
          <div style={{ fontSize: "12px", color: "#64748b", fontWeight: 600 }}>CHỈ TIÊU & ĐÃ DUYỆT</div>
          <div style={{ fontSize: "24px", fontWeight: 700, color: "#2563eb", marginTop: "4px" }}>
            {data.tongDaDuyet} / {data.tongChiTieu}
          </div>
          <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "4px" }}>
            {data.tongChiTieu - data.tongDaDuyet} chỗ trống còn lại
          </div>
        </div>

        <div className="card" style={{ padding: "16px", margin: 0 }}>
          <div style={{ fontSize: "12px", color: "#64748b", fontWeight: 600 }}>TỶ LỆ LẤP ĐẦY TRUNG BÌNH</div>
          <div style={{ fontSize: "24px", fontWeight: 700, color: "#10b981", marginTop: "4px" }}>
            {data.tyLeLapDayTrungBinh}%
          </div>
          <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "4px" }}>
            Tính trên tổng chỉ tiêu
          </div>
        </div>

        <div className="card" style={{ padding: "16px", margin: 0 }}>
          <div style={{ fontSize: "12px", color: "#64748b", fontWeight: 600 }}>CHƯA CÓ SINH VIÊN</div>
          <div style={{ fontSize: "24px", fontWeight: 700, color: "#64748b", marginTop: "4px" }}>
            {data.soDeTaiChuaCoSinhVien}
          </div>
          <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "4px" }}>
            Đề tài 0 sinh viên đăng ký
          </div>
        </div>

        <button
          type="button"
          className="card"
          onClick={() => selectHanFilter("DA_HOAN_THANH")}
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
            justifyContent: "flex-start",
            gap: 0,
            padding: "16px",
            margin: 0,
            textAlign: "left",
            cursor: "pointer",
            background: filter.tinhTrangHan === "DA_HOAN_THANH" ? "#ecfdf5" : "white",
            border:
              filter.tinhTrangHan === "DA_HOAN_THANH"
                ? "1.5px solid #10b981"
                : "1px solid #e2e8f0",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "12px", color: "#059669", fontWeight: 600 }}>
            <CheckCircle2 size={14} /> ĐÃ HOÀN THÀNH
          </div>
          <div style={{ fontSize: "24px", fontWeight: 700, color: "#059669", marginTop: "4px" }}>
            {data.soDeTaiHoanThanh ?? 0}
          </div>
          <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "4px", fontWeight: 400 }}>
            Đã nghiệm thu (bấm để lọc)
          </div>
        </button>

        <button
          type="button"
          className="card"
          onClick={() => selectHanFilter("SAP_DEN_HAN")}
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
            justifyContent: "flex-start",
            gap: 0,
            padding: "16px",
            margin: 0,
            textAlign: "left",
            cursor: "pointer",
            background: filter.tinhTrangHan === "SAP_DEN_HAN" ? "#fffbeb" : "white",
            border:
              filter.tinhTrangHan === "SAP_DEN_HAN"
                ? "1.5px solid #f59e0b"
                : "1px solid #e2e8f0",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "12px", color: "#d97706", fontWeight: 600 }}>
            <Clock size={14} /> SẮP ĐẾN HẠN
          </div>
          <div style={{ fontSize: "24px", fontWeight: 700, color: "#d97706", marginTop: "4px" }}>
            {data.soDeTaiSapDenHan ?? 0}
          </div>
          <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "4px", fontWeight: 400 }}>
            Còn ≤ 7 ngày (bấm để lọc)
          </div>
        </button>

        <button
          type="button"
          className="card"
          onClick={() => selectHanFilter("QUA_HAN")}
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
            justifyContent: "flex-start",
            gap: 0,
            padding: "16px",
            margin: 0,
            textAlign: "left",
            cursor: "pointer",
            background: filter.tinhTrangHan === "QUA_HAN" ? "#fef2f2" : "white",
            border:
              filter.tinhTrangHan === "QUA_HAN"
                ? "1.5px solid #ef4444"
                : "1px solid #e2e8f0",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "12px", color: "#dc2626", fontWeight: 600 }}>
            <AlertTriangle size={14} /> QUÁ HẠN
          </div>
          <div style={{ fontSize: "24px", fontWeight: 700, color: "#dc2626", marginTop: "4px" }}>
            {data.soDeTaiQuaHan ?? 0}
          </div>
          <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "4px", fontWeight: 400 }}>
            Chưa nghiệm thu quá hạn (bấm lọc)
          </div>
        </button>

        <div className="card" style={{ padding: "16px", margin: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "12px", color: "#0369a1", fontWeight: 600 }}>
            <Wallet size={14} /> KINH PHÍ DỰ TOÁN
          </div>
          <div style={{ fontSize: "20px", fontWeight: 700, color: "#0369a1", marginTop: "6px" }}>
            {fmtVnd(data.tongKinhPhiDuToan)}
          </div>
          <div style={{ fontSize: "12px", color: "#64748b", marginTop: "4px" }}>
            Đã cấp: {fmtVnd(data.tongKinhPhiDaCap)}
          </div>
        </div>
      </div>

      {/* Bộ lọc */}
      <div
        className="card"
        style={{
          padding: "16px 20px",
          marginBottom: "20px",
          display: "flex",
          flexWrap: "wrap",
          gap: "14px",
          alignItems: "center",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "#475569", fontWeight: 600, fontSize: "14px" }}>
          <Filter size={16} /> Bộ lọc:
        </div>

        <select
          value={filter.maNganh}
          onChange={(e) => setFilter((f) => ({ ...f, maNganh: e.target.value, page: 1 }))}
          style={{ padding: "7px 12px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px" }}
        >
          <option value="">-- Tất cả ngành --</option>
          {nganhList.length > 0 ? (
            nganhList.map((n) => (
              <option key={n.maNganh} value={n.maNganh}>
                {n.maNganh} – {n.tenNganh}
              </option>
            ))
          ) : (
            <>
              <option value="CNTT">Công nghệ thông tin</option>
              <option value="KTPM">Kỹ thuật phần mềm</option>
              <option value="HTTT">Hệ thống thông tin</option>
              <option value="KHMT">Khoa học máy tính</option>
            </>
          )}
        </select>

        <select
          value={filter.namHoc}
          onChange={(e) => setFilter((f) => ({ ...f, namHoc: e.target.value, page: 1 }))}
          style={{ padding: "7px 12px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px" }}
        >
          <option value="">-- Tất cả năm học --</option>
          {namHocList.map((nh) => (
            <option key={nh} value={nh}>
              Năm học {nh}
            </option>
          ))}
        </select>

        {isQtv && (
          <input
            type="text"
            placeholder="Mã giảng viên..."
            value={filter.maGV}
            onChange={(e) => setFilter((f) => ({ ...f, maGV: e.target.value, page: 1 }))}
            style={{
              padding: "7px 12px",
              borderRadius: "8px",
              border: "1px solid #cbd5e1",
              fontSize: "13px",
              width: "160px",
            }}
          />
        )}

        <select
          value={filter.trangThai}
          onChange={(e) => setFilter((f) => ({ ...f, trangThai: e.target.value, page: 1 }))}
          style={{ padding: "7px 12px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px" }}
        >
          <option value="">-- Mọi trạng thái --</option>
          <option value="DANG_MO">Đang mở đăng ký</option>
          <option value="CHO_DUYET">Chờ duyệt</option>
          <option value="DA_DONG">Đã đóng</option>
          <option value="DANG_THUC_HIEN">Đang thực hiện</option>
          <option value="CHO_NGHIEM_THU">Chờ nghiệm thu</option>
          <option value="DA_NGHIEM_THU">Đã nghiệm thu</option>
        </select>

        <select
          value={filter.tinhTrangHan}
          onChange={(e) => {
            const val = e.target.value;
            setFilter((f) => ({ ...f, tinhTrangHan: val, page: 1 }));
            if (val) setSearchParams({ tinhTrangHan: val });
            else setSearchParams({});
          }}
          style={{ padding: "7px 12px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px" }}
        >
          {TINH_TRANG_HAN_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        {(filter.maNganh || filter.namHoc || filter.maGV || filter.trangThai || filter.tinhTrangHan) && (
          <button
            onClick={() => {
              setFilter({ maNganh: "", namHoc: "", maGV: "", trangThai: "", tinhTrangHan: "", page: 1 });
              setSearchParams({});
            }}
            style={{
              padding: "7px 12px",
              borderRadius: "8px",
              background: "#f1f5f9",
              border: "none",
              color: "#475569",
              cursor: "pointer",
              fontSize: "13px",
            }}
          >
            Xóa lọc
          </button>
        )}
      </div>

      {/* Bảng dữ liệu đề tài */}
      <div className="card" style={{ padding: 0, overflow: "hidden" }}>
        {loading ? (
          <div style={{ textAlign: "center", padding: "40px", color: "#64748b" }}>
            <RefreshCw size={24} className="spin" style={{ marginBottom: "10px", color: "#2563eb" }} />
            <div>Đang tải danh sách đề tài...</div>
          </div>
        ) : data.data.length === 0 ? (
          <div style={{ textAlign: "center", padding: "40px", color: "#64748b" }}>
            <AlertCircle size={32} style={{ color: "#94a3b8", marginBottom: "10px" }} />
            <div>Không tìm thấy đề tài nào phù hợp với bộ lọc</div>
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
              <thead>
                <tr style={{ background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
                  <th style={{ padding: "12px 16px", textAlign: "left", width: "70px" }}>MÃ</th>
                  <th style={{ padding: "12px 16px", textAlign: "left" }}>TÊN ĐỀ TÀI</th>
                  <th style={{ padding: "12px 16px", textAlign: "left", width: "110px" }}>GVHD</th>
                  <th style={{ padding: "12px 16px", textAlign: "left", width: "125px" }}>NGÀNH / NĂM</th>
                  <th style={{ padding: "12px 16px", textAlign: "center", width: "100px" }}>CHỈ TIÊU</th>
                  <th style={{ padding: "12px 16px", textAlign: "left", width: "150px" }}>TỶ LỆ LẤP ĐẦY</th>
                  <th style={{ padding: "12px 16px", textAlign: "left", width: "190px" }}>LỘ TRÌNH & HẠN</th>
                  <th style={{ padding: "12px 16px", textAlign: "right", width: "150px" }}>KINH PHÍ</th>
                  <th style={{ padding: "12px 16px", textAlign: "center", width: "130px" }}>TRẠNG THÁI</th>
                </tr>
              </thead>
              <tbody>
                {data.data.map((row) => {
                  const stCfg = TRANG_THAI_MAP[row.trangThai] || { label: row.trangThai, color: "#64748b", bg: "#f1f5f9" };
                  const dlBadge = getDeadlineBadge(row);
                  const fillPct = Math.min(100, row.tyLeLapDay || 0);
                  const barColor = fillPct >= 100 ? "#10b981" : fillPct > 0 ? "#3b82f6" : "#cbd5e1";

                  return (
                    <tr key={row.maDeTai} style={{ borderBottom: "1px solid #f1f5f9" }}>
                      <td style={{ padding: "12px 16px", fontWeight: 600, color: "#475569" }}>
                        #{row.maDeTai}
                      </td>
                      <td style={{ padding: "12px 16px" }}>
                        <div style={{ fontWeight: 600, color: "#0f172a" }}>{row.tenDeTai}</div>
                        {row.soChoTrong > 0 && (
                          <div style={{ fontSize: "11px", color: "#10b981", marginTop: "2px" }}>
                            Còn {row.soChoTrong} chỗ đăng ký
                          </div>
                        )}
                      </td>
                      <td style={{ padding: "12px 16px", color: "#334155", whiteSpace: "nowrap" }}>
                        <div>{row.giangVienHuongDan || row.maGV || <span style={{ color: "#94a3b8" }}>—</span>}</div>
                        {row.giangVienHuongDan && row.maGV && (
                          <div style={{ fontSize: "11px", color: "#64748b" }}>{row.maGV}</div>
                        )}
                      </td>
                      <td style={{ padding: "12px 16px" }}>
                        <span style={{ padding: "3px 8px", background: "#f1f5f9", borderRadius: "6px", fontWeight: 500, fontSize: "12px" }}>
                          {row.maNganh || "Chung"}
                        </span>
                        {row.namHoc && (
                          <div style={{ marginTop: 4 }}>
                            <span style={{ padding: "2px 7px", background: "#eff6ff", color: "#1d4ed8", borderRadius: "6px", fontWeight: 600, fontSize: "11px", whiteSpace: "nowrap" }}>
                              {row.namHoc}
                            </span>
                          </div>
                        )}
                      </td>
                      <td style={{ padding: "12px 16px", textAlign: "center", fontWeight: 600, whiteSpace: "nowrap" }}>
                        <span style={{ color: "#2563eb" }}>{row.soDaDuyet}</span> / {row.chiTieu}
                      </td>
                      <td style={{ padding: "12px 16px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px", marginBottom: "4px" }}>
                          <span style={{ fontWeight: 600, color: "#334155" }}>{row.tyLeLapDay}%</span>
                          <span style={{ color: "#94a3b8" }}>{row.soDaDuyet}/{row.chiTieu} SV</span>
                        </div>
                        <div style={{ height: "6px", background: "#f1f5f9", borderRadius: "10px", overflow: "hidden" }}>
                          <div style={{ width: `${fillPct}%`, height: "100%", background: barColor, borderRadius: "10px" }} />
                        </div>
                      </td>
                      <td style={{ padding: "12px 16px", whiteSpace: "nowrap" }}>
                        <div style={{ fontSize: "12px", color: "#334155", marginBottom: 4 }}>
                          {fmtDate(row.ngayBatDauThucHien)} → <strong>{fmtDate(row.hanKetThuc)}</strong>
                        </div>
                        {dlBadge && (
                          <span
                            style={{
                              display: "inline-block",
                              padding: "3px 9px",
                              borderRadius: "10px",
                              fontSize: "11px",
                              fontWeight: 600,
                              background: dlBadge.bg,
                              color: dlBadge.color,
                            }}
                          >
                            {dlBadge.label}
                          </span>
                        )}
                      </td>
                      <td style={{ padding: "12px 16px", textAlign: "right", whiteSpace: "nowrap" }}>
                        {row.kinhPhiDuToan > 0 ? (
                          <div>
                            <div style={{ fontWeight: 700, color: "#0f172a" }}>
                              {fmtVnd(row.kinhPhiDuToan)}
                            </div>
                            {row.trangThaiKinhPhi && (
                              <span
                                style={{
                                  display: "inline-block",
                                  marginTop: 3,
                                  padding: "2px 8px",
                                  borderRadius: 10,
                                  fontSize: 10.5,
                                  fontWeight: 600,
                                  background:
                                    TRANG_THAI_KINH_PHI_MAP[row.trangThaiKinhPhi]?.bg || "#f1f5f9",
                                  color:
                                    TRANG_THAI_KINH_PHI_MAP[row.trangThaiKinhPhi]?.color || "#475569",
                                }}
                              >
                                {TRANG_THAI_KINH_PHI_MAP[row.trangThaiKinhPhi]?.label ||
                                  row.trangThaiKinhPhi}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span style={{ color: "#94a3b8", fontSize: 12 }}>Chưa lập</span>
                        )}
                      </td>
                      <td style={{ padding: "12px 16px", textAlign: "center", whiteSpace: "nowrap" }}>
                        <span
                          style={{
                            display: "inline-block",
                            padding: "4px 10px",
                            borderRadius: "12px",
                            fontSize: "11px",
                            fontWeight: 600,
                            background: stCfg.bg,
                            color: stCfg.color,
                          }}
                        >
                          {stCfg.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Phân trang */}
        {data.totalPages > 1 && (
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "10px",
              padding: "14px 20px",
              borderTop: "1px solid #f1f5f9",
            }}
          >
            <div style={{ fontSize: "13px", color: "#64748b" }}>
              Hiển thị {data.data.length} trên tổng số {data.total} đề tài (Trang {data.page}/{data.totalPages})
            </div>
            <div style={{ display: "flex", gap: "6px" }}>
              <button
                type="button"
                className="btn-secondary"
                disabled={data.page <= 1}
                onClick={() => setFilter((f) => ({ ...f, page: f.page - 1 }))}
                style={{
                  padding: "5px 12px",
                  borderRadius: "6px",
                  border: "1px solid #cbd5e1",
                  background: "white",
                  color: "#334155",
                  cursor: data.page <= 1 ? "not-allowed" : "pointer",
                  fontSize: "12px",
                }}
              >
                Trước
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={data.page >= data.totalPages}
                onClick={() => setFilter((f) => ({ ...f, page: f.page + 1 }))}
                style={{
                  padding: "5px 12px",
                  borderRadius: "6px",
                  border: "1px solid #cbd5e1",
                  background: "white",
                  color: "#334155",
                  cursor: data.page >= data.totalPages ? "not-allowed" : "pointer",
                  fontSize: "12px",
                }}
              >
                Sau
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default ThongKeDeTai;
