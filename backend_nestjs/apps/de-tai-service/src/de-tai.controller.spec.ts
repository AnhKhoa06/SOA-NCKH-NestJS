import { ForbiddenException, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY, RolesGuard } from '@app/common';
import { DeTaiController } from './de-tai.controller';
import { DotDeTaiController } from './dot-de-tai.controller';
import { HoSoDeTaiController } from './ho-so-de-tai.controller';
import { CreateDeTaiDto } from './dto/create-de-tai.dto';
import { CreateDotDeTaiDto } from './dto/create-dot-de-tai.dto';
import { NopHoSoDto } from './dto/nop-ho-so.dto';

describe('Topic Controllers - Phân quyền & DTO (B5)', () => {
  const reflector = new Reflector();
  const guard = new RolesGuard(reflector);
  const pipe = new ValidationPipe({ whitelist: true, transform: true });

  const makeCtx = (handler: Function, role: 'QTV' | 'GV' | 'SV') =>
    ({
      getHandler: () => handler,
      getClass: () => DeTaiController,
      switchToHttp: () => ({
        getRequest: () => ({ user: { sub: '1', username: role, role, maDinhDanh: role } }),
      }),
    }) as any;

  it('kiểm tra metadata @Roles trên các endpoint quan trọng của DeTai và DotDeTai', () => {
    expect(reflector.get(ROLES_KEY, DeTaiController.prototype.duyet)).toEqual(['QTV']);
    expect(reflector.get(ROLES_KEY, DeTaiController.prototype.tuChoi)).toEqual(['QTV']);
    expect(reflector.get(ROLES_KEY, DeTaiController.prototype.dong)).toEqual(['QTV']);
    expect(reflector.get(ROLES_KEY, DeTaiController.prototype.mo)).toEqual(['QTV']);
    expect(reflector.get(ROLES_KEY, DotDeTaiController.prototype.create)).toEqual(['QTV']);
    expect(reflector.get(ROLES_KEY, HoSoDeTaiController.prototype.nopHoSo)).toEqual(['GV', 'SV']);
  });

  it('RolesGuard chặn SV gọi POST /de-tai và PATCH /de-tai/:id/duyet (403)', () => {
    expect(() =>
      guard.canActivate(makeCtx(DeTaiController.prototype.createDeTai, 'SV')),
    ).toThrow(ForbiddenException);
    expect(() =>
      guard.canActivate(makeCtx(DeTaiController.prototype.duyet, 'GV')),
    ).toThrow(ForbiddenException);
    expect(guard.canActivate(makeCtx(DeTaiController.prototype.duyet, 'QTV'))).toBe(true);
  });

  it('DTO từ chối GPA > 4.0, chỉ tiêu < 1, loại hồ sơ lạ và mốc đợt sai định dạng', async () => {
    await expect(
      pipe.transform(
        { tenDeTai: 'A', maNganh: 'KTPM', maDot: 1, gpaYeuCau: 4.5, chiTieu: 1 },
        { type: 'body', metatype: CreateDeTaiDto },
      ),
    ).rejects.toThrow();

    await expect(
      pipe.transform(
        { tenDeTai: 'A', maNganh: 'KTPM', maDot: 1, chiTieu: 0 },
        { type: 'body', metatype: CreateDeTaiDto },
      ),
    ).rejects.toThrow();

    await expect(
      pipe.transform({ loai: 'KHONG_HOP_LE' }, { type: 'body', metatype: NopHoSoDto }),
    ).rejects.toThrow();

    await expect(
      pipe.transform(
        {
          tenDot: 'Đợt 1',
          namHoc: '2026-2027',
          ngayMoDangKy: 'sai-ngay',
          ngayDongDangKy: '2026-12-01T00:00:00Z',
          hanTienDo: '2027-01-01T00:00:00Z',
          hanTongKet: '2027-02-01T00:00:00Z',
          ngayNghiemThu: '2027-03-01T00:00:00Z',
        },
        { type: 'body', metatype: CreateDotDeTaiDto },
      ),
    ).rejects.toThrow();
  });
});
