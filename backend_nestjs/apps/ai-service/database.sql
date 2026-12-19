-- Cơ sở dữ liệu AI Service (SOA-NCKH, cổng 3007)
-- Chạy một lần trong MySQL Workbench để khởi tạo CSDL qldatn_ai.

CREATE DATABASE IF NOT EXISTS qldatn_ai CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE qldatn_ai;

-- Bảng lưu lịch sử kết quả kiểm tra trùng lặp đề tài (FR-32, D3)
CREATE TABLE IF NOT EXISTS KetQuaTuongDong (
    MaKetQua INT PRIMARY KEY AUTO_INCREMENT,
    MaDeTai INT NULL,
    TenDeTai VARCHAR(255) NOT NULL,
    MucTrung VARCHAR(30) NOT NULL,
    DiemCaoNhat DECIMAL(5,4) NOT NULL DEFAULT 0.0000,
    DanhSachTuongDong JSON NOT NULL,
    NhanXet TEXT NOT NULL,
    NguonNhanXet VARCHAR(20) NOT NULL DEFAULT 'MAU',
    MoHinhEmbedding VARCHAR(150) NOT NULL,
    CorrelationId VARCHAR(64) NULL,
    NgayKiemTra DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY IX_KetQuaTuongDong_MaDeTai (MaDeTai),
    KEY IX_KetQuaTuongDong_MucTrung (MucTrung),
    KEY IX_KetQuaTuongDong_NgayKiemTra (NgayKiemTra),
    CONSTRAINT chk_kq_muc_trung CHECK (MucTrung IN ('THAP', 'TRUNG_BINH', 'CAO')),
    CONSTRAINT chk_kq_nguon CHECK (NguonNhanXet IN ('LLM', 'MAU'))
) CHARACTER SET utf8mb4;

-- Bảng theo dõi sự kiện đã xử lý để đảm bảo idempotent khi nhận từ RabbitMQ (q.ai)
CREATE TABLE IF NOT EXISTS ProcessedEvent (
    EventId VARCHAR(36) PRIMARY KEY,
    EventType VARCHAR(100) NOT NULL,
    ProcessedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) CHARACTER SET utf8mb4;

-- Bảng Outbox phát sự kiện EV-13 (KetQuaKiemTraTrung) tin cậy sang RabbitMQ
CREATE TABLE IF NOT EXISTS OutboxEvent (
    Id VARCHAR(36) PRIMARY KEY,
    EventType VARCHAR(100) NOT NULL,
    RoutingKey VARCHAR(100) NOT NULL,
    Payload TEXT NOT NULL,
    Status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    Attempts INT NOT NULL DEFAULT 0,
    LastError TEXT NULL,
    CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    SentAt DATETIME NULL,
    KEY IX_OutboxEvent_Status_CreatedAt (Status, CreatedAt)
) CHARACTER SET utf8mb4;
