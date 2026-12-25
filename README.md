# SOA-NCKH — Hệ thống quản lý đề tài nghiên cứu khoa học (NestJS + React)

Đồ án môn **Kiến trúc hướng dịch vụ (SOA)** – Nhóm 5 (lớp K46D), giảng viên hướng dẫn: Võ Thị Mỹ.

Hệ thống (tên gọi **SOA-NCKH**) quản lý toàn bộ quy trình nghiên cứu khoa học của Khoa: học vụ (khoa, ngành, sinh viên, giảng viên), đề tài, đăng ký — duyệt đăng ký, thực hiện và nghiệm thu đề tài, thông báo, thống kê — báo cáo, và một dịch vụ **AI hỗ trợ** (kiểm tra đề tài trùng lặp bằng RAG, gợi ý thành viên hội đồng). Backend NestJS + MySQL, frontend React (Vite), kiến trúc SOA: mỗi dịch vụ một cổng và một cơ sở dữ liệu riêng, giao tiếp qua HTTP/REST, đi qua một API Gateway.

Tài liệu đặc tả yêu cầu phần mềm đầy đủ (SRS, chuẩn ISO/IEC/IEEE 29148): yêu cầu chức năng FR-01 → FR-33, phi chức năng NFR-01 → NFR-16, mô hình UML, phân tích kiến trúc SOA, mô hình dữ liệu, kiểm thử và ma trận truy vết — nằm trong tài liệu SRS của nhóm (`SRS_SOA-NCKH.docx`). Mã yêu cầu trong README này lấy theo tài liệu đó.

## Trạng thái hiện tại (cập nhật 22/12/2026)

Hệ thống đã hoàn thiện **8 dịch vụ** (7 dịch vụ NestJS + 1 dịch vụ Python/FastAPI), giao diện React 3 vai trò, RabbitMQ, Health check tổng hợp, Swagger tổng hợp và Docker Compose toàn hệ thống. Bản cập nhật đầy đủ cho **SRS mục 10.2** xem tại [`docs/CAP_NHAT_SRS_MUC_10_2.md`](docs/CAP_NHAT_SRS_MUC_10_2.md).

| Hạng mục                                                                                             | Trạng thái                                                                                                                                                                                    |
| ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tách monorepo NestJS (`apps/` + `libs/`)                                                             | Xong                                                                                                                                                                                          |
| Academic Service (`sinh-vien-service`), cổng 3001, CSDL `qldatn_sinhvien` (Khoa, Ngành, Lớp, GV, SV) | Xong (CRUD, lọc, phân trang, import Excel, xóa mềm, phát EV-01/EV-11 qua Outbox, giao diện đầy đủ)                                                                                            |
| Topic Service (`de-tai-service`), cổng 3002, CSDL `qldatn_detai`                                     | Xong lõi đề tài (A0–A5), đợt (B1), chuyển trạng thái (B2), nộp/xóa hồ sơ (B3), giao diện & kiểm thử (B4–B5), nối EV-12/EV-13 với AI; còn phần đồng bộ `SoDaDuyet` qua EV-06..09 (A6)         |
| Hội đồng nghiệm thu (thuộc `de-tai-service/src/hoi-dong`)                                            | Xong (B1–B8): lập hội đồng & kiểm tra xung đột lợi ích BR-20, chốt hội đồng (EV-15), chấm điểm theo trọng số, kết luận nghiệm thu (EV-16), tra cứu & giao diện kèm gợi ý AI                  |
| Registration Service (`dang-ky-service`), cổng 3003, CSDL `qldatn_dangky`                            | Xong nghiệp vụ đăng ký, duyệt/từ chối, khóa chỉ tiêu đồng thời (`FOR UPDATE`), phát sự kiện Outbox (EV-06..09, EV-11), giao diện theo vai trò                                                |
| Auth Service (`auth-service`), cổng 3004, CSDL `qldatn_auth`                                         | Xong (đăng nhập bằng mã, tạo hồ sơ + tài khoản 1 bước, đổi MK lần đầu, đặt lại MK, xoay vòng refresh token, phát EV-10/EV-11 qua Outbox)                                                      |
| Notification Service (`notification-service`), cổng 3005, CSDL `qldatn_thongbao`                     | Xong hộp thư thông báo, nhật ký hoạt động, nhắc hạn tự động & giao diện (`ThongBao.jsx`, `NhatKy.jsx`)                                                                                       |
| Report Service (`report-service`), cổng 3006, CSDL `qldatn_baocao`                                   | Xong API bản sao đọc + fallback đầy đủ trang, xuất Excel/CSV & 4 trang giao diện (`TongQuan`, `ThongKeDeTai`, `ThongKeSinhVien`, `GioNckh`)                                                  |
| **AI Service (cổng 3007, Python + FastAPI):** RAG kiểm tra trùng, gợi ý hội đồng                     | Xong (D1–D8): benchmark 60 đề tài (`paraphrase-multilingual-MiniLM-L12-v2`, ngưỡng `0.80/0.60`), kho Chroma 2 collection, RAG + RabbitMQ EV-12/EV-13 + LLM/Mẫu, gợi ý hội đồng BR-20, 21 `pytest` |
| API Gateway (cổng 3000) & thư viện dùng chung (`libs/common`, `libs/events`)                         | Xong: proxy, JWT + phân quyền 3 vai trò, rate limit, `X-Correlation-Id`, CORS, `ResilientHttpClient`, Outbox/DLQ RabbitMQ, **`GET /health` tổng hợp**, **Swagger `/api-docs` tổng hợp**       |
| **Docker Compose toàn hệ thống & Kiểm thử E2E (Giai đoạn 5 — E1→E4)**                                | Xong: `docker-compose.yml` (MySQL + RabbitMQ + 8 dịch vụ + Frontend, mạng nội bộ chỉ mở cổng 3000 & 5173), `docker-compose.dev.yml`, kịch bản kiểm thử `npm run test:e2e:full` (SRS 9.3)       |

## Kiến trúc hệ thống (theo SRS) — 8 dịch vụ

```
Postman / Frontend React (:5173)
   │  HTTP/REST (JSON, Bearer JWT)
   ▼
API Gateway                 :3000 ── điểm vào chung: định tuyến, JWT & RBAC, rate limit, /health & /api-docs tổng hợp
   ├──► auth-service            :3004 ── CSDL qldatn_auth (tài khoản, refresh token xoay vòng)
   ├──► academic-service        :3001 ── CSDL qldatn_sinhvien (khoa, ngành, lớp, sinh viên, giảng viên)
   ├──► topic-service           :3002 ── CSDL qldatn_detai (đề tài, đợt, hồ sơ, hội đồng, chấm điểm)
   ├──► registration-service    :3003 ── CSDL qldatn_dangky (đăng ký, khóa chỉ tiêu đồng thời)
   ├──► notification-service    :3005 ── CSDL qldatn_thongbao (thông báo, nhật ký hoạt động, nhắc hạn)
   ├──► report-service          :3006 ── CSDL qldatn_baocao (thống kê, xuất Excel/CSV, quy đổi giờ NCKH)
   └──► ai-service (Python)     :3007 ── CSDL qldatn_ai + ChromaDB (kiểm tra trùng RAG, gợi ý hội đồng)
              │
              ├── HTTP nội bộ (chuyển tiếp Authorization & X-Correlation-Id):
              │   registration → academic, topic | topic → academic, registration | ai → topic, academic
              └── RabbitMQ (datn.events + Outbox + DLQ):
                  EV-01, EV-06..13, EV-15..16 giao tiếp bất đồng bộ giữa các dịch vụ
```

Nguyên tắc đang áp dụng (chi tiết ở Chương 7 của SRS):

- Mỗi dịch vụ là một tiến trình/container riêng: `main.ts` (hoặc `app/main.py`), `.env`, cổng và CSDL riêng. Không khóa ngoại giữa các CSDL.
- Dịch vụ không đọc CSDL của dịch vụ khác, chỉ gọi qua API hoặc trao đổi sự kiện qua RabbitMQ (NFR-04, NFR-05).
- `libs/common` chứa mã hạ tầng dùng chung (`JwtAuthGuard`, `RolesGuard`, `@Public()`, `@Roles()`, `@CurrentUser()`, `AllExceptionsFilter`, `ResilientHttpClient`, `HealthModule`, `setupSwagger`), không chứa entity nghiệp vụ; `libs/events` cung cấp Outbox, Idempotent Consumer và DLQ cho RabbitMQ.
- AI Service chỉ **gợi ý**, không tự quyết định thay con người (BR-22): kiểm tra trùng và gợi ý hội đồng đều cần người duyệt lại.

## Các dịch vụ (tên hiện tại trong mã nguồn → tên đích theo SRS)

| Tên trong mã nguồn hiện tại | Tên đích (SRS)       | Cổng | CSDL                               | Phụ trách          |
| --------------------------- | -------------------- | ---- | ---------------------------------- | ------------------ |
| `apps/api-gateway`          | API Gateway          | 3000 | không có                           | Nhóm               |
| `apps/sinh-vien-service`    | Academic Service     | 3001 | `qldatn_sinhvien`                  | Khương             |
| `apps/de-tai-service`       | Topic Service        | 3002 | `qldatn_detai`                     | Khang              |
| `apps/dang-ky-service`      | Registration Service | 3003 | `qldatn_dangky`                    | Khoa (nhóm trưởng) |
| `apps/auth-service`         | Auth Service         | 3004 | `qldatn_auth`                      | Nhóm               |
| `apps/notification-service` | Notification Service | 3005 | `qldatn_thongbao`                  | Lịch               |
| `apps/report-service`       | Report Service       | 3006 | `qldatn_baocao`                    | Huy                |
| `apps/ai-service`           | AI Service           | 3007 | `qldatn_ai` + kho vector Chroma    | Khoa (nhóm trưởng) |

Lưu ý tên database vẫn giữ tiền tố `qldatn_` (viết tắt cũ của "quản lý đồ án tốt nghiệp") dù đề tài đã đổi tên — việc đổi tiền tố database là tùy chọn, không bắt buộc, nhóm có thể giữ nguyên để đỡ phải sửa lại mọi cấu hình `.env`, `database.sql` đã có.

## Cấu trúc dự án

```
SOA-NCKH-NestJS/
├── backend_nestjs/
│   ├── Dockerfile                   # Image dùng chung cho 7 dịch vụ NestJS
│   ├── apps/
│   │   ├── api-gateway/             # Cổng 3000 — Gateway, /health & /api-docs tổng hợp
│   │   ├── auth-service/            # Cổng 3004 — Xác thực JWT & quản lý tài khoản
│   │   ├── sinh-vien-service/       # Cổng 3001 — Academic Service
│   │   ├── de-tai-service/          # Cổng 3002 — Topic Service (đề tài, đợt, hồ sơ, hội đồng)
│   │   ├── dang-ky-service/         # Cổng 3003 — Registration Service
│   │   ├── notification-service/    # Cổng 3005 — Notification Service
│   │   ├── report-service/          # Cổng 3006 — Report Service
│   │   └── ai-service/              # Cổng 3007 — AI Service (Python + FastAPI + ChromaDB + Dockerfile)
│   ├── libs/
│   │   ├── common/                  # Guard, Roles, Filter lỗi, HTTP Client, Health, Swagger
│   │   └── events/                  # RabbitMQ Outbox, Idempotent Consumer, DLQ
│   ├── scripts/                     # seed-users.js, e2e-soa.js, e2e-full-srs.js
│   ├── .env.example
│   ├── nest-cli.json
│   └── tsconfig.json
├── frontend_react/                  # Giao diện React (Vite + Nginx Dockerfile) theo 3 vai trò
├── docs/
│   ├── SRS_SOA-NCKH.docx            # Tài liệu đặc tả yêu cầu phần mềm đầy đủ
│   ├── CAP_NHAT_SRS_MUC_10_2.md     # Bản cập nhật Bảng 84, Bảng 85 (OI-01→09) & 7 tính chất SOA
│   └── postman/                     # Bộ collection Postman kiểm thử các dịch vụ
├── docker-compose.yml               # Triển khai toàn hệ thống (mạng nội bộ, chỉ mở cổng 3000 & 5173)
├── docker-compose.dev.yml           # Override mở cổng RabbitMQ (5672/15672) khi dev cục bộ
├── .env.docker.example              # Mẫu biến môi trường tùy chọn cho Docker Compose
└── phancong.md                      # Phân công công việc và tiến độ từng thành viên
```

## Đối chiếu 7 tính chất SOA (mức hiện tại, xem Chương 7.11 của SRS để biết mức đích)

| Tính chất                            | Mức hiện tại          | Ghi chú                                                                                                                         |
| ------------------------------------ | --------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| 1. Liên kết lỏng (NFR-01)            | Đáp ứng đầy đủ        | 8 dịch vụ, 7 CSDL độc lập, container hóa bằng `docker-compose.yml` trên mạng nội bộ `soa-net`.                                  |
| 2. Sử dụng lại dịch vụ (NFR-04)      | Đáp ứng đầy đủ        | Registration, Topic, Report và AI tái sử dụng API của Academic/Topic qua HTTP, không đọc chéo CSDL.                             |
| 3. Bất đồng bộ (NFR-05)              | Đáp ứng đầy đủ        | RabbitMQ (`datn.events`), Outbox, Idempotent Consumer, DLQ (`@app/events` + `ai-service/app/rabbitmq.py`).                      |
| 4. Quản lý chính sách (NFR-06)       | Đáp ứng đầy đủ        | Gateway tập trung JWT, phân quyền 3 vai trò, rate limit, CORS, `X-Correlation-Id` và ghi nhật ký; dịch vụ vẫn kiểm tra lại.     |
| 5. Khả năng cộng tác (NFR-03)        | Đáp ứng đầy đủ        | REST/JSON `camelCase`, NestJS + Python FastAPI, định dạng lỗi thống nhất và **OpenAPI 3.0 / Swagger `/api-docs`** tại Gateway.  |
| 6. Dò tìm và ràng buộc động (NFR-07) | Đáp ứng mức Docker DNS| Dịch vụ định vị qua DNS nội bộ của Docker Compose + biến môi trường (chưa dùng Consul/Eureka riêng).                            |
| 7. Tự phục hồi (NFR-08)              | Đáp ứng đầy đủ        | `ResilientHttpClient` (timeout 3s, retry GET, circuit breaker), `GET /health` từng dịch vụ và tổng hợp tại Gateway, trả 503.    |

## Yêu cầu môi trường

- **Cách 1 (khuyên dùng — Docker Compose):** chỉ cần Docker Desktop.
- **Cách 2 (chạy cục bộ từng dịch vụ):** Node.js (LTS), Python 3.11+, MySQL 8, Docker Desktop (cho RabbitMQ) và Git.

## Hướng dẫn chạy nhanh bằng Docker Compose (E1)

Chạy toàn bộ hệ thống (MySQL tự khởi tạo 7 CSDL + RabbitMQ + 6 dịch vụ NestJS + AI Service + API Gateway + Frontend React) trên mạng nội bộ `soa-net` — **chỉ mở cổng `3000` (Gateway) và `5173` (Frontend)**:

```powershell
# (Tùy chọn) Copy cấu hình mẫu để tùy biến mật khẩu / khóa bí mật:
# Copy-Item .env.docker.example .env

docker compose up -d --build
```

Sau khi các container lên trạng thái `healthy`, mở trình duyệt:
- **Giao diện web (React):** http://localhost:5173
- **Swagger tổng hợp (FR-24):** http://localhost:3000/api-docs
- **Health check tổng hợp (E2):** http://localhost:3000/health

> **Mẹo khi lập trình cục bộ (chỉ bật RabbitMQ trên Docker, chạy các service trực tiếp trên máy):**
> ```powershell
> docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d rabbitmq
> ```
> Giao diện quản trị RabbitMQ: http://localhost:15672 (`guest` / `guest`).

### Triển khai Production lên Cloud VM (1 cổng 80 duy nhất — Đợt 3)

Để triển khai lên máy chủ Cloud miễn phí (Azure for Students / DigitalOcean / GCP Free Trial) với Nginx tự reverse-proxy `/api/*`, `/health`, `/api-docs` sang API Gateway:

```bash
chmod +x scripts/deploy-cloud.sh scripts/import-demo-db.sh
./scripts/deploy-cloud.sh
```

Xem hướng dẫn chi tiết từng bước (tạo VM miễn phí, xuất/nạp dữ liệu demo `scripts/export-demo-db.js`, bật Gemini LLM thật) tại [docs/HUONG_DAN_DEPLOY_CLOUD.md](docs/HUONG_DAN_DEPLOY_CLOUD.md).

## Hướng dẫn chạy cục bộ từng dịch vụ (sau khi clone)

1. **Clone và cài thư viện:**

```
git clone https://github.com/AnhKhoa06/SOA-NCKH-NestJS.git
cd SOA-NCKH-NestJS/backend_nestjs
npm install

cd ../frontend_react
npm install
```

2. **Tạo đủ 7 CSDL trong MySQL:** mở MySQL Workbench, chạy lần lượt `database.sql` của 7 dịch vụ:
   - `backend_nestjs/apps/auth-service/database.sql` (`qldatn_auth`)
   - `backend_nestjs/apps/sinh-vien-service/database.sql` (`qldatn_sinhvien`)
   - `backend_nestjs/apps/de-tai-service/database.sql` (`qldatn_detai`)
   - `backend_nestjs/apps/dang-ky-service/database.sql` (`qldatn_dangky`)
   - `backend_nestjs/apps/notification-service/database.sql` (`qldatn_thongbao`)
   - `backend_nestjs/apps/report-service/database.sql` (`qldatn_baocao`)
   - `backend_nestjs/apps/ai-service/database.sql` (`qldatn_ai`)

3. **Tạo file cấu hình** (không commit `.env`):
   - `backend_nestjs/.env` từ `.env.example` (`DB_PASS`, `ADMIN_USER`, `ADMIN_PASS`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `RABBITMQ_URL`).
   - `apps/<dịch-vụ>/.env` từ `.env.example` tương ứng (kể cả `apps/ai-service/.env` phải dùng chung `JWT_ACCESS_SECRET`).

4. **Khởi động hệ thống theo thứ tự:**

   - **RabbitMQ** (ở thư mục gốc `SOA-NCKH-NestJS`):
     ```powershell
     docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d rabbitmq
     ```
   - **7 dịch vụ NestJS** (trong `backend_nestjs`, mỗi dịch vụ 1 terminal):
     ```powershell
     npx nest start auth-service          # 3004
     npx nest start sinh-vien-service     # 3001
     npx nest start de-tai-service        # 3002
     npx nest start dang-ky-service       # 3003
     npx nest start notification-service  # 3005
     npx nest start report-service        # 3006
     npx nest start api-gateway           # 3000
     ```
   - **AI Service (Python, cổng 3007)** (trong `backend_nestjs/apps/ai-service`, chi tiết cài `.venv` xem `apps/ai-service/README.md`):
     ```powershell
     .venv\Scripts\uvicorn.exe app.main:app --host 0.0.0.0 --port 3007
     ```
   - **Frontend React (cổng 5173)** (trong `frontend_react`):
     ```powershell
     npm run dev
     ```

5. **Điểm truy cập nhanh sau khi khởi động:**
   - **Web ứng dụng:** http://localhost:5173
   - **Health check tổng hợp:** http://localhost:3000/health *(đạt khi `status: "ok"`, `up: 7`)*
   - **Swagger tổng hợp (FR-24):** http://localhost:3000/api-docs
   - **RabbitMQ Management:** http://localhost:15672 (`guest` / `guest`)

6. **Lấy token & kiểm thử:** `POST http://localhost:3000/auth/login` với `{ "username", "password" }`, gửi kèm `Authorization: Bearer <access_token>` cho các request sau — gọi qua cổng **3000** (Gateway).

   Lần chạy đầu, Auth Service tự tạo các tài khoản thử trong bảng `TaiKhoan` (khi bảng còn trống): `admin` / `QTV001` (QTV, mật khẩu từ `ADMIN_PASS`, mặc định `admin123`), `GV001` (GV), `SV001` và `SV002` (SV). Mật khẩu các tài khoản GV/SV mẫu là `Test@12345` (đổi bằng biến `SEED_PASSWORD`). Đăng nhập bằng mã đăng nhập không phân biệt hoa/thường (`sv001` hay `SV001` đều hợp lệ).

   Để nạp hàng loạt từ file mẫu `backend_nestjs/seeds/users.sample.csv` (idempotent, chạy nhiều lần không nhân đôi):

   ```powershell
   cd backend_nestjs
   npm run seed:users
   ```

   Để chạy kiểm thử E2E toàn hệ thống theo SRS mục 9.3 (yêu cầu Gateway `3000` và các dịch vụ đang chạy):

   ```powershell
   cd backend_nestjs
   npm run test:e2e:full
   ```

   Hoặc kịch bản E2E lõi (Auth + Academic + Topic + Registration):

   ```powershell
   cd backend_nestjs
   npm run test:e2e:soa
   ```

## Giới hạn đã biết

- Topic Service còn nốt đầu việc `A6` (nhận sự kiện `EV-06..09` cập nhật bản sao hiển thị `SoDaDuyet`); phần `EV-12/EV-13` với AI Service đã hoàn thiện.
- Trong phạm vi học phần, các dịch vụ định vị nhau qua Docker DNS và `.env` (chưa tách sổ đăng ký dịch vụ Consul/Eureka riêng); MySQL và RabbitMQ chạy đơn bản sao.
- Xem bản cập nhật đầy đủ các vấn đề còn mở (OI-01 → OI-09) cho SRS mục 10.2 tại [`docs/CAP_NHAT_SRS_MUC_10_2.md`](docs/CAP_NHAT_SRS_MUC_10_2.md).

## Lộ trình thực hiện (đối chiếu SRS mục 10.3)

- [x] **Giai đoạn 0:** Nền tảng SOA (`libs/common`, `libs/events`, JWT/RBAC, API Gateway, Auth Service, khung React 3 vai trò).
- [x] **Giai đoạn 1:** Academic Service (khoa, ngành, lớp, giảng viên, sinh viên, GPA, import Excel), Topic Service lõi, Registration Service (duyệt & khóa chỉ tiêu), khung Notification & Report.
- [x] **Giai đoạn 2:** RabbitMQ (`datn.events`, Outbox, Idempotent Consumer, DLQ), Notification hộp thư/nhật ký, Report bản sao đọc *(còn nốt mục `A6` cập nhật `SoDaDuyet` phía Topic Service)*.
- [x] **Giai đoạn 3:** Đợt đề tài, trạng thái nhiều bước, nộp/xóa hồ sơ, hội đồng nghiệm thu & chấm điểm theo trọng số, nhắc hạn tự động, quy đổi giờ NCKH.
- [x] **Giai đoạn 4:** AI Service (Python + FastAPI + ChromaDB) — thực nghiệm embedding, RAG kiểm tra đề tài trùng, gợi ý thành viên hội đồng (BR-20, BR-22).
- [x] **Giai đoạn 5:** `/health` từng dịch vụ & tổng hợp ở Gateway, Swagger `/api-docs` tổng hợp (FR-24), Docker Compose toàn hệ thống, kịch bản kiểm thử E2E theo SRS 9.3.

Chi tiết từng đầu việc, người phụ trách và tiến độ nằm trong [`phancong.md`](phancong.md).

## Quy tắc làm việc nhóm

- Mỗi người chỉ sửa dịch vụ của mình. Phần dùng chung (`libs/common`, `apps/api-gateway`, `nest-cli.json`, `tsconfig.json`, `frontend_react/src/api.js`) do nhóm trưởng sửa.
- Tên biến môi trường và cổng đặt trong `.env`, không ghi cứng trong mã.
- Mọi quyết định/thay đổi về đặc tả phải đối chiếu với tài liệu SRS (`docs/SRS_SOA-NCKH.docx`) trước khi code.
- Việc của mỗi người ghi trong `phancong.md`; làm xong đầu việc nào thì tick vào file đó trong Pull Request của mình.

## Lưu ý về Git

- Không đẩy `node_modules/` và `.env`. Chỉ commit `.env.example`.
- Làm việc trên nhánh riêng, mở Pull Request vào `main`.
- Trước khi làm việc luôn `git pull`. Gặp conflict thì dừng lại và hỏi nhóm.

```
git add <đúng file mình sửa>
git commit -m "mô tả ngắn"
git pull --rebase --autostash
git push
```
