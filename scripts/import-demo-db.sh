#!/usr/bin/env bash
# Nạp tệp demo-backup.sql vào container MySQL trên Cloud VM và tự động đồng bộ kho vector AI Chroma
# Cách dùng trên máy chủ Cloud (sau khi upload demo-backup.sql lên thư mục dự án):
#   chmod +x scripts/import-demo-db.sh
#   ./scripts/import-demo-db.sh demo-backup.sql

set -euo pipefail

SQL_FILE="${1:-demo-backup.sql}"
if [ ! -f "$SQL_FILE" ]; then
  echo "Không tìm thấy tệp SQL: $SQL_FILE"
  echo "Cách dùng: ./scripts/import-demo-db.sh demo-backup.sql"
  exit 1
fi

if [ -f .env ]; then
  # shellcheck disable=SC1091
  set -a; source .env; set +a
fi

MYSQL_PASS="${MYSQL_ROOT_PASSWORD:-root123456}"
ADMIN_U="${ADMIN_USER:-admin}"
ADMIN_P="${ADMIN_PASS:-admin123}"

DOCKER_CMD="docker"
if ! docker info >/dev/null 2>&1; then
  DOCKER_CMD="sudo docker"
fi

echo "[1/2] Đang nạp dữ liệu mẫu từ $SQL_FILE vào container soa-nckh-mysql..."
$DOCKER_CMD exec -i soa-nckh-mysql mysql -uroot -p"${MYSQL_PASS}" --default-character-set=utf8mb4 < "$SQL_FILE"
echo "  -> Đã nạp MySQL thành công!"

echo "[2/2] Đang đăng nhập admin và đồng bộ kho vector AI (POST /api/ai/nap-kho)..."
LOGIN_JSON=$(curl -fsS -X POST http://127.0.0.1/api/auth/login \
  -H "Content-Type: application/json" \
  -d "{\"username\":\"${ADMIN_U}\",\"password\":\"${ADMIN_P}\"}" || true)

TOKEN=$(printf '%s' "$LOGIN_JSON" | sed -n 's/.*"access_token":"\([^"]*\)".*/\1/p')
if [ -n "$TOKEN" ]; then
  SYNC_RES=$(curl -fsS -X POST http://127.0.0.1/api/ai/nap-kho \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer ${TOKEN}" \
    -d '{"lamSachTruoc":true,"napGiangVien":true}' || true)
  echo "  -> Kết quả đồng bộ kho AI: ${SYNC_RES}"
else
  echo "  -> Không tự đăng nhập được (có thể mật khẩu admin trong backup khác .env)."
  echo "  -> Hãy đăng nhập web bằng tài khoản admin -> vào trang Đề tài -> bấm nút 'Đồng bộ kho AI'!"
fi

echo ""
echo "Hoàn tất! Hệ thống trên Cloud đã có đầy đủ dữ liệu demo & kho AI Chroma."
