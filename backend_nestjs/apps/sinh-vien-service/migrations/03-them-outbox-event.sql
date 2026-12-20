USE qldatn_sinhvien;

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
) CHARACTER SET utf8mb4;
