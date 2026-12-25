#!/usr/bin/env bash
# Script triển khai 1 lệnh toàn bộ hệ thống SOA-NCKH lên Ubuntu Cloud VM (Azure / GCP / DigitalOcean)
# Chạy tại thư mục gốc dự án:
#   chmod +x scripts/deploy-cloud.sh
#   ./scripts/deploy-cloud.sh

set -euo pipefail

echo "============================================================"
echo "  SOA-NCKH — Triển khai Production bằng Docker Compose"
echo "============================================================"

# 1. Cài Docker Engine + Compose plugin nếu máy ảo chưa có
if ! command -v docker >/dev/null 2>&1; then
  echo "[1/5] Máy chủ chưa có Docker -> Đang tự động cài Docker Engine..."
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER" || true
  echo "  -> Đã cài Docker xong."
else
  echo "[1/5] Đã có Docker: $(docker --version)"
fi

DOCKER_CMD="docker"
if ! docker info >/dev/null 2>&1; then
  DOCKER_CMD="sudo docker"
fi

# 2. Tạo file .env từ mẫu nếu chưa tồn tại (tự sinh JWT secret mạnh)
if [ ! -f .env ]; then
  echo "[2/5] Chưa có file .env -> Tạo từ .env.docker.example..."
  cp .env.docker.example .env
  RAND_ACCESS="$(openssl rand -hex 24 2>/dev/null || echo "soa-nckh-access-$(date +%s)")"
  RAND_REFRESH="$(openssl rand -hex 24 2>/dev/null || echo "soa-nckh-refresh-$(date +%s)")"
  sed -i "s|JWT_ACCESS_SECRET=.*|JWT_ACCESS_SECRET=${RAND_ACCESS}|g" .env
  sed -i "s|JWT_REFRESH_SECRET=.*|JWT_REFRESH_SECRET=${RAND_REFRESH}|g" .env
  echo "  -> Đã tạo .env với JWT secret ngẫu nhiên."
  echo "  -> (Tùy chọn) Mở file .env điền AI_LLM_ENABLED=true và AI_LLM_API_KEY=<Gemini key> rồi chạy lại script này."
else
  echo "[2/5] Đã có file .env -> Giữ nguyên cấu hình hiện tại."
fi

# 3. Build 3 image gốc (backend chung cho 7 dịch vụ NestJS, ai-service, frontend) rồi khởi động cả 11 container
echo "[3/5] Đang build 3 image gốc và khởi động 11 container (lần đầu mất khoảng 3-5 phút để tải image & PyTorch CPU)..."
$DOCKER_CMD compose -f docker-compose.yml -f docker-compose.prod.yml build api-gateway ai-service frontend
$DOCKER_CMD compose -f docker-compose.yml -f docker-compose.prod.yml up -d

# 4. Chờ API Gateway /health trả về sẵn sàng
echo "[4/5] Đang chờ các dịch vụ khởi động xong..."
READY=0
for i in $(seq 1 40); do
  if curl -fsS http://127.0.0.1/health >/tmp/soa_health.json 2>/dev/null; then
    UP_COUNT=$(grep -o '"status":"up"' /tmp/soa_health.json | wc -l || true)
    echo "  -> Lần kiểm tra $i/40: $UP_COUNT/7 dịch vụ đang hoạt động..."
    if [ "$UP_COUNT" -ge 7 ]; then
      READY=1
      break
    fi
  else
    echo "  -> Lần kiểm tra $i/40: đang chờ Gateway..."
  fi
  sleep 5
done

# 5. In đường dẫn truy cập
PUBLIC_IP=$(curl -fsS --max-time 3 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')

echo ""
echo "============================================================"
if [ "$READY" -eq 1 ]; then
  echo "  TRIỂN KHAI THÀNH CÔNG! Toàn bộ 7/7 dịch vụ đều UP!"
else
  echo "  HỆ THỐNG ĐÃ KHỞI ĐỘNG (một số dịch vụ nặng như AI Service có thể đang tải model lần đầu)."
  echo "  Kiểm tra lại sau 30 giây bằng: $DOCKER_CMD compose ps"
fi
echo "------------------------------------------------------------"
echo "  Giao diện Web     : http://${PUBLIC_IP}"
echo "  Swagger tổng hợp  : http://${PUBLIC_IP}/api-docs"
echo "  Health Check      : http://${PUBLIC_IP}/health"
echo "  Tài khoản mặc định: admin / admin123"
echo "============================================================"
