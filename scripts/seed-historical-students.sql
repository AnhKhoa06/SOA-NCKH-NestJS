-- Seed danh sách sinh viên thực tế (K46: 465105xxxx, K47: 475105xxxx, K48: 485105xxxx, K49: 495105xxxx)
-- vừa đủ để lấp đầy 100% chỉ tiêu các đề tài đã nghiệm thu của 2 năm học trước (2024-2025 và 2025-2026).
-- Giữ nguyên 100% các đề tài của năm học 2026-2027.
-- An toàn chạy lại nhiều lần (idempotent): chỉ bổ sung đúng số slot còn thiếu, không ghi đè sinh viên hiện có.

SET NAMES utf8mb4;

DROP PROCEDURE IF EXISTS qldatn_detai.sp_seed_historical_students;

DELIMITER $$

CREATE PROCEDURE qldatn_detai.sp_seed_historical_students()
BEGIN
  DECLARE v_done INT DEFAULT 0;
  DECLARE v_ma_de_tai INT;
  DECLARE v_ma_nganh VARCHAR(20);
  DECLARE v_chi_tieu INT;
  DECLARE v_gpa_yc DECIMAL(3,2);
  DECLARE v_nam_hoc VARCHAR(20);

  DECLARE v_existing INT DEFAULT 0;
  DECLARE v_has_leader INT DEFAULT 0;
  DECLARE v_needed INT DEFAULT 0;
  DECLARE v_i INT DEFAULT 0;

  DECLARE v_seq INT DEFAULT 0;
  DECLARE v_k46_seq INT DEFAULT 201;
  DECLARE v_k47_seq INT DEFAULT 1;
  DECLARE v_k48_seq INT DEFAULT 1;
  DECLARE v_k49_seq INT DEFAULT 1;

  DECLARE v_ma_sv VARCHAR(20);
  DECLARE v_khoa_hoc VARCHAR(10);
  DECLARE v_lop VARCHAR(50);
  DECLARE v_ho_ten VARCHAR(255);
  DECLARE v_email VARCHAR(255);
  DECLARE v_gpa DECIMAL(3,2);
  DECLARE v_valid_nganh VARCHAR(20);
  DECLARE v_ngay_dk DATETIME;
  DECLARE v_vai_tro VARCHAR(20);
  DECLARE v_cohort_pick INT;

  DECLARE cur_topics CURSOR FOR
    SELECT dt.MaDeTai, dt.MaNganh, dt.ChiTieu, dt.GpaYeuCau, d.NamHoc
    FROM qldatn_detai.DeTai dt
    JOIN qldatn_detai.DotDeTai d ON d.MaDot = dt.MaDot
    WHERE dt.DaXoa = 0
      AND d.NamHoc IN ('2024-2025', '2025-2026')
    ORDER BY d.NamHoc ASC, dt.MaDeTai ASC;

  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;

  -- Bảng tạm danh sách họ tên sinh viên Việt Nam chân thực
  DROP TEMPORARY TABLE IF EXISTS tmp_sv_names;
  CREATE TEMPORARY TABLE tmp_sv_names (
    idx INT PRIMARY KEY,
    ho_ten VARCHAR(255) NOT NULL
  ) CHARACTER SET utf8mb4;

  INSERT INTO tmp_sv_names (idx, ho_ten) VALUES
    (1,  'Nguyễn Minh Quân'),
    (2,  'Trần Thị Thu Hà'),
    (3,  'Lê Hoàng Phúc'),
    (4,  'Phạm Ngọc Anh'),
    (5,  'Võ Thành Đạt'),
    (6,  'Bùi Khánh Linh'),
    (7,  'Đặng Quốc Bảo'),
    (8,  'Huỳnh Mai Phương'),
    (9,  'Phan Đức Huy'),
    (10, 'Ngô Thảo Vy'),
    (11, 'Dương Gia Kiệt'),
    (12, 'Đỗ Thị Mỹ Duyên'),
    (13, 'Hồ Anh Tuấn'),
    (14, 'Lý Thanh Trúc'),
    (15, 'Trương Công Minh'),
    (16, 'Vũ Thị Quỳnh Như'),
    (17, 'Nguyễn Hữu Nghĩa'),
    (18, 'Trần Bảo Trâm'),
    (19, 'Lê Nhật Tân'),
    (20, 'Phạm Thị Kim Ngân'),
    (21, 'Võ Xuân Trường'),
    (22, 'Bùi Ngọc Hân'),
    (23, 'Đặng Tiến Dũng'),
    (24, 'Huỳnh Thị Hồng Nhung'),
    (25, 'Phan Văn Khải'),
    (26, 'Ngô Minh Thư'),
    (27, 'Dương Quốc Hưng'),
    (28, 'Đỗ Lan Anh'),
    (29, 'Hồ Quang Vinh'),
    (30, 'Lý Thị Bích Ngọc'),
    (31, 'Trương Nhật Minh'),
    (32, 'Vũ Hải Yến'),
    (33, 'Nguyễn Tấn Phát'),
    (34, 'Trần Thị Diễm My'),
    (35, 'Lê Trung Hiếu'),
    (36, 'Phạm Gia Hân'),
    (37, 'Võ Đình Khoa'),
    (38, 'Bùi Thị Tuyết Nhi'),
    (39, 'Đặng Hoàng Nam'),
    (40, 'Huỳnh Bảo Ngọc'),
    (41, 'Phan Chí Thanh'),
    (42, 'Ngô Thị Phương Thảo'),
    (43, 'Dương Trọng Nhân'),
    (44, 'Đỗ Minh Châu'),
    (45, 'Hồ Thanh Phong'),
    (46, 'Lý Khánh Vy'),
    (47, 'Trương Anh Duy'),
    (48, 'Vũ Thị Thanh Tâm'),
    (49, 'Nguyễn Đức Mạnh'),
    (50, 'Trần Ngọc Diệp');

  OPEN cur_topics;

  topic_loop: LOOP
    FETCH cur_topics INTO v_ma_de_tai, v_ma_nganh, v_chi_tieu, v_gpa_yc, v_nam_hoc;
    IF v_done = 1 THEN
      LEAVE topic_loop;
    END IF;

    -- Đếm số đăng ký đã duyệt hiện có của đề tài
    SELECT COUNT(*) INTO v_existing
    FROM qldatn_dangky.DangKy
    WHERE MaDeTai = v_ma_de_tai AND TrangThai = 'DA_DUYET';

    SELECT COUNT(*) INTO v_has_leader
    FROM qldatn_dangky.DangKy
    WHERE MaDeTai = v_ma_de_tai AND TrangThai = 'DA_DUYET' AND VaiTroNhom = 'TRUONG_NHOM';

    SET v_needed = GREATEST(0, COALESCE(v_chi_tieu, 1) - v_existing);

    -- Kiểm tra ngành có tồn tại trong bảng Nganh không (dùng scalar subquery để không chạm NOT FOUND handler)
    SET v_valid_nganh = IF(
      v_ma_nganh IS NULL,
      NULL,
      (SELECT MaNganh FROM qldatn_sinhvien.Nganh WHERE MaNganh = v_ma_nganh LIMIT 1)
    );

    SET v_ngay_dk = IF(v_nam_hoc = '2024-2025', '2024-09-18 09:30:00', '2025-09-18 09:30:00');
    SET v_i = 0;

    WHILE v_i < v_needed DO
      SET v_seq = v_seq + 1;

      -- Phân bổ mã sinh viên theo đúng 4 khóa (ưu tiên K47 & K48, xen kẽ vài K46 và K49)
      IF v_nam_hoc = '2024-2025' THEN
        -- Năm 2024-2025: chủ yếu K47 (475105xxxx), xen kẽ 1 vài K46 (465105xxxx) & K48 (485105xxxx)
        SET v_cohort_pick = MOD(v_seq, 5);
        IF v_cohort_pick = 1 THEN
          SET v_khoa_hoc = 'K46';
          SET v_ma_sv = CONCAT('465105', LPAD(v_k46_seq, 4, '0'));
          SET v_k46_seq = v_k46_seq + 1;
        ELSEIF v_cohort_pick = 4 THEN
          SET v_khoa_hoc = 'K48';
          SET v_ma_sv = CONCAT('485105', LPAD(v_k48_seq, 4, '0'));
          SET v_k48_seq = v_k48_seq + 1;
        ELSE
          SET v_khoa_hoc = 'K47';
          SET v_ma_sv = CONCAT('475105', LPAD(v_k47_seq, 4, '0'));
          SET v_k47_seq = v_k47_seq + 1;
        END IF;
      ELSE
        -- Năm 2025-2026: chủ yếu K47 & K48, thêm 1 vài K49 (495105xxxx)
        SET v_cohort_pick = MOD(v_seq, 5);
        IF v_cohort_pick = 0 THEN
          SET v_khoa_hoc = 'K49';
          SET v_ma_sv = CONCAT('495105', LPAD(v_k49_seq, 4, '0'));
          SET v_k49_seq = v_k49_seq + 1;
        ELSEIF v_cohort_pick IN (1, 3) THEN
          SET v_khoa_hoc = 'K48';
          SET v_ma_sv = CONCAT('485105', LPAD(v_k48_seq, 4, '0'));
          SET v_k48_seq = v_k48_seq + 1;
        ELSE
          SET v_khoa_hoc = 'K47';
          SET v_ma_sv = CONCAT('475105', LPAD(v_k47_seq, 4, '0'));
          SET v_k47_seq = v_k47_seq + 1;
        END IF;
      END IF;

      -- Đảm bảo mã SV chưa tồn tại trong DB
      WHILE EXISTS (SELECT 1 FROM qldatn_sinhvien.SinhVien WHERE MaSV = v_ma_sv) DO
        IF v_khoa_hoc = 'K46' THEN
          SET v_ma_sv = CONCAT('465105', LPAD(v_k46_seq, 4, '0'));
          SET v_k46_seq = v_k46_seq + 1;
        ELSEIF v_khoa_hoc = 'K47' THEN
          SET v_ma_sv = CONCAT('475105', LPAD(v_k47_seq, 4, '0'));
          SET v_k47_seq = v_k47_seq + 1;
        ELSEIF v_khoa_hoc = 'K48' THEN
          SET v_ma_sv = CONCAT('485105', LPAD(v_k48_seq, 4, '0'));
          SET v_k48_seq = v_k48_seq + 1;
        ELSE
          SET v_ma_sv = CONCAT('495105', LPAD(v_k49_seq, 4, '0'));
          SET v_k49_seq = v_k49_seq + 1;
        END IF;
      END WHILE;

      SET v_ho_ten = (SELECT ho_ten FROM tmp_sv_names WHERE idx = MOD(v_seq - 1, 50) + 1);
      SET v_lop = CONCAT(v_khoa_hoc, ELT(MOD(v_seq, 4) + 1, 'A', 'B', 'C', 'D'));
      SET v_email = CONCAT(v_ma_sv, '@st.qnu.edu.vn');
      SET v_gpa = ROUND(LEAST(3.92, GREATEST(COALESCE(v_gpa_yc, 2.50) + 0.35, 3.05 + MOD(v_seq * 13, 80) / 100)), 2);

      -- 1. Tạo sinh viên trong qldatn_sinhvien
      INSERT IGNORE INTO qldatn_sinhvien.SinhVien (MaSV, HoTen, Email, KhoaHoc, Lop, MaNganh, GPA, TrangThai)
      VALUES (v_ma_sv, v_ho_ten, v_email, v_khoa_hoc, v_lop, v_valid_nganh, v_gpa, 'HOAT_DONG');

      -- 2. Ghi nhận đăng ký ĐÃ DUYỆT vào qldatn_dangky (SV đầu tiên là Trưởng nhóm)
      IF v_has_leader = 0 THEN
        SET v_vai_tro = 'TRUONG_NHOM';
        SET v_has_leader = 1;
      ELSE
        SET v_vai_tro = 'THANH_VIEN';
      END IF;

      INSERT INTO qldatn_dangky.DangKy (MaSV, MaDeTai, NgayDangKy, TrangThai, VaiTroNhom)
      VALUES (v_ma_sv, v_ma_de_tai, DATE_ADD(v_ngay_dk, INTERVAL v_i HOUR), 'DA_DUYET', v_vai_tro);

      SET v_i = v_i + 1;
    END WHILE;
  END LOOP;

  CLOSE cur_topics;
  DROP TEMPORARY TABLE IF EXISTS tmp_sv_names;

  -- 3. Đồng bộ SoDaDuyet cho các đề tài 2024-2025 & 2025-2026 trong qldatn_detai và qldatn_dangky.ChiTieuDeTai
  UPDATE qldatn_detai.DeTai dt
  JOIN qldatn_detai.DotDeTai d ON d.MaDot = dt.MaDot
  SET dt.SoDaDuyet = (
    SELECT COUNT(*)
    FROM qldatn_dangky.DangKy dk
    WHERE dk.MaDeTai = dt.MaDeTai AND dk.TrangThai = 'DA_DUYET'
  )
  WHERE dt.DaXoa = 0 AND d.NamHoc IN ('2024-2025', '2025-2026');

  INSERT INTO qldatn_dangky.ChiTieuDeTai (MaDeTai, SoDaDuyet)
  SELECT dt.MaDeTai, dt.SoDaDuyet
  FROM qldatn_detai.DeTai dt
  JOIN qldatn_detai.DotDeTai d ON d.MaDot = dt.MaDot
  WHERE dt.DaXoa = 0 AND d.NamHoc IN ('2024-2025', '2025-2026')
  ON DUPLICATE KEY UPDATE SoDaDuyet = VALUES(SoDaDuyet);

  -- 4. Đồng bộ bản sao đọc qldatn_baocao (Tổng quan, Thống kê đề tài, Thống kê sinh viên)
  INSERT INTO qldatn_baocao.SinhVienBanSao (MaSV, HoTen, Lop, MaNganh, GPA, TrangThai)
  SELECT sv.MaSV, sv.HoTen, sv.Lop, sv.MaNganh, sv.GPA, sv.TrangThai
  FROM qldatn_sinhvien.SinhVien sv
  ON DUPLICATE KEY UPDATE
    HoTen = VALUES(HoTen),
    Lop = VALUES(Lop),
    MaNganh = VALUES(MaNganh),
    GPA = VALUES(GPA),
    TrangThai = VALUES(TrangThai);

  INSERT INTO qldatn_baocao.DeTaiBanSao (MaDeTai, TenDeTai, MaGV, MaNganh, ChiTieu, SoDaDuyet, TrangThai)
  SELECT dt.MaDeTai, dt.TenDeTai, dt.MaGV, dt.MaNganh, dt.ChiTieu, dt.SoDaDuyet, dt.TrangThai
  FROM qldatn_detai.DeTai dt
  WHERE dt.DaXoa = 0
  ON DUPLICATE KEY UPDATE
    TenDeTai = VALUES(TenDeTai),
    MaGV = VALUES(MaGV),
    MaNganh = VALUES(MaNganh),
    ChiTieu = VALUES(ChiTieu),
    SoDaDuyet = VALUES(SoDaDuyet),
    TrangThai = VALUES(TrangThai);

  INSERT INTO qldatn_baocao.DangKyBanSao (MaDangKy, MaSV, MaDeTai, TrangThai, NgayDangKy)
  SELECT dk.MaDangKy, dk.MaSV, dk.MaDeTai, dk.TrangThai, dk.NgayDangKy
  FROM qldatn_dangky.DangKy dk
  ON DUPLICATE KEY UPDATE
    TrangThai = VALUES(TrangThai),
    NgayDangKy = VALUES(NgayDangKy);
END$$

DELIMITER ;

CALL qldatn_detai.sp_seed_historical_students();
DROP PROCEDURE IF EXISTS qldatn_detai.sp_seed_historical_students;

-- In bảng kiểm tra kết quả sau khi lấp đầy 2 năm 2024-2025 & 2025-2026
SELECT d.NamHoc, dt.MaDeTai, dt.MaNganh,
       CONCAT(dt.SoDaDuyet, '/', dt.ChiTieu) AS ChiTieuLapDay,
       dt.TrangThai
FROM qldatn_detai.DeTai dt
JOIN qldatn_detai.DotDeTai d ON d.MaDot = dt.MaDot
WHERE dt.DaXoa = 0 AND d.NamHoc IN ('2024-2025', '2025-2026')
ORDER BY d.NamHoc ASC, dt.MaDeTai ASC;

SELECT KhoaHoc, COUNT(*) AS SoSinhVien
FROM qldatn_sinhvien.SinhVien
GROUP BY KhoaHoc
ORDER BY KhoaHoc;
