# Cập nhật SRS mục 10.2 & 7.11 — Hiện trạng triển khai cuối kỳ (22/12/2026)

Tài liệu này là bản cập nhật chuẩn hóa cho **Mục 10.2 (Bảng 84, Bảng 85)** và **Mục 7.11 (Đối chiếu 7 tính chất SOA)** trong file `docs/SRS_SOA-NCKH.docx` sau khi Nhóm 5 hoàn tất Giai đoạn 0 → Giai đoạn 5.

---

## 1. Bảng 84 (cập nhật) — Hiện trạng triển khai hệ thống SOA-NCKH

| Hạng mục | Trạng thái | Ghi chú triển khai thực tế |
| --- | --- | --- |
| Kho mã dạng monorepo (`apps/`, `libs/`) | Hoàn thành | 7 dịch vụ NestJS + 1 dịch vụ Python/FastAPI (`ai-service`), dùng chung `libs/common` và `libs/events`. |
| API Gateway (cổng 3000) | Hoàn thành | Định tuyến toàn bộ 7 dịch vụ, xác thực JWT + phân quyền theo ma trận SRS bảng 32, rate limit (100 req/phút/IP), `X-Correlation-Id`, CORS, ghi nhật ký truy cập, tổng hợp `GET /health` và Swagger tổng hợp `GET /api-docs`. |
| Auth Service (cổng 3004, `qldatn_auth`) | Hoàn thành | CSDL `TaiKhoan`, `RefreshToken`, `OutboxEvent`; đăng nhập không phân biệt hoa/thường, khóa tạm khi sai mật khẩu, xoay vòng refresh token, tạo hồ sơ + tài khoản 1 bước, bắt buộc đổi MK lần đầu, khóa/mở khóa, phát EV-10/EV-11. |
| Academic Service (`sinh-vien-service`, cổng 3001, `qldatn_sinhvien`) | Hoàn thành | Đầy đủ Khoa, Ngành, Lớp, Giảng viên, Sinh viên (GPA, xóa mềm, lọc/phân trang, tra cứu theo lô), nhập tệp Excel (`POST /sinh-vien/import`), phát EV-01/EV-11 qua Outbox. |
| Topic Service (`de-tai-service`, cổng 3002, `qldatn_detai`) | Cơ bản hoàn thành | Đầy đủ đề tài, đợt đề tài (tự động đóng/mở theo lịch), chuyển trạng thái nhiều bước (BR-19), nộp/xóa phiên bản hồ sơ PDF/DOCX, lập hội đồng kiểm tra xung đột lợi ích (BR-20), chốt hội đồng, chấm điểm theo trọng số và kết luận nghiệm thu (BR-21); đã nối EV-12/EV-13 với AI Service (`A6` đồng bộ `SoDaDuyet` qua EV-06..09 đang hoàn thiện nốt). |
| Registration Service (`dang-ky-service`, cổng 3003, `qldatn_dangky`) | Hoàn thành | Kiểm tra đủ 6 điều kiện đăng ký (BR-01..05, BR-18), ràng buộc duy nhất CSDL (`UQ_DangKy_SV_HieuLuc`), khóa dòng `SELECT ... FOR UPDATE` chống vượt chỉ tiêu khi duyệt đồng thời, từ chối bắt buộc lý do, phát EV-06..09/EV-11 qua Outbox. |
| Notification Service (`notification-service`, cổng 3005, `qldatn_thongbao`) | Hoàn thành | Hộp thư thông báo cá nhân + đánh dấu đã đọc, nhật ký hoạt động QTV, lịch nhắc hạn tự động, xử lý idempotent qua `SuKienDaXuLy`. |
| Report Service (`report-service`, cổng 3006, `qldatn_baocao`) | Hoàn thành | Bản sao đọc sự kiện + fallback kéo đủ trang từ dịch vụ nguồn, 4 màn hình báo cáo (Tổng quan theo vai trò, Thống kê đề tài, Thống kê sinh viên, Quy đổi giờ NCKH), xuất tệp Excel/CSV. |
| AI Service (`ai-service`, Python + FastAPI, cổng 3007, `qldatn_ai` + Chroma) | Hoàn thành | Thực nghiệm chọn mô hình embedding trên 60 đề tài mẫu (`paraphrase-multilingual-MiniLM-L12-v2`, ngưỡng `0.80 / 0.60`), kho vector Chroma 2 collection, kiểm tra trùng lặp bằng RAG (`POST /ai/kiem-tra-trung`, RabbitMQ EV-12/EV-13, LLM + fallback nhận xét theo mẫu), gợi ý thành viên hội đồng lọc BR-20 (`GET /ai/goi-y-hoi-dong`), nạp kho idempotent (`POST /ai/nap-kho`), 21/21 unit/integration test (`pytest`). |
| Hàng đợi thông điệp (`libs/events` + RabbitMQ) | Hoàn thành | Exchange `datn.events`, DLX `datn.events.dlx`, Outbox pattern, manual ACK + retry 3 lần + Dead-Letter Queue (`q.ai.dlq`, `q.topic.dlq`...), idempotent consumer. |
| Health check, Retry, Circuit Breaker | Hoàn thành | `ResilientHttpClient` (timeout 3s, retry GET 3 lần, circuit breaker); `HealthModule` (`GET /health` kèm ping MySQL) ở mọi dịch vụ và `GET /health` tổng hợp ở Gateway. |
| Swagger / OpenAPI 3.0 (FR-24) | Hoàn thành | Tất cả 7 dịch vụ công bố `/api-docs` & `/api-docs-json`; API Gateway tổng hợp toàn hệ thống tại `http://localhost:3000/api-docs` kèm bộ chọn theo từng dịch vụ. |
| Docker Compose toàn hệ thống | Hoàn thành | `docker-compose.yml` chạy đủ MySQL (tự khởi tạo 7 CSDL), RabbitMQ, 6 dịch vụ NestJS, AI Service, API Gateway và Frontend Nginx trên mạng nội bộ `soa-net`, chỉ mở cổng Gateway (`3000`) và Frontend (`5173`). |
| Giao diện web React (3 vai trò) | Hoàn thành | Khung phân quyền QTV/GV/SV và đầy đủ màn hình nghiệp vụ, gồm cảnh báo trùng AI, gợi ý hội đồng, chấm điểm nghiệm thu, báo cáo/xuất Excel, kéo xóa hồ sơ 70/30. |
| Kiểm thử tích hợp toàn hệ thống (SRS 9.3) | Hoàn thành | Bộ test `npm run test:e2e:full` (`scripts/e2e-full-srs.js`), `npm run test:e2e:soa`, 21 `pytest` của AI Service và bộ Postman trong `docs/postman/`. |

---

## 2. Bảng 85 (cập nhật) — Trạng thái các vấn đề còn mở (OI-01 → OI-09)

| Mã | Vấn đề ban đầu | Trạng thái (22/12/2026) | Kết quả / Ghi nhận |
| --- | --- | --- | --- |
| **OI-01** | Tên trường JSON chưa thống nhất (`MaSV` vs `maSV`) | **Đã giải quyết** | Chuẩn hóa toàn bộ JSON phản hồi sang `camelCase` trên tất cả 8 dịch vụ và frontend. |
| **OI-02** | Refresh token lưu trong bộ nhớ, chỉ một phiên admin | **Đã giải quyết** | Lưu băm token trong bảng `RefreshToken` (`qldatn_auth`), hỗ trợ nhiều người dùng và xoay vòng chống tái sử dụng. |
| **OI-03** | Dùng chung một máy chủ MySQL và tài khoản `root` | **Ghi nhận (phạm vi học phần)** | Đã tách 7 CSDL độc lập không khóa ngoại chéo; tách user MySQL giới hạn quyền theo dịch vụ là hướng mở rộng khi triển khai thực tế. |
| **OI-04** | Khóa JWT đối xứng HS256 dùng chung | **Ghi nhận (phạm vi học phần)** | Hoạt động ổn định với cùng `JWT_ACCESS_SECRET`; chuyển sang RS256 (JWKS) ở giai đoạn sản xuất. |
| **OI-05** | Quy tắc nghiệp vụ giả định (GPA thang 4, 1 SV / 1 đề tài) | **Đã cấu hình hóa** | Triển khai đầy đủ theo giả định A-01 → A-04; các ngưỡng đều cấu hình qua `.env`. |
| **OI-06** | RabbitMQ / MySQL chạy đơn bản sao (single instance) | **Ghi nhận (phạm vi học phần)** | Đã có volume bền vững, healthcheck và DLQ; triển khai cụm HA thuộc giai đoạn vận hành thực tế. |
| **OI-07** | Chưa chọn mô hình embedding và hiệu chỉnh ngưỡng trùng | **Đã giải quyết** | Đã thực nghiệm 3 mô hình trên 60 đề tài mẫu + 45 cặp gán nhãn (`paraphrase-multilingual-MiniLM-L12-v2`, đạt 100% Top-1/Accuracy, chốt ngưỡng `DUP_HIGH=0.80`, `DUP_MEDIUM=0.60`, ghi chi tiết tại `backend_nestjs/apps/ai-service/README.md`). |
| **OI-08** | Tham số giờ NCKH, trọng số điểm, số đề tài tối đa | **Đã cấu hình hóa** | Đưa toàn bộ `TOPIC_MAX_PER_GV`, `SCORE_WEIGHTS`, `PASS_SCORE`, `HOURS_GUIDE`, `HOURS_COUNCIL` vào `.env` để dễ điều chỉnh theo quy định từng năm. |
| **OI-09** | Nguồn dữ liệu thật của trường chưa được cấp | **Đã có phương án thay thế** | Có chức năng nhập Excel sinh viên (FR-05), script `seed:users` và `seed_demo_data_mysql.py` + `POST /ai/nap-kho` đồng bộ kho vector. |

---

## 3. Đối chiếu 7 tính chất SOA (Mục 7.11 — bản cập nhật cuối kỳ)

| Tính chất SOA | Mức đáp ứng hiện tại | Minh chứng triển khai |
| --- | --- | --- |
| 1. Liên kết lỏng (NFR-01) | **Đáp ứng đầy đủ** | 8 dịch vụ tách tiến trình, 7 CSDL độc lập, container hóa bằng `docker-compose.yml` trên mạng nội bộ `soa-net`. |
| 2. Sử dụng lại dịch vụ (NFR-04) | **Đáp ứng đầy đủ** | Registration, Topic, Report và AI Service đều tái sử dụng API của Academic/Topic qua HTTP chuyển tiếp JWT, không sao chép CSDL trực tiếp. |
| 3. Bất đồng bộ (NFR-05) | **Đáp ứng đầy đủ** | RabbitMQ (`datn.events`) + Outbox + Idempotent Consumer + DLQ (`@app/events` và `ai-service/app/rabbitmq.py`) cho EV-01, EV-06..13... |
| 4. Quản lý chính sách (NFR-06) | **Đáp ứng đầy đủ** | API Gateway tập trung xác thực JWT, ma trận phân quyền 3 vai trò, rate limit 100 req/phút, CORS, `X-Correlation-Id` và ghi nhật ký. |
| 5. Khả năng cộng tác (NFR-03) | **Đáp ứng đầy đủ** | REST/JSON `camelCase`, định dạng lỗi thống nhất (SRS 7.5), đa ngôn ngữ (NestJS + Python FastAPI), tài liệu OpenAPI 3.0 `/api-docs` tổng hợp tại Gateway. |
| 6. Dò tìm và ràng buộc động (NFR-07) | **Đáp ứng mức Docker DNS** | Trong Docker Compose, các dịch vụ định vị nhau bằng tên dịch vụ DNS nội bộ (`http://de-tai-service:3002`, `http://ai-service:3007`...) cấu hình qua biến môi trường; chưa dùng Consul/Eureka riêng. |
| 7. Tự phục hồi (NFR-08) | **Đáp ứng đầy đủ** | `ResilientHttpClient` (timeout 3s, retry GET 3 lần, circuit breaker), trả `503` giảm chức năng mượt mà, AI lỗi không chặn tạo đề tài (`CHUA_KIEM_TRA`), `GET /health` ở mọi dịch vụ và tổng hợp tại Gateway. |
