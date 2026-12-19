# AI Service (`apps/ai-service`) — SOA-NCKH

Dịch vụ AI độc lập viết bằng **Python + FastAPI** (cổng `3007`), hỗ trợ:
- **FR-32**: Kiểm tra trùng lặp đề tài bằng kỹ thuật RAG (nhúng ngữ nghĩa + truy xuất kho vector Chroma + sinh nhận xét có trích dẫn + lưu `qldatn_ai` + giao tiếp RabbitMQ EV-12/EV-13).
- **FR-33**: Gợi ý thành viên hội đồng nghiệm thu dựa trên độ tương đồng hồ sơ chuyên môn giảng viên (tuân thủ BR-20).

> **Nguyên tắc nghiệp vụ (BR-22):** Kết quả từ AI Service **chỉ mang tính tham khảo**, hỗ trợ giảng viên và quản trị viên ra quyết định, **không tự động duyệt hay từ chối đề tài**.

---

## 1. Cấu trúc thư mục

```text
apps/ai-service/
├── app/
│   ├── __init__.py
│   ├── auth.py                # Xác thực JWT (HS256) và phân quyền GV/QTV (FR-21)
│   ├── clients.py             # HTTP client chịu lỗi gọi Topic (3002) & Academic (3001), retry GET 3 lần
│   ├── config.py              # Đọc cấu hình từ backend_nestjs/.env & apps/ai-service/.env
│   ├── council_service.py     # Gợi ý thành viên hội đồng lọc BR-20 & xếp hạng chuyên môn (FR-33 / D4)
│   ├── database.py            # Tầng MySQL qldatn_ai (KetQuaTuongDong, ProcessedEvent, OutboxEvent)
│   ├── duplicate_service.py   # Luồng RAG kiểm tra trùng lặp (7 bước FR-32 / D3)
│   ├── embeddings.py          # Lớp bọc SentenceTransformers (chuẩn hóa L2)
│   ├── llm.py                 # Sinh nhận xét LLM có trích dẫn + đường lui theo mẫu (NFR-16)
│   ├── main.py                # Ứng dụng FastAPI (cổng 3007), bộ lọc lỗi SRS 7.5, lifespan RabbitMQ
│   ├── rabbitmq.py            # Consumer `q.ai` (EV-12, manual ACK, retry 3x, DLQ) & Outbox EV-13
│   ├── schemas.py             # DTO đầu vào/đầu ra camelCase
│   ├── sync_service.py        # Nạp kho vector Chroma từ Topic & Academic (POST /ai/nap-kho / D5)
│   └── vector_store.py        # Kho vector Chroma: 2 collection `de_tai` & `chuyen_mon_giang_vien` (D2)
├── data/
│   └── sample_topics.json     # Bộ 60 đề tài NCKH mẫu + 45 cặp đánh giá có nhãn (D1)
├── scripts/
│   ├── benchmark_embeddings.py  # Thực nghiệm so sánh 3 mô hình embedding & tìm ngưỡng (D1)
│   ├── seed_chroma_sample.py    # Nạp thử 60 đề tài + 7 hồ sơ GV trực tiếp vào Chroma (D2)
│   ├── seed_demo_data_mysql.py  # Nạp dữ liệu mẫu đa khoa (5 Khoa, 8 GV, 30-60 đề tài) vào MySQL Academic & Topic
│   └── publish_fake_ev12.py     # Phát sự kiện giả EV-12 lên RabbitMQ để kiểm thử D3
├── tests/
│   ├── test_vector_store.py                 # 6 ca kiểm thử kho vector Chroma & FastAPI (D2)
│   ├── test_duplicate_check_d3.py           # 6 ca kiểm thử RAG, JWT, LLM/Mẫu, DB, EV-12/EV-13 (D3)
│   ├── test_council_and_sync_d4_d5.py       # 6 ca kiểm thử gợi ý hội đồng BR-20 & nạp kho idempotent (D4, D5)
│   └── test_d1_benchmark_and_d6_resilience.py # 3 ca kiểm thử bộ dữ liệu D1 & chịu lỗi Outbox/DLQ (D6, D7)
├── database.sql               # Script tạo CSDL MySQL `qldatn_ai`
├── .env.example
├── .gitignore
├── requirements.txt
└── README.md
```

---

## 2. Kết quả thực nghiệm D1 — Chọn mô hình Embedding và hiệu chỉnh ngưỡng (OI-07)

### 2.1. Tập dữ liệu thử nghiệm (`data/sample_topics.json`)
- **60 đề tài NCKH mẫu** bằng tiếng Việt thuộc 5 ngành CNTT (`KTPM`, `HTTT`, `KHMT`, `ATTT`, `MMT`), gồm tên đề tài, mô tả, từ khóa, mã ngành, trạng thái và mã giảng viên.
- **45 cặp truy vấn đánh giá có nhãn** (diễn đạt lại tự nhiên, không sao chép nguyên văn):
  - **15 cặp `TRUNG`**: cùng mục tiêu/phương pháp, viết lại câu chữ khác nhau.
  - **15 cặp `GAN_GIONG`**: cùng miền ứng dụng hoặc chung công nghệ nhưng khác bài toán/phạm vi.
  - **15 cặp `KHAC_HAN`**: khác hoàn toàn chủ đề và công nghệ.

### 2.2. Bảng so sánh 3 mô hình chạy cục bộ (CPU)

Chạy bằng lệnh `.venv\Scripts\python.exe scripts/benchmark_embeddings.py`:

| Mô hình | Chiều vector | Mã hóa 60 đề tài | Truy vấn TB | Top-1 / Top-5 (`TRUNG`) | Điểm `TRUNG` (min – mean – max) | Điểm `GAN_GIONG` (min – mean – max) | Điểm `KHAC_HAN` (min – mean – max) | Độ tách (`TRUNG` − `KHAC_HAN`) | Ngưỡng mặc định `0.85 / 0.70` (Acc / F1) | Ngưỡng hiệu chỉnh (Acc / F1) |
| --- | ---: | ---: | ---: | :---: | :---: | :---: | :---: | ---: | :---: | :---: |
| **`sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`** | **384** | **3.23s** | **57.41 ms** | **100% / 100%** | `0.826 – 0.915 – 0.966` | `0.463 – 0.547 – 0.705` | `0.085 – 0.207 – 0.321` | **0.7076** | 66.7% / 96.5% | **`0.80 / 0.40` → 100.0% / 100.0%** |
| `intfloat/multilingual-e5-base` | 768 | 7.68s | 133.84 ms | 100% / 100% | `0.927 – 0.947 – 0.958` | `0.832 – 0.866 – 0.895` | `0.801 – 0.816 – 0.830` | 0.1316 | 37.8% / 69.8% | `0.90 / 0.83` → 97.8% / 100.0% |
| `bkai-foundation-models/vietnamese-bi-encoder` | 768 | 7.81s | 148.94 ms | 100% / 100% | `0.708 – 0.816 – 0.901` | `0.145 – 0.379 – 0.585` | `0.032 – 0.186 – 0.303` | 0.6293 | 40.0% / 33.3% | `0.70 / 0.40` → 82.2% / 100.0% |

### 2.3. Quyết định chốt (OI-07, P-15)
- **Mô hình:** `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` (nhanh nhất 57.4 ms/truy vấn, nhẹ 384 chiều, khoảng tách 3 lớp rõ rệt 0.7076 không chồng lấn).
- **Ngưỡng phân loại (cấu hình qua `.env`):** `DUP_HIGH = 0.80` (`CAO`), `DUP_MEDIUM = 0.60` (`TRUNG_BINH`, đã tinh chỉnh thêm khi truy vấn Max trên toàn kho 60 đề tài CNTT), dưới `0.60` (`THAP`).

---

## 3. Thiết kế kho vector Chroma (D2)

Kho vector dùng `chromadb.PersistentClient` lưu tại `CHROMA_PERSIST_DIR` (`./chroma_data`), không gian `cosine`, gồm 2 collection:
1. **`de_tai` (FR-32):** ID `de_tai_<maDeTai>`, metadata `maDeTai`, `tenDeTai`, `maNganh`, `trangThai`, `maGV`, `tuKhoa`. Tự động loại chính đề tài đang xét và trạng thái `BI_TU_CHOI`, `DA_HUY`.
2. **`chuyen_mon_giang_vien` (FR-33):** ID `gv_<maGV>`, metadata `maGV`, `hoTen`, `maKhoa`, `soDeTai`, `tuKhoa`. Hỗ trợ lọc BR-20 (`exclude_ma_gv`, `exclude_ma_khoa`).

---

## 4. Kiểm tra trùng lặp bằng RAG & Sự kiện (D3 — FR-32)

### 4.1. API (đi qua Gateway cổng `3000` hoặc trực tiếp `3007`)

| Phương thức | Đường dẫn | Quyền | Mô tả |
| --- | --- | --- | --- |
| `GET` | `/health`, `/ai/health` | Công khai | Tình trạng dịch vụ, số vector trong Chroma, trạng thái kết nối RabbitMQ |
| `POST` | `/ai/kiem-tra-trung` | `GV`, `QTV` | Kiểm tra trùng lặp bằng RAG (mặc định xem trước `luuKetQua=false`; đặt `luuKetQua=true` kèm `maDeTai` để lưu DB, nạp Chroma và phát EV-13) |
| `GET` | `/ai/ket-qua-trung/:maDeTai` | `GV`, `QTV` | Tra cứu kết quả kiểm tra trùng gần nhất đã lưu trong `qldatn_ai` |
| `GET` | `/ai/goi-y-hoi-dong?maDeTai=&soNguoi=8` | `QTV` | Gợi ý thành viên hội đồng nghiệm thu theo chuyên môn, loại GVHD và GV cùng khoa (BR-20, FR-33 / D4) |
| `POST` | `/ai/nap-kho` | `QTV` | Nạp đồng bộ toàn bộ đề tài (Topic) và hồ sơ GV (Academic) vào Chroma, chạy lặp idempotent (D5) |
| `GET` | `/ai/kho-vector/thong-ke` | Công khai | Thống kê số lượng vector hiện có trong 2 collection |

Đầu ra chuẩn `POST /ai/kiem-tra-trung`:
```json
{
  "maDeTai": null,
  "mucTrung": "CAO",
  "diemCaoNhat": 0.9501,
  "danhSachTuongDong": [
    {
      "maDeTai": 3,
      "tenDeTai": "Xây dựng chatbot tư vấn tuyển sinh đại học sử dụng kỹ thuật RAG và LLM",
      "diem": 0.9501,
      "maNganh": "KHMT",
      "trangThai": "DANG_THUC_HIEN"
    }
  ],
  "nhanXet": "Cảnh báo mức trùng CAO (điểm tương đồng cao nhất 95.0%)...",
  "nguonNhanXet": "MAU",
  "luuY": "Kết quả kiểm tra trùng lặp từ AI chỉ mang tính tham khảo, không tự động duyệt hay từ chối đề tài (BR-22).",
  "maKetQua": null,
  "daLuuKhoVector": false
}
```

### 4.2. Luồng sự kiện RabbitMQ (`datn.events`) & CSDL `qldatn_ai`
- **Nghe EV-12 (`DeTaiCanKiemTraTrung`, routing key `detai.check_requested`)** trên hàng đợi bền vững `q.ai` (có DLQ `q.ai.dlq`, thử lại tối đa 3 lần, manual ACK, chống xử lý lặp theo `EventId` trong bảng `ProcessedEvent`).
- **Sinh nhận xét RAG:** nếu `AI_LLM_ENABLED=true` và cấu hình `AI_LLM_BASE_URL`, gọi LLM với prompt buộc chỉ kết luận từ K đề tài truy xuất và trích dẫn `#maDeTai`; nếu tắt (mặc định), lỗi hoặc quá `AI_LLM_TIMEOUT_SEC` giây thì tự động dùng **nhận xét theo mẫu** (`nguonNhanXet = "MAU"`, NFR-16).
- **Lưu & phát EV-13:** trong cùng giao dịch lưu bảng `KetQuaTuongDong` + `ProcessedEvent` + `OutboxEvent`, nạp đề tài vào Chroma `de_tai`, và phát **EV-13** (`KetQuaKiemTraTrung`, routing key `detai.check_result`).

---

## 5. Hướng dẫn cài đặt và chạy (Windows PowerShell)

```powershell
# 1. Tạo CSDL qldatn_ai: mở MySQL Workbench và chạy file backend_nestjs/apps/ai-service/database.sql

cd backend_nestjs\apps\ai-service

# 2. Tạo môi trường ảo và cài thư viện (chỉ làm 1 lần)
python -m venv .venv
.venv\Scripts\pip.exe install -r requirements.txt

# 3. Tạo file cấu hình .env từ mẫu (tự kế thừa DB_PASS, JWT_ACCESS_SECRET từ backend_nestjs/.env)
Copy-Item .env.example .env

# 4. Nạp thử 60 đề tài mẫu + 7 hồ sơ GV vào kho Chroma cục bộ
.venv\Scripts\python.exe scripts/seed_chroma_sample.py

# 5. Chạy toàn bộ 12 ca kiểm thử tự động (D2 & D3)
.venv\Scripts\python.exe -m pytest -v

# 6. Khởi động AI Service ở cổng 3007
.venv\Scripts\uvicorn.exe app.main:app --host 0.0.0.0 --port 3007 --reload
```

Kiểm thử nhanh qua API Gateway (cổng `3000`, sau khi đăng nhập lấy `token` của `GV001` hoặc `admin`):
```powershell
$body = @{
  tenDeTai = "Phát triển trợ lý ảo hỏi đáp tuyển sinh đại học ứng dụng RAG và LLM"
  moTa = "Chatbot giải đáp quy chế tuyển sinh dựa trên kho vector và mô hình ngôn ngữ lớn."
  tuKhoa = "chatbot, RAG, LLM, tuyển sinh"
} | ConvertTo-Json

Invoke-RestMethod -Method Post `
  -Uri "http://localhost:3000/ai/kiem-tra-trung" `
  -Headers @{ Authorization = "Bearer <ACCESS_TOKEN>" } `
  -ContentType "application/json; charset=utf-8" `
  -Body $body
```

Kiểm thử luồng bất đồng bộ RabbitMQ (khi RabbitMQ + MySQL + AI Service đang chạy):
```powershell
.venv\Scripts\python.exe scripts/publish_fake_ev12.py
```

---

## 6. Tiến độ các đầu việc AI Service

- [x] **D1**: Nghiên cứu, xây dựng bộ 60 đề tài mẫu + 45 cặp đánh giá, benchmark 3 mô hình cục bộ, chốt mô hình và ngưỡng (`DUP_HIGH=0.80` / `DUP_MEDIUM=0.60`).
- [x] **D2**: Triển khai kho vector Chroma bền vững (2 collection `de_tai` và `chuyen_mon_giang_vien`), script nạp dữ liệu mẫu và kiểm thử `pytest`.
- [x] **D3**: Kiểm tra trùng (RAG) — `POST /ai/kiem-tra-trung`, `GET /ai/ket-qua-trung/:maDeTai`, xác thực JWT (GV/QTV), nhận EV-12 (`q.ai`) idempotent, lưu `KetQuaTuongDong` (`qldatn_ai`), phát EV-13 qua Outbox, nhận xét LLM kèm đường lui theo mẫu.
- [x] **D4**: Gợi ý thành viên hội đồng (`GET /ai/goi-y-hoi-dong`, QTV) — lọc xung đột lợi ích BR-20 (loại GVHD & cùng khoa), dựng hồ sơ chuyên môn từ `GET /de-tai?maGV=`, xếp hạng cosine, xử lý giảng viên ít dữ liệu kèm ghi chú, trả đúng 404/503.
- [x] **D5**: Nạp kho vector (`POST /ai/nap-kho`, QTV) đồng bộ từ Topic & Academic, hỗ trợ làm sạch dữ liệu mẫu trước khi nạp, chạy lại idempotent; kèm script `seed_demo_data_mysql.py` tạo dữ liệu demo đa khoa đồng bộ toàn hệ thống.
- [x] **D6**: Chịu lỗi liên dịch vụ — Topic Service (`de-tai.service.ts`) luôn nhận đề tài với `CHUA_KIEM_TRA` khi AI/RabbitMQ tắt, phát EV-12 vào `datn.events` và nhận EV-13 trên `q.topic` để cập nhật `MucTrung` & `DiemTuongDongMax`; AI Service có Outbox gửi bù EV-13, retry 3x + DLQ `q.ai.dlq`, và trả `503` chuẩn khi dịch vụ phụ thuộc lỗi.
- [x] **D7**: Bộ 21 ca kiểm thử tự động `pytest` (phủ D1–D6: trùng hẳn, gần giống, khác hẳn, kho trống, LLM bật/tắt/timeout, BR-20, Outbox/DLQ) + bộ Postman collection tại `docs/postman/khoa-ai-service.json`.
- [x] **D8**: Giao diện React — `DeTai.jsx` (nút Đồng bộ kho AI cho QTV, nút Kiểm tra trùng AI xem trước khi đề xuất, modal cảnh báo mức trùng khi QTV duyệt đề tài, bấm badge Trùng AI để xem chi tiết) và `HoiDong.jsx` (màn hình lập hội đồng kèm nút Gợi ý thành viên AI lọc BR-20).
