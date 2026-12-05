import { useState } from "react";
import { Upload } from "lucide-react";
import { auth } from "../api";
import { useToast } from "./Toast";
import Modal from "./Modal";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:3000";

export default function ImportModal({
  open,
  title,
  endpoint,
  columnsHint,
  onClose,
  onSuccess,
}) {
  const toast = useToast();
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState(null);

  const handleClose = () => {
    setFile(null);
    setResult(null);
    onClose();
  };

  const handleUpload = async () => {
    if (!file) {
      toast.error("Vui lòng chọn tệp .csv hoặc .xlsx");
      return;
    }

    setUploading(true);
    setResult(null);
    try {
      const fd = new FormData();
      fd.append("file", file);

      const res = await fetch(`${API_BASE}${endpoint}`, {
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

      setResult(data);
      if (data.success > 0) {
        toast.success(data.message || `Đã import ${data.success} dòng`);
        onSuccess?.();
      } else {
        toast.error(data.message || "Không có dòng nào được import");
      }
    } catch (e) {
      toast.error(e.message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <Modal
      open={open}
      title={title}
      onClose={handleClose}
      footer={
        <>
          <button className="btn-secondary" onClick={handleClose}>
            Đóng
          </button>
          <button onClick={handleUpload} disabled={uploading}>
            <Upload size={15} />
            {uploading ? "Đang import..." : "Tải lên & Import"}
          </button>
        </>
      }
    >
      <div className="form-group">
        <label>Chọn tệp (.csv, .xlsx)</label>
        <input
          type="file"
          accept=".csv,.xlsx,.xls"
          onChange={(e) => {
            setFile(e.target.files?.[0] || null);
            setResult(null);
          }}
        />
        <small style={{ display: "block", marginTop: 6, color: "#64748b" }}>
          Cột yêu cầu: <strong>{columnsHint}</strong>
        </small>
      </div>

      {result && (
        <div
          style={{
            marginTop: 12,
            padding: 12,
            borderRadius: 8,
            background: "#f8fafc",
            border: "1px solid #e2e8f0",
            fontSize: 13,
          }}
        >
          <div style={{ fontWeight: 600, marginBottom: 6 }}>
            {result.message}
          </div>
          {Array.isArray(result.errors) && result.errors.length > 0 && (
            <ul
              style={{
                margin: 0,
                paddingLeft: 18,
                color: "#b91c1c",
                maxHeight: 160,
                overflowY: "auto",
              }}
            >
              {result.errors.map((err, idx) => (
                <li key={idx}>
                  Dòng {err.row}: {err.error}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Modal>
  );
}
