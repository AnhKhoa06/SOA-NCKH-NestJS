"""Nạp bộ dữ liệu mẫu đa khoa vào `qldatn_sinhvien` và `qldatn_detai` để demo toàn hệ thống.

Mục đích:
- Tạo 5 khoa (`CNTT`, `KHMT`, `ATTT`, `MMT`, `HTTT`), 5 ngành và 8 giảng viên (`GV001`..`GV008`,
  trong đó `GV008` chưa có đề tài để kiểm thử nhánh "giảng viên ít dữ liệu" ở D4).
- Nạp 30 (hoặc tối đa 60) đề tài mẫu từ `data/sample_topics.json` vào `qldatn_detai.DeTai`.
- Idempotent (chạy nhiều lần không nhân đôi, không xóa dữ liệu có sẵn).
- Sau khi chạy script này, QTV gọi `POST http://localhost:3000/ai/nap-kho` để đồng bộ Chroma 100%
  khớp mã đề tài giữa Topic Service và AI Service.

Cách chạy (từ `backend_nestjs/apps/ai-service`):
    .venv\\Scripts\\python.exe scripts/seed_demo_data_mysql.py
    .venv\\Scripts\\python.exe scripts/seed_demo_data_mysql.py --limit 60
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import pymysql

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from app.config import get_settings


DEMO_DEPARTMENTS = [
    ("CNTT", "Công nghệ thông tin"),
    ("KHMT", "Khoa học máy tính"),
    ("ATTT", "An toàn thông tin"),
    ("MMT", "Mạng máy tính và Truyền thông"),
    ("HTTT", "Hệ thống thông tin"),
]

DEMO_MAJORS = [
    ("KTPM", "Kỹ thuật phần mềm", "CNTT"),
    ("HTTT", "Hệ thống thông tin", "HTTT"),
    ("KHMT", "Khoa học máy tính", "KHMT"),
    ("ATTT", "An toàn thông tin", "ATTT"),
    ("MMT", "Mạng máy tính", "MMT"),
]

# 8 giảng viên phân bổ đều 5 khoa (GV008 không có đề tài để test nhánh ít dữ liệu ở FR-33)
DEMO_LECTURERS = [
    ("GV001", "TS. Nguyễn Minh Khoa", "gv001@example.com", "CNTT"),
    ("GV002", "PGS.TS. Trần Thị Lan", "gv002@example.com", "KHMT"),
    ("GV003", "TS. Lê Hoàng Nam", "gv003@example.com", "ATTT"),
    ("GV004", "ThS. Phạm Quốc Hùng", "gv004@example.com", "MMT"),
    ("GV005", "TS. Vũ Thị Mai", "gv005@example.com", "HTTT"),
    ("GV006", "TS. Đặng Văn Tuấn", "gv006@example.com", "KHMT"),
    ("GV007", "ThS. Bùi Anh Đức", "gv007@example.com", "CNTT"),
    ("GV008", "ThS. Ngô Thanh Bình", "gv008@example.com", "ATTT"),
]

LECTURER_NAMES = {code: name for code, name, _, _ in DEMO_LECTURERS}
DEMO_DOT_NAME = "Đợt NCKH Demo 2026-2027"


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Nạp dữ liệu mẫu đa khoa vào qldatn_sinhvien và qldatn_detai."
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=30,
        help="Số lượng đề tài mẫu nạp vào qldatn_detai (mặc định 30, tối đa 60).",
    )
    args = parser.parse_args()
    limit = max(1, min(60, args.limit))

    settings = get_settings()
    dataset_path = ROOT_DIR / "data" / "sample_topics.json"
    with dataset_path.open("r", encoding="utf-8") as f:
        topics = json.load(f)["topics"][:limit]

    conn = pymysql.connect(
        host=settings.db_host,
        port=settings.db_port,
        user=settings.db_user,
        password=settings.db_pass,
        charset="utf8mb4",
        autocommit=False,
    )

    try:
        with conn.cursor() as cur:
            # 1. Seed Khoa, Nganh, GiangVien vào qldatn_sinhvien
            cur.execute("USE qldatn_sinhvien")
            for ma_khoa, ten_khoa in DEMO_DEPARTMENTS:
                cur.execute(
                    "INSERT IGNORE INTO Khoa (MaKhoa, TenKhoa, TrangThai) VALUES (%s, %s, 'HOAT_DONG')",
                    (ma_khoa, ten_khoa),
                )
            for ma_nganh, ten_nganh, ma_khoa in DEMO_MAJORS:
                cur.execute(
                    "INSERT IGNORE INTO Nganh (MaNganh, TenNganh, MaKhoa, TrangThai) "
                    "VALUES (%s, %s, %s, 'HOAT_DONG')",
                    (ma_nganh, ten_nganh, ma_khoa),
                )
            gv_inserted = 0
            for ma_gv, ho_ten, email, ma_khoa in DEMO_LECTURERS:
                cur.execute(
                    "INSERT IGNORE INTO GiangVien (MaGV, HoTen, Email, MaKhoa, TrangThai) "
                    "VALUES (%s, %s, %s, %s, 'HOAT_DONG')",
                    (ma_gv, ho_ten, email, ma_khoa),
                )
                gv_inserted += cur.rowcount

            # 2. Seed DotDeTai & DeTai vào qldatn_detai
            cur.execute("USE qldatn_detai")
            cur.execute(
                "SELECT MaDot FROM DotDeTai WHERE TenDot = %s LIMIT 1",
                (DEMO_DOT_NAME,),
            )
            row_dot = cur.fetchone()
            if row_dot:
                ma_dot = int(row_dot[0])
            else:
                cur.execute(
                    """
                    INSERT INTO DotDeTai
                        (TenDot, NamHoc, NgayMoDangKy, NgayDongDangKy, HanTienDo, HanTongKet, NgayNghiemThu, TrangThai)
                    VALUES
                        (%s, '2026-2027', '2026-09-01 00:00:00', '2026-12-31 23:59:59',
                         '2027-02-28 23:59:59', '2027-04-30 23:59:59', '2027-05-30 23:59:59', 'DANG_MO')
                    """,
                    (DEMO_DOT_NAME,),
                )
                ma_dot = int(cur.lastrowid)

            topics_inserted = 0
            topics_skipped = 0
            for t in topics:
                ten = t["tenDeTai"].strip()
                cur.execute(
                    "SELECT MaDeTai FROM DeTai WHERE TenDeTai = %s AND DaXoa = 0 LIMIT 1",
                    (ten,),
                )
                if cur.fetchone():
                    topics_skipped += 1
                    continue

                ma_gv = t.get("maGV") or "GV001"
                cur.execute(
                    """
                    INSERT INTO DeTai
                        (TenDeTai, MoTa, GiangVienHuongDan, MaGV, MaNganh, GpaYeuCau, ChiTieu,
                         TrangThai, MaDot, TuKhoa, SoDaDuyet, MucTrung, DaXoa)
                    VALUES
                        (%s, %s, %s, %s, %s, 2.50, 3, %s, %s, %s, 0, 'CHUA_KIEM_TRA', 0)
                    """,
                    (
                        ten,
                        t.get("moTa"),
                        LECTURER_NAMES.get(ma_gv, ma_gv),
                        ma_gv,
                        t.get("maNganh") or "KTPM",
                        t.get("trangThai") or "DANG_MO",
                        ma_dot,
                        t.get("tuKhoa"),
                    ),
                )
                topics_inserted += 1

        conn.commit()
        print(
            f"Hoàn tất seed dữ liệu demo:\n"
            f"  - qldatn_sinhvien: đã đảm bảo 5 Khoa, 5 Ngành, thêm mới {gv_inserted} Giảng viên (tổng mẫu 8 GV).\n"
            f"  - qldatn_detai   : MaDot={ma_dot}, thêm mới {topics_inserted} Đề tài (bỏ qua {topics_skipped} đã tồn tại).\n"
            f"Bước tiếp theo: đăng nhập QTV và gọi POST http://localhost:3000/ai/nap-kho để đồng bộ Chroma."
        )
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


if __name__ == "__main__":
    main()
