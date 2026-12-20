USE qldatn_detai;

-- B1, B3, B4, B5, B6: Mở rộng bảng HoiDong và tạo bảng DiemNghiemThu (Khương)
-- Tham số môi trường liên quan trong apps/de-tai-service/.env:
--   COUNCIL_MIN_MEMBERS=3
--   SCORE_WEIGHTS=NOI_DUNG:0.2,PHUONG_PHAP:0.2,KET_QUA:0.4,BAO_CAO:0.2
--   PASS_SCORE=5.0

ALTER TABLE HoiDong
    ADD COLUMN NgayHop DATETIME NULL AFTER NgayThanhLap,
    ADD COLUMN DiaDiem VARCHAR(255) NULL AFTER NgayHop,
    ADD COLUMN TrangThai VARCHAR(30) NOT NULL DEFAULT 'NHAP' AFTER DiaDiem,
    ADD COLUMN LyDoNgoaiLe VARCHAR(500) NULL AFTER TrangThai,
    ADD COLUMN DiemTrungBinh DECIMAL(4,2) NULL AFTER LyDoNgoaiLe,
    ADD COLUMN KetLuan VARCHAR(30) NULL AFTER DiemTrungBinh,
    ADD COLUMN SoLanChinhSua INT NOT NULL DEFAULT 0 AFTER KetLuan,
    ADD COLUMN NgayChot DATETIME NULL AFTER SoLanChinhSua,
    ADD COLUMN NgayChotDiem DATETIME NULL AFTER NgayChot,
    ADD KEY IX_HoiDong_MaDeTai (MaDeTai),
    ADD KEY IX_HoiDong_TrangThai (TrangThai);

ALTER TABLE ThanhVienHoiDong
    ADD UNIQUE KEY UQ_ThanhVien_HoiDong_GV (MaHoiDong, MaGV);

CREATE TABLE IF NOT EXISTS DiemNghiemThu (
    MaDiem INT PRIMARY KEY AUTO_INCREMENT,
    MaHoiDong INT NOT NULL,
    MaGV VARCHAR(20) NOT NULL,
    TieuChi VARCHAR(50) NOT NULL,
    Diem DECIMAL(4,2) NOT NULL,
    NhanXet VARCHAR(500) NULL,
    NgayCapNhat DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT chk_diem_nghiem_thu CHECK (Diem >= 0 AND Diem <= 10),
    UNIQUE KEY UQ_Diem_HoiDong_GV_TieuChi (MaHoiDong, MaGV, TieuChi),
    CONSTRAINT fk_diem_hoidong FOREIGN KEY (MaHoiDong) REFERENCES HoiDong(MaHoiDong) ON DELETE CASCADE
) CHARACTER SET utf8mb4;
