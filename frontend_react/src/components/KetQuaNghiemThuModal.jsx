import { useEffect, useState } from "react";
import { Award } from "lucide-react";
import { api } from "../api";
import Modal from "./Modal";
import "../pages/HoiDong.css";

const VAI_TRO_LABEL = {
  CHU_TICH: "Chủ tịch",
  THU_KY: "Thư ký",
  PHAN_BIEN: "Phản biện",
  UY_VIEN: "Ủy viên",
};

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

function formatStudentLabel(sv) {
  return sv.hoTen
    ? `${sv.hoTen} (${sv.maSV}${sv.lop ? ` • ${sv.lop}` : ""})`
    : `${sv.maSV}${sv.lop ? ` (${sv.lop})` : ""}`;
}

/**
 * Modal xem lịch họp & kết quả chấm điểm nghiệm thu cho sinh viên (ở trang Đăng ký của tôi).
 * - Hội đồng DA_CHOT: hiển thị lịch họp, thành viên hội đồng & nhóm SV (ẩn điểm).
 * - Hội đồng DA_CHOT_DIEM: hiển thị đầy đủ điểm 4 tiêu chí, nhận xét từng GV, điểm TB & kết luận.
 */
export default function KetQuaNghiemThuModal({ maDeTai, fallbackTenDeTai, onClose }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [nhomSV, setNhomSV] = useState([]);

  useEffect(() => {
    if (!maDeTai) {
      setResult(null);
      setNhomSV([]);
      setError("");
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError("");
    setResult(null);
    setNhomSV([]);

    Promise.all([
      api.get(`/hoi-dong/ket-qua-de-tai/${maDeTai}`),
      api
        .get(`/dang-ky/nhom-sinh-vien?maDeTai=${maDeTai}`)
        .catch(() => ({ byDeTai: {} })),
    ])
      .then(([kqRes, groupRes]) => {
        if (cancelled) return;
        setResult(kqRes);
        setNhomSV(groupRes?.byDeTai?.[String(maDeTai)] || []);
      })
      .catch((e) => {
        if (!cancelled) setError(e.message || "Không thể tải kết quả nghiệm thu");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [maDeTai]);

  const hd = result?.hoiDong || null;
  const congBoDiem = Boolean(result?.congBoDiem);
  const criteria = hd?.tieuChiTrongSo || DEFAULT_CRITERIA;
  const statusMeta = hd
    ? TRANG_THAI_HOI_DONG[hd.trangThai] || TRANG_THAI_HOI_DONG.DA_CHOT
    : null;

  return (
    <div className="hd-modal-scope">
      <Modal
        open={Boolean(maDeTai)}
        title={
          hd
            ? `Kết quả nghiệm thu — ${hd.tenHoiDong}`
            : `Kết quả nghiệm thu đề tài #${maDeTai || ""}`
        }
        onClose={onClose}
        footer={
          <button className="btn-secondary" onClick={onClose}>
            Đóng
          </button>
        }
      >
        {loading ? (
          <div className="loading-state">Đang tải thông tin nghiệm thu...</div>
        ) : error ? (
          <div className="empty-state">{error}</div>
        ) : !hd ? (
          <div className="empty-state">
            Đề tài này chưa có hội đồng nghiệm thu được chốt lịch.
          </div>
        ) : (
          <div className="hd-detail-body">
            <div className="hd-detail-summary">
              <div>
                <span className="hd-hint">Đề tài</span>
                <div>
                  <strong>#{hd.maDeTai}</strong>{" "}
                  {hd.tenDeTai || fallbackTenDeTai || ""}
                </div>
              </div>
              <div>
                <span className="hd-hint">Lịch họp</span>
                <div>
                  {formatDateTime(hd.ngayHop)}
                  {hd.diaDiem ? ` • ${hd.diaDiem}` : ""}
                </div>
              </div>
              <div>
                <span className="hd-hint">Trạng thái hội đồng</span>
                <div>
                  <span className={`badge ${statusMeta.cls}`}>
                    {statusMeta.label}
                  </span>
                </div>
              </div>
              <div>
                <span className="hd-hint">
                  Kết luận (ngưỡng đạt ≥ {hd.passScore ?? 5})
                </span>
                <div>
                  {congBoDiem && hd.ketLuan ? (
                    <span
                      className={`badge ${
                        hd.ketLuan === "DAT" ? "success" : "danger"
                      }`}
                      style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
                    >
                      <Award size={13} />
                      {hd.ketLuan === "DAT" ? "ĐẠT" : "CHƯA ĐẠT"} —{" "}
                      {hd.diemTrungBinh} điểm
                    </span>
                  ) : (
                    <span className="hd-hint">Chưa công bố điểm</span>
                  )}
                </div>
              </div>
            </div>

            <div className="hd-ai-meta">
              <strong>Nhóm sinh viên thực hiện ({nhomSV.length}):</strong>
              {nhomSV.length === 0 ? (
                <span> Chưa có thông tin</span>
              ) : (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                  {nhomSV.map((sv) => (
                    <span key={sv.maSV} className="badge info">
                      {formatStudentLabel(sv)}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {!congBoDiem ? (
              <div className="hd-ai-meta">
                Hội đồng đang tiến hành chấm điểm. Điểm chi tiết từng tiêu chí và kết
                luận sẽ tự động hiển thị tại đây ngay khi Chủ tịch hội đồng chốt điểm.
              </div>
            ) : null}

            <div className="hd-table-wrap">
              <table className="hd-table hd-scoreboard-table">
                <thead>
                  <tr>
                    <th>Thành viên</th>
                    <th>Vai trò</th>
                    {congBoDiem &&
                      criteria.map((c) => (
                        <th key={c.ma}>
                          {c.ten} ({Math.round(Number(c.trongSo || 0) * 100)}%)
                        </th>
                      ))}
                    {congBoDiem && <th>Điểm TV</th>}
                    {congBoDiem && <th>Trạng thái</th>}
                  </tr>
                </thead>
                <tbody>
                  {(hd.chiTietDiemThanhVien || []).map((row) => (
                    <tr key={row.maGV}>
                      <td>
                        <strong>{row.maGV}</strong>
                        {row.hoTen ? (
                          <div className="hd-hint">{row.hoTen}</div>
                        ) : null}
                      </td>
                      <td>{VAI_TRO_LABEL[row.vaiTro] || row.vaiTro}</td>
                      {congBoDiem &&
                        (row.chiTiet || []).map((cell) => (
                          <td key={cell.tieuChi} title={cell.nhanXet || ""}>
                            <div>
                              {cell.diem !== null && cell.diem !== undefined
                                ? cell.diem
                                : "—"}
                            </div>
                            {cell.nhanXet ? (
                              <div className="hd-hint" style={{ maxWidth: 160 }}>
                                {cell.nhanXet}
                              </div>
                            ) : null}
                          </td>
                        ))}
                      {congBoDiem && (
                        <td>
                          <strong>
                            {row.diemThanhVien !== null &&
                            row.diemThanhVien !== undefined
                              ? row.diemThanhVien
                              : "—"}
                          </strong>
                        </td>
                      )}
                      {congBoDiem && (
                        <td>
                          <span
                            className={`badge ${
                              row.daChamDu ? "success" : "warning"
                            }`}
                          >
                            {row.daChamDu ? "Đã chấm đủ" : "Chưa đủ"}
                          </span>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
