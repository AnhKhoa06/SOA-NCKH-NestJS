-- Chạy một lần trên CSDL Topic đã có trước khi khởi động bản mới.
USE qldatn_detai;

ALTER TABLE DeTai
    ADD COLUMN AiEventVersion INT NULL,
    ADD COLUMN AiEventOccurredAt DATETIME(3) NULL;

CREATE TABLE IF NOT EXISTS ProcessedEvent (
    EventId VARCHAR(36) PRIMARY KEY,
    EventType VARCHAR(100) NOT NULL,
    ProcessedAt DATETIME DEFAULT CURRENT_TIMESTAMP
) CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS DangKyBanSao (
    MaDangKy INT PRIMARY KEY,
    MaDeTai INT NOT NULL,
    TrangThai VARCHAR(30) NOT NULL,
    Version INT NOT NULL,
    OccurredAt DATETIME(3) NOT NULL,
    KEY IX_DangKyBanSao_DeTai_TrangThai (MaDeTai, TrangThai)
) CHARACTER SET utf8mb4;
