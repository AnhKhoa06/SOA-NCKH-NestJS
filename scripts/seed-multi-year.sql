-- Phân bổ dữ liệu mẫu đa năm học (2024-2025, 2025-2026, 2026-2027) cho buổi demo bảo vệ
-- An toàn chạy nhiều lần (idempotent): chỉ tạo đợt nếu chưa có năm học đó,
-- và chỉ chuyển một số đề tài ĐÃ NGHIỆM THU sang năm 2024-2025 / 2025-2026, không đụng đề tài đang mở/đang làm của 2026-2027.

SET NAMES utf8mb4;
USE qldatn_detai;

INSERT INTO DotDeTai (TenDot, NamHoc, NgayMoDangKy, NgayDongDangKy, HanTienDo, HanTongKet, NgayNghiemThu, TrangThai)
SELECT 'Đợt NCKH Năm học 2024-2025', '2024-2025',
       '2024-09-05 08:00:00', '2024-10-01 23:59:59',
       '2024-12-01 23:59:59', '2025-01-15 23:59:59', '2025-01-31 23:59:59', 'DA_DONG'
WHERE NOT EXISTS (SELECT 1 FROM DotDeTai WHERE NamHoc = '2024-2025');

INSERT INTO DotDeTai (TenDot, NamHoc, NgayMoDangKy, NgayDongDangKy, HanTienDo, HanTongKet, NgayNghiemThu, TrangThai)
SELECT 'Đợt NCKH Năm học 2025-2026', '2025-2026',
       '2025-09-05 08:00:00', '2025-10-01 23:59:59',
       '2025-12-01 23:59:59', '2026-01-15 23:59:59', '2026-01-31 23:59:59', 'DA_DONG'
WHERE NOT EXISTS (SELECT 1 FROM DotDeTai WHERE NamHoc = '2025-2026');

UPDATE DotDeTai SET TenDot = 'Đợt NCKH Năm học 2024-2025' WHERE NamHoc = '2024-2025';
UPDATE DotDeTai SET TenDot = 'Đợt NCKH Năm học 2025-2026' WHERE NamHoc = '2025-2026';

SET @dot2425 = (SELECT MaDot FROM DotDeTai WHERE NamHoc = '2024-2025' ORDER BY MaDot ASC LIMIT 1);
SET @dot2526 = (SELECT MaDot FROM DotDeTai WHERE NamHoc = '2025-2026' ORDER BY MaDot ASC LIMIT 1);

-- Chuyển 5 đề tài đã nghiệm thu lâu nhất sang năm học 2024-2025 (nếu năm 2024-2025 chưa có đề tài)
SET @cnt2425 = (SELECT COUNT(*) FROM DeTai WHERE MaDot = @dot2425 AND DaXoa = 0);
UPDATE DeTai dt
JOIN (
  SELECT MaDeTai FROM DeTai
  WHERE TrangThai = 'DA_NGHIEM_THU' AND DaXoa = 0
  ORDER BY MaDeTai ASC
  LIMIT 5
) t ON dt.MaDeTai = t.MaDeTai
SET dt.MaDot = @dot2425,
    dt.NgayBatDauThucHien = '2024-10-01',
    dt.HanBaoCaoTienDo = '2024-12-01',
    dt.HanKetThuc = '2025-01-31'
WHERE @cnt2425 = 0 AND @dot2425 IS NOT NULL;

-- Chuyển 6 đề tài đã nghiệm thu tiếp theo sang năm học 2025-2026 (nếu năm 2025-2026 chưa có đề tài)
SET @cnt2526 = (SELECT COUNT(*) FROM DeTai WHERE MaDot = @dot2526 AND DaXoa = 0);
UPDATE DeTai dt
JOIN (
  SELECT MaDeTai FROM DeTai
  WHERE TrangThai = 'DA_NGHIEM_THU' AND DaXoa = 0 AND (MaDot IS NULL OR MaDot <> @dot2425)
  ORDER BY MaDeTai ASC
  LIMIT 6
) t ON dt.MaDeTai = t.MaDeTai
SET dt.MaDot = @dot2526,
    dt.NgayBatDauThucHien = '2025-10-01',
    dt.HanBaoCaoTienDo = '2025-12-01',
    dt.HanKetThuc = '2026-01-31'
WHERE @cnt2526 = 0 AND @dot2526 IS NOT NULL;

SELECT d.NamHoc, d.TenDot, COUNT(dt.MaDeTai) AS SoDeTai
FROM DotDeTai d
LEFT JOIN DeTai dt ON dt.MaDot = d.MaDot AND dt.DaXoa = 0
GROUP BY d.MaDot, d.NamHoc, d.TenDot
ORDER BY d.NamHoc DESC;
