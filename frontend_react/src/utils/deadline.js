export function fmtDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function toDateInput(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function dateInputToIso(ymd, endOfDay = false) {
  if (!ymd) return undefined;
  const suffix = endOfDay ? "T23:59:00" : "T08:00:00";
  const d = new Date(`${ymd}${suffix}`);
  if (Number.isNaN(d.getTime())) return undefined;
  return d.toISOString();
}

export function computePresetTimeline(startYmd, months = 3) {
  const base = startYmd ? new Date(`${startYmd}T08:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) return null;
  const end = new Date(base);
  end.setMonth(end.getMonth() + months);
  const mid = new Date(Math.round((base.getTime() + end.getTime()) / 2));
  return {
    ngayBatDauThucHien: toDateInput(base),
    hanBaoCaoTienDo: toDateInput(mid),
    hanKetThuc: toDateInput(end),
  };
}

export const TINH_TRANG_HAN_OPTIONS = [
  { value: "", label: "Mọi tình trạng hạn" },
  { value: "DA_HOAN_THANH", label: "Đã hoàn thành (Nghiệm thu)" },
  { value: "DUNG_HAN", label: "Đang đúng hạn" },
  { value: "SAP_DEN_HAN", label: "Sắp đến hạn (≤ 7 ngày)" },
  { value: "QUA_HAN", label: "Quá hạn" },
];

export function getDeadlineBadge(item) {
  if (!item) return null;
  const st = String(item.tinhTrangHan || "").toUpperCase();
  const days = item.soNgayConLai;

  if (st === "DA_HOAN_THANH" || item.trangThai === "DA_NGHIEM_THU") {
    return {
      label: "Đã hoàn thành",
      cls: "success",
      color: "#059669",
      bg: "#ecfdf5",
    };
  }
  if (st === "QUA_HAN") {
    const overdue =
      item.soNgayQuaHan || (typeof days === "number" && days < 0 ? Math.abs(days) : 0);
    return {
      label: overdue > 0 ? `Quá hạn ${overdue} ngày` : "Quá hạn",
      cls: "danger",
      color: "#dc2626",
      bg: "#fee2e2",
    };
  }
  if (st === "SAP_DEN_HAN") {
    return {
      label:
        typeof days === "number" && days >= 0
          ? `Sắp đến hạn (${days} ngày)`
          : "Sắp đến hạn",
      cls: "warning",
      color: "#d97706",
      bg: "#fef3c7",
    };
  }
  if (st === "DUNG_HAN") {
    return {
      label:
        typeof days === "number" && days >= 0
          ? `Đúng hạn (còn ${days} ngày)`
          : "Đúng hạn",
      cls: "info",
      color: "#2563eb",
      bg: "#dbeafe",
    };
  }
  return null;
}
