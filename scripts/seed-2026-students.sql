-- Seed sinh viên bổ sung vừa đủ để lấp đầy 100% chỉ tiêu cho các đề tài năm học 2026-2027
-- ở 4 trạng thái: DA_DONG, DANG_THUC_HIEN, CHO_NGHIEM_THU, DA_NGHIEM_THU.
-- Giữ nguyên 100% các đề tài CHO_DUYET, DANG_MO, BI_TU_CHOI, DA_HUY và toàn bộ sinh viên đã có sẵn.
-- An toàn chạy lại nhiều lần (idempotent).

SET NAMES utf8mb4;

DROP PROCEDURE IF EXISTS qldatn_detai.sp_seed_2026_students;

DELIMITER $$

CREATE PROCEDURE qldatn_detai.sp_seed_2026_students()
BEGIN
  DECLARE v_done INT DEFAULT 0;
  DECLARE v_ma_de_tai INT;
  DECLARE v_ma_nganh VARCHAR(20);
  DECLARE v_chi_tieu INT;
  DECLARE v_gpa_yc DECIMAL(3,2);

  DECLARE v_existing INT DEFAULT 0;
  DECLARE v_has_leader INT DEFAULT 0;
  DECLARE v_needed INT DEFAULT 0;
  DECLARE v_i INT DEFAULT 0;

  DECLARE v_seq INT DEFAULT 0;
  DECLARE v_k46_seq INT DEFAULT 301;
  DECLARE v_k47_seq INT DEFAULT 101;
  DECLARE v_k48_seq INT DEFAULT 101;
  DECLARE v_k49_seq INT DEFAULT 101;

  DECLARE v_ma_sv VARCHAR(20);
  DECLARE v_khoa_hoc VARCHAR(10);
  DECLARE v_lop VARCHAR(50);
  DECLARE v_ho_ten VARCHAR(255);
  DECLARE v_email VARCHAR(255);
  DECLARE v_gpa DECIMAL(3,2);
  DECLARE v_valid_nganh VARCHAR(20);
  DECLARE v_vai_tro VARCHAR(20);
  DECLARE v_cohort_pick INT;

  DECLARE cur_topics CURSOR FOR
    SELECT dt.MaDeTai, dt.MaNganh, dt.ChiTieu, dt.GpaYeuCau
    FROM qldatn_detai.DeTai dt
    JOIN qldatn_detai.DotDeTai d ON d.MaDot = dt.MaDot
    WHERE dt.DaXoa = 0
      AND d.NamHoc = '2026-2027'
      AND dt.TrangThai IN ('DA_DONG', 'DANG_THUC_HIEN', 'CHO_NGHIEM_THU', 'DA_NGHIEM_THU')
    ORDER BY dt.MaDeTai ASC;

  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;

  -- Bộ 50 họ tên sinh viên mới (không trùng với bộ 2024-2025 & 2025-2026)
  DROP TEMPORARY TABLE IF EXISTS tmp_sv_names_2026;
  CREATE TEMPORARY TABLE tmp_sv_names_2026 (
    idx INT PRIMARY KEY,
    ho_ten VARCHAR(255) NOT NULL
  ) CHARACTER SET utf8mb4;

  INSERT INTO tmp_sv_names_2026 (idx, ho_ten) VALUES
    (1,  'Nguyễn Gia Bảo'),
    (2,  'Trần Hoàng Yến'),
    (3,  'Lê Quang Minh'),
    (4,  'Phạm Thùy Dương'),
    (5,  'Võ Tuấn Kiệt'),
    (6,  'Bùi Phương Linh'),
    (7,  'Đặng Thành Công'),
    (8,  'Huỳnh Ngọc Trâm'),
    (9,  'Phan Minh Khôi'),
    (10, 'Ngô Thị Kim Oanh'),
    (11, 'Dương Văn Hiếu'),
    (12, 'Đỗ Khánh Huyền'),
    (13, 'Hồ Đức Anh'),
    (14, 'Lý Mỹ Linh'),
    (15, 'Trương Quốc Khánh'),
    (16, 'Vũ Thảo Nguyên'),
    (17, 'Nguyễn Tiến Đạt'),
    (18, 'Trần Thị Ánh Tuyết'),
    (19, 'Lê Bảo Long'),
    (20, 'Phạm Thanh Thảo'),
    (21, 'Võ Minh Trí'),
    (22, 'Bùi Thị Cẩm Tú'),
    (23, 'Đặng Nhật Hào'),
    (24, 'Huỳnh Thị Thu Trang'),
    (25, 'Phan Gia Huy'),
    (26, 'Ngô Bảo Châu'),
    (27, 'Dương Anh Khoa'),
    (28, 'Đỗ Thị Minh Anh'),
    (29, 'Hồ Việt Hoàng'),
    (30, 'Lý Tường Vy'),
    (31, 'Trương Hữu Tài'),
    (32, 'Vũ Ngọc Mai'),
    (33, 'Nguyễn Khắc Duy'),
    (34, 'Trần Hải Đăng'),
    (35, 'Lê Thị Bích Trâm'),
    (36, 'Phạm Công Thành'),
    (37, 'Võ Thị Kiều Oanh'),
    (38, 'Bùi Văn Lâm'),
    (39, 'Đặng Thị Thanh Vân'),
    (40, 'Huỳnh Tấn Lộc'),
    (41, 'Phan Thị Minh Nguyệt'),
    (42, 'Ngô Quốc Trung'),
    (43, 'Dương Thị Thanh Huyền'),
    (44, 'Đỗ Hoàng Sơn'),
    (45, 'Hồ Thị Ngọc Ánh'),
    (46, 'Lý Gia Thịnh'),
    (47, 'Trương Thị Yến Nhi'),
    (48, 'Vũ Đình Phong'),
    (49, 'Nguyễn Thị Thanh Nhàn'),
    (50, 'Trần Đức Thắng');

  OPEN cur_topics;

  topic_loop: LOOP
    FETCH cur_topics INTO v_ma_de_tai, v_ma_nganh, v_chi_tieu, v_gpa_yc;
    IF v_done = 1 THEN
      LEAVE topic_loop;
    END IF;

    SELECT COUNT(*) INTO v_existing
    FROM qldatn_dangky.DangKy
    WHERE MaDeTai = v_ma_de_tai AND TrangThai = 'DA_DUYET';

    SELECT COUNT(*) INTO v_has_leader
    FROM qldatn_dangky.DangKy
    WHERE MaDeTai = v_ma_de_tai AND TrangThai = 'DA_DUYET' AND VaiTroNhom = 'TRUONG_NHOM';

    SET v_needed = GREATEST(0, COALESCE(v_chi_tieu, 1) - v_existing);

    -- Dùng scalar subquery để không chạm NOT FOUND handler
    SET v_valid_nganh = IF(
      v_ma_nganh IS NULL,
      NULL,
      (SELECT MaNganh FROM qldatn_sinhvien.Nganh WHERE MaNganh = v_ma_nganh LIMIT 1)
    );

    SET v_i = 0;

    WHILE v_i < v_needed DO
      SET v_seq = v_seq + 1;

      -- Phân bổ năm học 2026-2027: chủ yếu K47 & K48, xen kẽ vài K49 và K46
      SET v_cohort_pick = MOD(v_seq, 6);
      IF v_cohort_pick = 0 THEN
        SET v_khoa_hoc = 'K49';
        SET v_ma_sv = CONCAT('495105', LPAD(v_k49_seq, 4, '0'));
        SET v_k49_seq = v_k49_seq + 1;
      ELSEIF v_cohort_pick = 5 THEN
        SET v_khoa_hoc = 'K46';
        SET v_ma_sv = CONCAT('465105', LPAD(v_k46_seq, 4, '0'));
        SET v_k46_seq = v_k46_seq + 1;
      ELSEIF v_cohort_pick IN (1, 3) THEN
        SET v_khoa_hoc = 'K47';
        SET v_ma_sv = CONCAT('475105', LPAD(v_k47_seq, 4, '0'));
        SET v_k47_seq = v_k47_seq + 1;
      ELSE
        SET v_khoa_hoc = 'K48';
        SET v_ma_sv = CONCAT('485105', LPAD(v_k48_seq, 4, '0'));
        SET v_k48_seq = v_k48_seq + 1;
      END IF;

      -- Đảm bảo mã SV chưa từng tồn tại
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

      SET v_ho_ten = (SELECT ho_ten FROM tmp_sv_names_2026 WHERE idx = MOD(v_seq - 1, 50) + 1);
      SET v_lop = CONCAT(v_khoa_hoc, ELT(MOD(v_seq, 4) + 1, 'A', 'B', 'C', 'D'));
      SET v_email = CONCAT(v_ma_sv, '@st.qnu.edu.vn');
      SET v_gpa = ROUND(LEAST(3.94, GREATEST(COALESCE(v_gpa_yc, 2.50) + 0.30, 3.00 + MOD(v_seq * 17, 85) / 100)), 2);

      INSERT IGNORE INTO qldatn_sinhvien.SinhVien (MaSV, HoTen, Email, KhoaHoc, Lop, MaNganh, GPA, TrangThai)
      VALUES (v_ma_sv, v_ho_ten, v_email, v_khoa_hoc, v_lop, v_valid_nganh, v_gpa, 'HOAT_DONG');

      IF v_has_leader = 0 THEN
        SET v_vai_tro = 'TRUONG_NHOM';
        SET v_has_leader = 1;
      ELSE
        SET v_vai_tro = 'THANH_VIEN';
      END IF;

      INSERT INTO qldatn_dangky.DangKy (MaSV, MaDeTai, NgayDangKy, TrangThai, VaiTroNhom)
      VALUES (v_ma_sv, v_ma_de_tai, DATE_ADD('2026-10-15 09:00:00', INTERVAL v_i HOUR), 'DA_DUYET', v_vai_tro);

      SET v_i = v_i + 1;
    END WHILE;
  END LOOP;

  CLOSE cur_topics;
  DROP TEMPORARY TABLE IF EXISTS tmp_sv_names_2026;

  -- Đồng bộ SoDaDuyet cho 4 trạng thái đã lấp đầy của năm 2026-2027
  UPDATE qldatn_detai.DeTai dt
  JOIN qldatn_detai.DotDeTai d ON d.MaDot = dt.MaDot
  SET dt.SoDaDuyet = (
    SELECT COUNT(*)
    FROM qldatn_dangky.DangKy dk
    WHERE dk.MaDeTai = dt.MaDeTai AND dk.TrangThai = 'DA_DUYET'
  )
  WHERE dt.DaXoa = 0
    AND d.NamHoc = '2026-2027'
    AND dt.TrangThai IN ('DA_DONG', 'DANG_THUC_HIEN', 'CHO_NGHIEM_THU', 'DA_NGHIEM_THU');

  INSERT INTO qldatn_dangky.ChiTieuDeTai (MaDeTai, SoDaDuyet)
  SELECT dt.MaDeTai, dt.SoDaDuyet
  FROM qldatn_detai.DeTai dt
  JOIN qldatn_detai.DotDeTai d ON d.MaDot = dt.MaDot
  WHERE dt.DaXoa = 0
    AND d.NamHoc = '2026-2027'
    AND dt.TrangThai IN ('DA_DONG', 'DANG_THUC_HIEN', 'CHO_NGHIEM_THU', 'DA_NGHIEM_THU')
  ON DUPLICATE KEY UPDATE SoDaDuyet = VALUES(SoDaDuyet);

  -- Đồng bộ bản sao đọc qldatn_baocao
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

CALL qldatn_detai.sp_seed_2026_students();
DROP PROCEDURE IF EXISTS qldatn_detai.sp_seed_2026_students;

-- Kiểm tra nhanh toàn bộ đề tài năm 2026-2027 sau khi nạp
SELECT dt.MaDeTai, dt.MaNganh, dt.TrangThai,
       CONCAT(dt.SoDaDuyet, '/', dt.ChiTieu) AS ChiTieuLapDay
FROM qldatn_detai.DeTai dt
JOIN qldatn_detai.DotDeTai d ON d.MaDot = dt.MaDot
WHERE dt.DaXoa = 0 AND d.NamHoc = '2026-2027'
ORDER BY FIELD(dt.TrangThai, 'CHO_DUYET', 'DANG_MO', 'DA_DONG', 'DANG_THUC_HIEN', 'CHO_NGHIEM_THU', 'DA_NGHIEM_THU'), dt.MaDeTai;

SELECT KhoaHoc, COUNT(*) AS TongSinhVien
FROM qldatn_sinhvien.SinhVien
GROUP BY KhoaHoc
ORDER BY KhoaHoc;
