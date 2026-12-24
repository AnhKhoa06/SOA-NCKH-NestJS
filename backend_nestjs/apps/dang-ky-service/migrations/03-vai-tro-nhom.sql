-- Đợt 2: Bổ sung vai trò nhóm (Trưởng nhóm / Thành viên) cho sinh viên đăng ký đề tài
-- Trưởng nhóm là người đại diện nhận và quyết toán kinh phí đề tài NCKH.
USE qldatn_dangky;

ALTER TABLE DangKy
    ADD COLUMN VaiTroNhom VARCHAR(20) NOT NULL DEFAULT 'THANH_VIEN' AFTER TrangThai;

-- Gán sinh viên được duyệt đầu tiên (MaDangKy nhỏ nhất) của mỗi đề tài làm Trưởng nhóm
UPDATE DangKy dk
JOIN (
    SELECT MaDeTai, MIN(MaDangKy) AS FirstId
    FROM DangKy
    WHERE TrangThai = 'DA_DUYET'
    GROUP BY MaDeTai
) first_dk ON first_dk.FirstId = dk.MaDangKy
SET dk.VaiTroNhom = 'TRUONG_NHOM';
