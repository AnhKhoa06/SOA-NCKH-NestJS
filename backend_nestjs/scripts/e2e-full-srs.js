/**
 * Kịch bản kiểm thử tích hợp toàn hệ thống SOA-NCKH theo SRS mục 9.3 (E4).
 *
 * Yêu cầu: API Gateway (3000) và các dịch vụ backend (3001–3007) đang chạy.
 * Chạy:
 *   cd backend_nestjs
 *   npm run test:e2e:full
 *
 * Tùy chọn biến môi trường:
 *   GATEWAY_URL=http://localhost:3000
 *   ADMIN_USER=admin
 *   ADMIN_PASS=admin123
 */

const assert = require('assert');

const GATEWAY = (process.env.GATEWAY_URL || 'http://localhost:3000').replace(/\/$/, '');
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASS = process.env.ADMIN_PASS || 'admin123';

let passed = 0;
let skipped = 0;

async function step(code, title, fn) {
  try {
    const result = await fn();
    if (result === 'SKIP') {
      skipped += 1;
      console.log(`  [SKIP] ${code} — ${title}`);
    } else {
      passed += 1;
      console.log(`  [PASS] ${code} — ${title}`);
    }
  } catch (err) {
    console.error(`  [FAIL] ${code} — ${title}`);
    console.error('        ', err?.message || err);
    throw err;
  }
}

async function api(path, { method = 'GET', token, body, headers = {} } = {}) {
  const res = await fetch(`${GATEWAY}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data, headers: res.headers };
}

async function login(username, password) {
  const r = await api('/auth/login', {
    method: 'POST',
    body: { username, password },
  });
  assert.strictEqual(
    r.status,
    200,
    `Đăng nhập ${username} thất bại (${r.status}): ${JSON.stringify(r.data)}`,
  );
  return r.data;
}

async function main() {
  console.log(`\n=== KIỂM THỬ TÍCH HỢP TOÀN HỆ THỐNG SOA-NCKH (SRS 9.3) ===`);
  console.log(`Gateway: ${GATEWAY}\n`);

  const suffix = Date.now().toString().slice(-5);
  const created = {
    dangKyIds: [],
    deTaiIds: [],
    dotIds: [],
    taiKhoanIds: [],
    maSVs: [],
    maGVs: [],
  };

  let adminToken = '';
  let healthData = null;

  try {
    // ------------------------------------------------------------------
    // 1. Hạ tầng SOA: Health tổng hợp, Swagger tổng hợp, Correlation ID
    // ------------------------------------------------------------------
    console.log('[Nhóm 1] Hạ tầng SOA — Health, Swagger & Chuẩn lỗi (TC-41, TC-43, TC-56)');

    await step('TC-56', 'GET /health tổng hợp tình trạng 7 dịch vụ tại API Gateway', async () => {
      const r = await api('/health');
      assert.strictEqual(r.status, 200);
      assert.strictEqual(r.data.service, 'api-gateway');
      assert.ok(r.data.summary && r.data.summary.total === 7, 'Phải kiểm tra đủ 7 dịch vụ');
      assert.ok(r.headers.get('x-correlation-id'), 'Phải sinh header X-Correlation-Id');
      healthData = r.data;
      console.log(
        `         (Dịch vụ sẵn sàng: ${r.data.summary.up}/${r.data.summary.total} — status=${r.data.status})`,
      );
      assert.ok(
        r.data.services.auth?.status === 'up' &&
          r.data.services.academic?.status === 'up' &&
          r.data.services.topic?.status === 'up' &&
          r.data.services.registration?.status === 'up',
        '4 dịch vụ lõi (auth, academic, topic, registration) phải đang chạy',
      );
    });

    await step('TC-43', 'GET /api-docs và GET /api-docs-json (Swagger tổng hợp FR-24)', async () => {
      const html = await api('/api-docs/');
      assert.strictEqual(html.status, 200);
      assert.ok(String(html.data).toLowerCase().includes('swagger'), 'Trang /api-docs phải là Swagger UI');

      const spec = await api('/api-docs-json');
      assert.strictEqual(spec.status, 200);
      assert.strictEqual(spec.data.openapi, '3.0.3');
      const pathCount = Object.keys(spec.data.paths || {}).length;
      assert.ok(pathCount >= 10, `OpenAPI tổng hợp phải có nhiều endpoint (hiện có ${pathCount})`);
    });

    await step('TC-41', 'Chưa đăng nhập gọi API bảo vệ -> 401 đúng cấu trúc lỗi SRS 7.5', async () => {
      const r = await api('/de-tai');
      assert.strictEqual(r.status, 401);
      assert.ok(r.data.statusCode === 401 && r.data.message && r.data.timestamp && r.data.path);
    });

    // ------------------------------------------------------------------
    // 2. Xác thực, Làm mới xoay vòng & Phân quyền RBAC
    // ------------------------------------------------------------------
    console.log('\n[Nhóm 2] Xác thực & Phân quyền (TC-01 → TC-05, TC-42)');

    const adminAuth = await login(ADMIN_USER, ADMIN_PASS);
    adminToken = adminAuth.access_token;

    await step('TC-01', 'Đăng nhập QTV hợp lệ trả access_token, refresh_token và vai trò QTV', async () => {
      assert.ok(adminAuth.access_token && adminAuth.refresh_token);
      assert.strictEqual(adminAuth.user?.role, 'QTV');
    });

    await step('TC-02', 'Sai mật khẩu và tài khoản không tồn tại trả cùng mã 401 và cùng thông điệp', async () => {
      const rWrongPass = await api('/auth/login', {
        method: 'POST',
        body: { username: ADMIN_USER, password: 'SaiMatKhau@999' },
      });
      const rUnknownUser = await api('/auth/login', {
        method: 'POST',
        body: { username: `khong_ton_tai_${suffix}`, password: 'SaiMatKhau@999' },
      });
      assert.strictEqual(rWrongPass.status, 401);
      assert.strictEqual(rUnknownUser.status, 401);
      assert.strictEqual(rWrongPass.data.message, rUnknownUser.data.message);
    });

    await step('TC-03', 'Làm mới token xoay vòng (refresh token cũ bị vô hiệu ngay sau khi dùng)', async () => {
      const freshLogin = await login(ADMIN_USER, ADMIN_PASS);
      const r1 = await api('/auth/refresh', {
        method: 'POST',
        body: { refresh_token: freshLogin.refresh_token },
      });
      assert.strictEqual(r1.status, 200);
      assert.ok(r1.data.access_token && r1.data.refresh_token);

      const rReuse = await api('/auth/refresh', {
        method: 'POST',
        body: { refresh_token: freshLogin.refresh_token },
      });
      assert.strictEqual(rReuse.status, 401, 'Refresh token cũ phải bị từ chối khi dùng lại');
    });

    // ------------------------------------------------------------------
    // 3. Học vụ & Tạo dữ liệu thử nghiệm (SV1, SV2, GV1, GV2)
    // ------------------------------------------------------------------
    console.log('\n[Nhóm 3] Học vụ & Tài khoản (TC-05 → TC-14)');

    // Tìm 1 ngành và 1 khoa đang hoạt động trong CSDL
    const nganhRes = await api('/nganh?size=20', { token: adminToken });
    assert.strictEqual(nganhRes.status, 200);
    const nganhList = Array.isArray(nganhRes.data) ? nganhRes.data : nganhRes.data.data || [];
    const activeNganh = nganhList.find((n) => n.trangThai !== 'NGUNG_HOAT_DONG') || nganhList[0];
    assert.ok(activeNganh, 'Cần có ít nhất 1 ngành hoạt động trong qldatn_sinhvien');
    const maNganh = activeNganh.maNganh;
    const maKhoa = activeNganh.maKhoa;

    const sv1Code = `SVT${suffix}1`;
    const sv2Code = `SVT${suffix}2`;
    const gv1Code = `GVT${suffix}1`;
    const gv2Code = `GVT${suffix}2`;

    await step('TC-06..TC-10', 'QTV tạo tài khoản + hồ sơ SV1, SV2, GV1, GV2 và kiểm tra lỗi GPA 4.5 / trùng mã', async () => {
      const mkUser = async (payload) => {
        const r = await api('/tai-khoan', { method: 'POST', token: adminToken, body: payload });
        assert.strictEqual(r.status, 201, `Tạo ${payload.maDinhDanh} thất bại: ${JSON.stringify(r.data)}`);
        if (r.data?.idTaiKhoan) created.taiKhoanIds.push(r.data.idTaiKhoan);
        return r.data;
      };

      await mkUser({
        vaiTro: 'SV',
        maDinhDanh: sv1Code,
        hoTen: `SV E2E 1 ${suffix}`,
        email: `${sv1Code.toLowerCase()}@e2e.local`,
        khoaHoc: 'K46',
        lop: 'K46E2E',
        maNganh,
        gpa: 3.5,
        matKhau: 'Test@12345',
      });
      created.maSVs.push(sv1Code);

      await mkUser({
        vaiTro: 'SV',
        maDinhDanh: sv2Code,
        hoTen: `SV E2E 2 ${suffix}`,
        email: `${sv2Code.toLowerCase()}@e2e.local`,
        khoaHoc: 'K46',
        lop: 'K46E2E',
        maNganh,
        gpa: 3.6,
        matKhau: 'Test@12345',
      });
      created.maSVs.push(sv2Code);

      await mkUser({
        vaiTro: 'GV',
        maDinhDanh: gv1Code,
        hoTen: `GV E2E 1 ${suffix}`,
        email: `${gv1Code.toLowerCase()}@e2e.local`,
        maKhoa,
        matKhau: 'Test@12345',
      });
      created.maGVs.push(gv1Code);

      await mkUser({
        vaiTro: 'GV',
        maDinhDanh: gv2Code,
        hoTen: `GV E2E 2 ${suffix}`,
        email: `${gv2Code.toLowerCase()}@e2e.local`,
        maKhoa,
        matKhau: 'Test@12345',
      });
      created.maGVs.push(gv2Code);

      // Cập nhật GPA = 3.5 cho SV1, SV2 (trường hợp POST /tai-khoan không truyền gpa sang academic)
      await api(`/sinh-vien/${sv1Code}`, { method: 'PATCH', token: adminToken, body: { gpa: 3.5 } });
      await api(`/sinh-vien/${sv2Code}`, { method: 'PATCH', token: adminToken, body: { gpa: 3.6 } });

      // GPA vượt 4.0 -> 400
      const badGpa = await api(`/sinh-vien/${sv1Code}`, {
        method: 'PATCH',
        token: adminToken,
        body: { gpa: 4.5 },
      });
      assert.strictEqual(badGpa.status, 400, 'GPA = 4.5 phải bị từ chối 400');

      // Trùng mã định danh -> 409
      const dup = await api('/tai-khoan', {
        method: 'POST',
        token: adminToken,
        body: {
          vaiTro: 'SV',
          maDinhDanh: sv1Code,
          hoTen: 'Trùng mã',
          email: `dup_${suffix}@e2e.local`,
          maNganh,
          matKhau: 'Test@12345',
        },
      });
      assert.strictEqual(dup.status, 409);
    });

    const sv1Auth = await login(sv1Code, 'Test@12345');
    const sv2Auth = await login(sv2Code, 'Test@12345');
    const gv1Auth = await login(gv1Code, 'Test@12345');
    const gv2Auth = await login(gv2Code, 'Test@12345');

    await step('TC-42', 'Kiểm tra ma trận phân quyền RBAC ở Gateway (SV/GV bị chặn 403)', async () => {
      const rSvTk = await api('/tai-khoan', { token: sv1Auth.access_token });
      assert.strictEqual(rSvTk.status, 403);
      const rSvLog = await api('/nhat-ky', { token: sv1Auth.access_token });
      assert.strictEqual(rSvLog.status, 403);
      const rGvCouncilAi = await api('/ai/goi-y-hoi-dong?maDeTai=1', { token: gv1Auth.access_token });
      assert.strictEqual(rGvCouncilAi.status, 403);
    });

    // ------------------------------------------------------------------
    // 4. Đợt đề tài, Đề xuất & Duyệt đề tài
    // ------------------------------------------------------------------
    console.log('\n[Nhóm 4] Đợt đề tài & Vòng đời đề tài (TC-15 → TC-24, TC-59)');

    let maDot = null;
    await step('TC-59', 'Tạo đợt đề tài đang mở hợp lệ (BR-18)', async () => {
      const now = Date.now();
      const day = 86_400_000;
      const r = await api('/dot-de-tai', {
        method: 'POST',
        token: adminToken,
        body: {
          tenDot: `Đợt E2E ${suffix}`,
          namHoc: '2026-2027',
          ngayMoDangKy: new Date(now - day).toISOString(),
          ngayDongDangKy: new Date(now + 10 * day).toISOString(),
          hanTienDo: new Date(now + 30 * day).toISOString(),
          hanTongKet: new Date(now + 60 * day).toISOString(),
          ngayNghiemThu: new Date(now + 75 * day).toISOString(),
        },
      });
      assert.strictEqual(r.status, 201, `Tạo đợt thất bại: ${JSON.stringify(r.data)}`);
      maDot = r.data.maDot;
      created.dotIds.push(maDot);
    });

    let maDeTai = null;
    await step('TC-15..TC-21', 'GV1 đề xuất đề tài -> SV không thấy khi CHO_DUYET -> QTV duyệt -> GV2 sửa bị 403', async () => {
      const createRes = await api('/de-tai', {
        method: 'POST',
        token: gv1Auth.access_token,
        body: {
          tenDeTai: `Hệ thống kiểm thử E2E kiến trúc SOA ${suffix}`,
          moTa: 'Đề tài thử nghiệm tự động hóa quy trình kiểm thử tích hợp xuyên dịch vụ SOA-NCKH.',
          tuKhoa: 'SOA, E2E, NestJS, RabbitMQ',
          maNganh,
          maDot,
          gpaYeuCau: 2.5,
          soLuongToiDa: 1,
        },
      });
      assert.strictEqual(createRes.status, 201, `Đề xuất đề tài thất bại: ${JSON.stringify(createRes.data)}`);
      assert.strictEqual(createRes.data.maGV, gv1Code);
      assert.strictEqual(createRes.data.trangThai, 'CHO_DUYET');
      maDeTai = createRes.data.maDeTai;
      created.deTaiIds.push(maDeTai);

      // SV không được thấy đề tài CHO_DUYET
      const svSee = await api(`/de-tai/${maDeTai}`, { token: sv1Auth.access_token });
      assert.ok([403, 404].includes(svSee.status), 'SV không được xem đề tài chưa mở');

      // GV khác sửa bị 403
      const gv2Edit = await api(`/de-tai/${maDeTai}`, {
        method: 'PATCH',
        token: gv2Auth.access_token,
        body: { tenDeTai: 'Sửa trái phép' },
      });
      assert.strictEqual(gv2Edit.status, 403);

      // QTV duyệt CHO_DUYET -> DANG_MO
      const duyetRes = await api(`/de-tai/${maDeTai}/duyet`, {
        method: 'PATCH',
        token: adminToken,
      });
      assert.strictEqual(duyetRes.status, 200);
      assert.strictEqual(duyetRes.data.trangThai, 'DANG_MO');

      // Duyệt lại đề tài đã DANG_MO -> 409 TRANG_THAI_KHONG_HOP_LE
      const duyetAgain = await api(`/de-tai/${maDeTai}/duyet`, {
        method: 'PATCH',
        token: adminToken,
      });
      assert.strictEqual(duyetAgain.status, 409);
      assert.strictEqual(duyetAgain.data.code, 'TRANG_THAI_KHONG_HOP_LE');
    });

    // ------------------------------------------------------------------
    // 5. Đăng ký, Từ chối thiếu lý do & Duyệt đồng thời khóa chỉ tiêu
    // ------------------------------------------------------------------
    console.log('\n[Nhóm 5] Đăng ký & Khóa chỉ tiêu đồng thời (TC-25 → TC-33, TC-49, TC-50)');

    await step('TC-25..TC-31', 'SV1 đăng ký -> từ chối thiếu lý do (400) -> từ chối hợp lệ -> đăng ký lại', async () => {
      const dk1 = await api('/dang-ky', {
        method: 'POST',
        token: sv1Auth.access_token,
        body: { maDeTai },
      });
      assert.strictEqual(dk1.status, 201, `Đăng ký SV1 thất bại: ${JSON.stringify(dk1.data)}`);
      created.dangKyIds.push(dk1.data.maDangKy);

      const noReason = await api(`/dang-ky/${dk1.data.maDangKy}/tu-choi`, {
        method: 'PATCH',
        token: gv1Auth.access_token,
        body: { lyDo: '   ' },
      });
      assert.strictEqual(noReason.status, 400);
      assert.strictEqual(noReason.data.code, 'THIEU_LY_DO');

      const withReason = await api(`/dang-ky/${dk1.data.maDangKy}/tu-choi`, {
        method: 'PATCH',
        token: gv1Auth.access_token,
        body: { lyDo: 'Chưa đủ đề cương chi tiết' },
      });
      assert.strictEqual(withReason.status, 200);
      assert.strictEqual(withReason.data.trangThai, 'BI_TU_CHOI');
    });

    await step('TC-49/TC-50', 'Duyệt đồng thời 2 đăng ký trên đề tài chỉ tiêu 1 -> đúng 1 thành công, 1 HET_CHI_TIEU', async () => {
      const dkSv1 = await api('/dang-ky', {
        method: 'POST',
        token: sv1Auth.access_token,
        body: { maDeTai },
      });
      const dkSv2 = await api('/dang-ky', {
        method: 'POST',
        token: sv2Auth.access_token,
        body: { maDeTai },
      });
      assert.strictEqual(dkSv1.status, 201);
      assert.strictEqual(dkSv2.status, 201);
      created.dangKyIds.push(dkSv1.data.maDangKy, dkSv2.data.maDangKy);

      const [a1, a2] = await Promise.all([
        api(`/dang-ky/${dkSv1.data.maDangKy}/duyet`, { method: 'PATCH', token: gv1Auth.access_token }),
        api(`/dang-ky/${dkSv2.data.maDangKy}/duyet`, { method: 'PATCH', token: gv1Auth.access_token }),
      ]);
      const statuses = [a1.status, a2.status].sort();
      assert.deepStrictEqual(statuses, [200, 409], `Kỳ vọng [200, 409] nhưng nhận ${JSON.stringify(statuses)}`);
      const failed = a1.status === 409 ? a1 : a2;
      assert.strictEqual(failed.data.code, 'HET_CHI_TIEU');
    });

    // ------------------------------------------------------------------
    // 6. Thông báo, Nhật ký & Báo cáo
    // ------------------------------------------------------------------
    console.log('\n[Nhóm 6] Thông báo, Nhật ký & Báo cáo (TC-34 → TC-40, TC-70, TC-71)');

    await step('TC-34/TC-35', 'Tra cứu hộp thư thông báo (SV) và nhật ký hoạt động (QTV)', async () => {
      if (healthData?.services?.notification?.status !== 'up') return 'SKIP';
      const tb = await api('/thong-bao', { token: sv1Auth.access_token });
      assert.strictEqual(tb.status, 200);
      const log = await api('/nhat-ky', { token: adminToken });
      assert.strictEqual(log.status, 200);
    });

    await step('TC-36..TC-40', 'Thống kê tổng quan, thống kê đề tài và quy đổi giờ NCKH', async () => {
      if (healthData?.services?.report?.status !== 'up') return 'SKIP';
      const tq = await api('/bao-cao/tong-quan', { token: adminToken });
      assert.strictEqual(tq.status, 200);
      const dt = await api('/bao-cao/de-tai', { token: adminToken });
      assert.strictEqual(dt.status, 200);
      const gio = await api('/bao-cao/gio-nckh', { token: adminToken });
      assert.strictEqual(gio.status, 200);
    });

    // ------------------------------------------------------------------
    // 7. AI Service (RAG kiểm tra trùng & Gợi ý thành viên hội đồng)
    // ------------------------------------------------------------------
    console.log('\n[Nhóm 7] AI Service — RAG & Gợi ý hội đồng (TC-72 → TC-77)');

    await step('TC-72..TC-75', 'POST /ai/kiem-tra-trung trả mức trùng, top-K, nhận xét và lưu ý BR-22', async () => {
      if (healthData?.services?.ai?.status !== 'up') return 'SKIP';
      const r = await api('/ai/kiem-tra-trung', {
        method: 'POST',
        token: gv1Auth.access_token,
        body: {
          tenDeTai: 'Xây dựng trợ lý ảo tư vấn tuyển sinh đại học ứng dụng RAG và LLM',
          moTa: 'Chatbot hỏi đáp quy chế tuyển sinh dựa trên cơ sở dữ liệu vector.',
          tuKhoa: 'chatbot, RAG, LLM, tuyển sinh',
          luuKetQua: false,
        },
      });
      assert.strictEqual(r.status, 200, `AI kiểm tra trùng lỗi: ${JSON.stringify(r.data)}`);
      assert.ok(['CAO', 'TRUNG_BINH', 'THAP'].includes(r.data.mucTrung));
      assert.ok(['MAU', 'LLM'].includes(r.data.nguonNhanXet));
      assert.ok(Array.isArray(r.data.danhSachTuongDong));
      assert.ok(String(r.data.luuY || '').includes('BR-22'));
    });

    await step('TC-76/TC-77', 'GET /ai/goi-y-hoi-dong lọc GV hướng dẫn và GV cùng khoa (BR-20)', async () => {
      if (healthData?.services?.ai?.status !== 'up') return 'SKIP';
      const r = await api(`/ai/goi-y-hoi-dong?maDeTai=${maDeTai}&soNguoi=5`, { token: adminToken });
      assert.strictEqual(r.status, 200, `Gợi ý hội đồng lỗi: ${JSON.stringify(r.data)}`);
      assert.strictEqual(r.data.maGVHuongDan, gv1Code);
      for (const item of r.data.danhSachGoiY || []) {
        assert.notStrictEqual(item.maGV, gv1Code, 'Không được gợi ý GV hướng dẫn (BR-20)');
        if (r.data.maKhoaBiLoai) {
          assert.notStrictEqual(item.maKhoa, r.data.maKhoaBiLoai, 'Không được gợi ý GV cùng khoa (BR-20)');
        }
      }
    });
  } finally {
    // Dọn dẹp toàn bộ dữ liệu test để giữ sạch CSDL demo
    if (adminToken) {
      for (const id of created.dangKyIds) {
        await api(`/dang-ky/${id}`, { method: 'DELETE', token: adminToken }).catch(() => null);
      }
      for (const id of created.deTaiIds) {
        await api(`/de-tai/${id}`, { method: 'DELETE', token: adminToken }).catch(() => null);
      }
      for (const id of created.dotIds) {
        await api(`/dot-de-tai/${id}`, { method: 'DELETE', token: adminToken }).catch(() => null);
      }
      for (const id of created.taiKhoanIds) {
        await api(`/tai-khoan/${id}`, { method: 'DELETE', token: adminToken }).catch(() => null);
      }
      for (const maSV of created.maSVs) {
        await api(`/sinh-vien/${maSV}`, { method: 'DELETE', token: adminToken }).catch(() => null);
      }
      for (const maGV of created.maGVs) {
        await api(`/giang-vien/${maGV}`, { method: 'DELETE', token: adminToken }).catch(() => null);
      }
    }
  }

  console.log(`\n=== KẾT QUẢ E2E: ${passed} PASS, ${skipped} SKIP ===`);
  if (skipped > 0) {
    console.log('Lưu ý: Một số bước bị SKIP vì dịch vụ phụ thuộc chưa bật; bật đủ 7 dịch vụ để chạy 100% kịch bản.');
  }
}

main().catch((err) => {
  console.error('\n❌ KIỂM THỬ TOÀN HỆ THỐNG THẤT BẠI:', err?.message || err);
  process.exit(1);
});
