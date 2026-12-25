# Hướng dẫn Deploy hệ thống SOA-NCKH lên Cloud miễn phí (Đợt 3)

> **Mục tiêu:** Triển khai toàn bộ 11 container Docker (MySQL 8, RabbitMQ, 6 dịch vụ NestJS, AI Service PyTorch + ChromaDB, API Gateway, Frontend Nginx) lên 1 máy chủ Cloud miễn phí (0 đồng), truy cập bằng **1 link duy nhất (cổng 80)**, sẵn sàng demo mượt trước hội đồng ngày **14/01/2027**.
> **Ưu điểm cho máy yếu:** Toàn bộ Docker chạy trên RAM/SSD của máy chủ Cloud (8 GB RAM). Laptop của bạn lúc bảo vệ **không cần bật Docker Desktop hay terminal** — chỉ mở Chrome vào link web!

---

## Bước 1 — Tạo máy ảo Ubuntu miễn phí (chọn 1 trong 3 hãng)

### Lựa chọn 1 (Khuyên dùng số 1 cho SV): **Azure for Students (\$100 / 12 tháng, KHÔNG cần thẻ Visa)**
1. Vào [https://azure.microsoft.com/free/students/](https://azure.microsoft.com/free/students/) → bấm **Start free** → đăng nhập và xác minh bằng email sinh viên `.edu.vn` (hoặc GitHub Student Pack).
2. Vào **Azure Portal** → **Virtual machines** → **Create → Azure virtual machine**:
   - **Resource group:** Create new → `rg-soa-nckh`
   - **Virtual machine name:** `vm-soa-nckh`
   - **Region:** `Southeast Asia` (Singapore — ping về Việt Nam rất nhanh)
   - **Image:** `Ubuntu Server 24.04 LTS - x64 Gen2`
   - **Size:** `Standard_B2ms` (**2 vCPU, 8 GiB RAM**, ~\$60/tháng — dùng 3 tuần tới ngày thi 14/01/2027 chỉ hết ~\$42, vẫn dư hơn nửa trong \$100 credit)
   - **Authentication type:** chọn `Password` cho dễ nhớ (vd user `azureuser`, mật khẩu mạnh 12+ ký tự)
   - **Public inbound ports:** tick **`SSH (22)`** và **`HTTP (80)`** *(tick thêm `HTTPS (443)` nếu muốn gắn tên miền sau)*
   - Tab **Disks**: OS disk size tối thiểu **30 GiB SSD**
3. Bấm **Review + create** → **Create** → đợi ~1 phút → vào trang VM copy **`Public IP address`** (ví dụ `20.205.xxx.xxx`).

### Lựa chọn 2: **DigitalOcean qua GitHub Student Pack (\$200 / 60 ngày)**
- Tạo **Droplet**: Region `Singapore`, Image `Ubuntu 24.04 LTS`, Plan **Basic Regular 8 GB RAM / 2 vCPU** (~\$48/tháng), Authentication `Password` → lấy `IPv4`.

### Lựa chọn 3: **Google Cloud Free Trial (\$300 / 90 ngày)** *(cần thẻ Visa/MasterCard xác minh, không tự trừ tiền)*
- Vào **Compute Engine → VM instances → Create instance**:
  - Region: `asia-southeast1 (Singapore)`
  - Machine type: `e2-standard-2` (**2 vCPU, 8 GB RAM**)
  - Boot disk: `Ubuntu 24.04 LTS`, `30 GB`
  - Firewall: tick **`Allow HTTP traffic`** (và **`Allow HTTPS traffic`** nếu muốn) → lấy **`External IP`**.

---

## Bước 2 — Xuất dữ liệu demo chuẩn từ máy Windows của bạn (tùy chọn nhưng RẤT NÊN LÀM)

Trên máy tính cá nhân của bạn (đang có sẵn 12 Khoa QNU, 11 Giảng viên, 33 đề tài, đề tài `#25` nghiệm thu 8.47 + kinh phí 3,6 triệu, `#15` quá hạn, `#19` sắp đến hạn), mở PowerShell tại thư mục gốc `bai-giua-ky-soa`:

```powershell
node scripts/export-demo-db.js
```

Lệnh này tạo tệp `demo-backup.sql` (đã nằm trong `.gitignore`, không bị đẩy lên GitHub).

---

## Bước 3 — SSH vào máy chủ Cloud và chạy đúng 1 lệnh deploy

Mở PowerShell trên Windows, kết nối vào VM (thay `azureuser` và `20.205.xxx.xxx` bằng user & IP thật của bạn):

```powershell
ssh azureuser@20.205.xxx.xxx
```

Trong cửa sổ SSH của máy chủ Ubuntu, gõ lần lượt 3 lệnh:

```bash
git clone https://github.com/AnhKhoa06/SOA-NCKH-NestJS.git
cd SOA-NCKH-NestJS
chmod +x scripts/deploy-cloud.sh scripts/import-demo-db.sh
./scripts/deploy-cloud.sh
```

Script tự động làm trọn gói:
1. Cài **Docker Engine + Docker Compose** nếu máy ảo chưa có.
2. Tạo tệp `.env` với chuỗi bí mật JWT ngẫu nhiên.
3. Build & khởi động toàn bộ **11 container** bằng cấu hình production (`docker-compose.yml` + `docker-compose.prod.yml`):
   - **Frontend Nginx** chạy thẳng trên **cổng `80`** và tự reverse-proxy `/api/*`, `/health`, `/api-docs` sang `api-gateway:3000` (không lỗi CORS, không cần mở nhiều cổng).
4. Đợi toàn bộ 7/7 dịch vụ `UP` và in ra 3 đường link truy cập!

---

## Bước 4 — Nạp dữ liệu demo & bật AI Gemini thật (nếu muốn)

### 4.1. Đẩy tệp `demo-backup.sql` từ máy Windows lên máy chủ Cloud
Mở 1 cửa sổ PowerShell mới trên Windows (tại thư mục gốc `bai-giua-ky-soa`):

```powershell
scp demo-backup.sql azureuser@20.205.xxx.xxx:~/SOA-NCKH-NestJS/
```

Sau đó quay lại cửa sổ SSH trên máy chủ Ubuntu chạy:

```bash
cd ~/SOA-NCKH-NestJS
./scripts/import-demo-db.sh demo-backup.sql
```

Lệnh này tự nạp đủ 7 CSDL MySQL **và tự gọi `/api/ai/nap-kho`** để kho vector Chroma nạp đủ 33 đề tài + 11 giảng viên!

### 4.2. Bật Gemini LLM thật trên Cloud (tùy chọn)
Trong cửa sổ SSH trên máy chủ Ubuntu:

```bash
nano .env
```

Sửa 3 dòng cuối thành:
```env
AI_LLM_ENABLED=true
AI_LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
AI_LLM_API_KEY=<dán-Gemini-API-Key-của-bạn>
AI_LLM_MODEL=gemini-3.5-flash-lite
```

Lưu lại (`Ctrl+O` → `Enter` → `Ctrl+X`), rồi khởi động lại đúng container `ai-service`:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d ai-service
```

---

## Bước 5 — Kiểm tra & Cập nhật code khi cần

- **Truy cập từ bất kỳ máy tính / điện thoại nào:**
  - Web hệ thống: `http://<PUBLIC_IP>`
  - Swagger tổng hợp (FR-24): `http://<PUBLIC_IP>/api-docs`
  - Health Check 7 dịch vụ: `http://<PUBLIC_IP>/health`
- **Khi nhóm sửa code và push lên GitHub**, chỉ cần SSH vào VM chạy:
  ```bash
  cd ~/SOA-NCKH-NestJS
  git pull origin main
  ./scripts/deploy-cloud.sh
  ```
- **Xem log nếu dịch vụ nào gặp lỗi:**
  ```bash
  docker compose -f docker-compose.yml -f docker-compose.prod.yml ps
  docker logs -f soa-nckh-gateway --tail 50
  docker logs -f soa-nckh-ai --tail 50
  ```

---

## Lưu ý sau ngày bảo vệ (14/01/2027)
- Sau khi bảo vệ xong, vào trang quản trị Cloud (Azure / GCP / DigitalOcean) bấm **Delete Resource Group (`rg-soa-nckh`)** hoặc **Delete VM** để dừng trừ credit miễn phí.
