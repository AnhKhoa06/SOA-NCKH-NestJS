import { LichNhacService } from './lich-nhac.service';

describe('LichNhacService (D1)', () => {
  let service: LichNhacService;
  let lichNhacRepo: {
    insert: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
    find: jest.Mock;
  };
  let thongBaoRepo: { insert: jest.Mock };
  let config: { get: jest.Mock };

  beforeEach(() => {
    lichNhacRepo = {
      insert: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({}),
      delete: jest.fn().mockResolvedValue({}),
      find: jest.fn().mockResolvedValue([]),
    };
    thongBaoRepo = { insert: jest.fn().mockResolvedValue({}) };
    config = { get: jest.fn().mockReturnValue('3,1') };

    service = new LichNhacService(
      lichNhacRepo as any,
      thongBaoRepo as any,
      config as any,
    );
  });

  it('tạo lịch nhắc theo các mốc REMIND_DAYS (3,1) cho từng người nhận', async () => {
    const hanChot = new Date('2026-12-20T00:00:00Z');
    await service.taoLichNhac(['GV001', 'SV001'], 'NOP_BAO_CAO', 'DOT1', hanChot);
    expect(lichNhacRepo.insert).toHaveBeenCalledTimes(4);
  });

  it('capNhatLichNhac xóa lịch chưa gửi cũ và tạo lại', async () => {
    const hanChotMoi = new Date('2026-12-25T00:00:00Z');
    await service.capNhatLichNhac(['GV001'], 'NOP_BAO_CAO', 'DOT1', hanChotMoi);
    expect(lichNhacRepo.delete).toHaveBeenCalledWith({
      loai: 'NOP_BAO_CAO',
      maDoiTuong: 'DOT1',
      daGui: false,
    });
    expect(lichNhacRepo.insert).toHaveBeenCalledTimes(2);
  });

  it('quetVaGuiNhacHan tạo ThongBao và đánh dấu daGui = true', async () => {
    lichNhacRepo.find.mockResolvedValueOnce([
      {
        idLichNhac: 99,
        maNguoiNhan: 'SV001',
        loai: 'NOP_BAO_CAO',
        maDoiTuong: 'DOT1',
        mocNgay: 3,
      },
    ]);

    const sent = await service.quetVaGuiNhacHan(new Date());
    expect(sent).toBe(1);
    expect(thongBaoRepo.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        maNguoiNhan: 'SV001',
        loai: 'NHAC_HAN',
        maSuKien: 'REMIND-99',
      }),
    );
    expect(lichNhacRepo.update).toHaveBeenCalledWith(
      { idLichNhac: 99 },
      { daGui: true },
    );
  });
});
