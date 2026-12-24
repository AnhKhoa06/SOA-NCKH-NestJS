CREATE DATABASE IF NOT EXISTS qldatn_dangky;
USE qldatn_dangky;

CREATE TABLE DangKy (
    MaDangKy INT PRIMARY KEY AUTO_INCREMENT,
    MaSV VARCHAR(20) NOT NULL,
    MaDeTai INT NOT NULL,
    NgayDangKy DATETIME DEFAULT CURRENT_TIMESTAMP,
    TrangThai VARCHAR(20) NOT NULL DEFAULT 'CHO_DUYET',
    VaiTroNhom VARCHAR(20) NOT NULL DEFAULT 'THANH_VIEN',
    LyDoTuChoi VARCHAR(500) NULL,
    -- 1 khi đăng ký còn hiệu lực, NULL khi không; kết hợp UNIQUE để mỗi SV tối đa một đăng ký còn hiệu lực (BR-05)
    HieuLuc TINYINT GENERATED ALWAYS AS (CASE WHEN TrangThai IN ('CHO_DUYET', 'DA_DUYET') THEN 1 ELSE NULL END) STORED,
    UNIQUE KEY UQ_DangKy_SV_HieuLuc (MaSV, HieuLuc),
    KEY IX_DangKy_DeTai_TrangThai (MaDeTai, TrangThai)
);

-- Dòng khóa dùng khi duyệt đăng ký (B5): SELECT ... FOR UPDATE
CREATE TABLE ChiTieuDeTai (
    MaDeTai INT PRIMARY KEY,
    SoDaDuyet INT NOT NULL DEFAULT 0
);

-- Bảng Outbox phát sự kiện sang RabbitMQ (B7)
CREATE TABLE IF NOT EXISTS OutboxEvent (
    Id VARCHAR(36) PRIMARY KEY,
    EventType VARCHAR(100) NOT NULL,
    RoutingKey VARCHAR(100) NOT NULL,
    Payload TEXT NOT NULL,
    Status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    Attempts INT NOT NULL DEFAULT 0,
    LastError TEXT NULL,
    CreatedAt DATETIME DEFAULT CURRENT_TIMESTAMP,
    SentAt DATETIME NULL,
    KEY IX_OutboxEvent_Status_CreatedAt (Status, CreatedAt)
);