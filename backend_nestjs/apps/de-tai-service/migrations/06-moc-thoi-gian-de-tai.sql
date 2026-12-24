-- Đợt 1: Bổ sung mốc thời gian thực hiện riêng cho từng đề tài (chu kỳ 3–4 tháng)
-- và tự động kế thừa mặc định từ Đợt đề tài cho dữ liệu hiện có.
USE qldatn_detai;

ALTER TABLE DeTai
    ADD COLUMN NgayBatDauThucHien DATETIME NULL AFTER SoDaDuyet,
    ADD COLUMN HanBaoCaoTienDo DATETIME NULL AFTER NgayBatDauThucHien,
    ADD COLUMN HanKetThuc DATETIME NULL AFTER HanBaoCaoTienDo;

UPDATE DeTai dt
LEFT JOIN DotDeTai d ON d.MaDot = dt.MaDot
SET
    dt.NgayBatDauThucHien = COALESCE(dt.NgayBatDauThucHien, d.NgayDongDangKy, dt.NgayTao),
    dt.HanBaoCaoTienDo = COALESCE(dt.HanBaoCaoTienDo, d.HanTienDo, DATE_ADD(COALESCE(d.NgayDongDangKy, dt.NgayTao), INTERVAL 45 DAY)),
    dt.HanKetThuc = COALESCE(dt.HanKetThuc, d.NgayNghiemThu, DATE_ADD(COALESCE(d.NgayDongDangKy, dt.NgayTao), INTERVAL 105 DAY))
WHERE dt.NgayBatDauThucHien IS NULL
   OR dt.HanBaoCaoTienDo IS NULL
   OR dt.HanKetThuc IS NULL;
