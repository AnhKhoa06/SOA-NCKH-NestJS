import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Body,
  Headers,
  Param,
  ParseIntPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, Roles, RolesGuard } from '@app/common';
import type { CurrentUserPayload } from '@app/common';
import { DeTaiService } from './de-tai.service';
import { ChuyenTrangThaiDto } from './dto/chuyen-trang-thai.dto';
import { CreateDeTaiDto } from './dto/create-de-tai.dto';
import { QueryDeTaiDto } from './dto/query-de-tai.dto';
import { TuChoiDeTaiDto } from './dto/tu-choi-de-tai.dto';
import { UpdateDeTaiDto } from './dto/update-de-tai.dto';

@UseGuards(RolesGuard)
@Controller('de-tai')
export class DeTaiController {
  constructor(private readonly deTaiService: DeTaiService) {}

  // POST /de-tai: chỉ GV hoặc QTV
  @Roles('GV', 'QTV')
  @Post()
  createDeTai(
    @Body() body: CreateDeTaiDto,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('authorization') auth?: string,
  ) {
    return this.deTaiService.createDeTai(body, user, auth);
  }

  // GET /de-tai (A5, FR-09): lọc theo từ khóa, ngành, giảng viên, trạng thái, phân trang và vai trò
  @Get()
  getAllDeTai(
    @Query() query: QueryDeTaiDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.deTaiService.getAllDeTai(query, user);
  }

  // GET /de-tai/:id (A0, A5, FR-09): trả đủ thông tin đề tài + mốc đợt + số chỗ còn lại theo quyền xem
  @Get(':id')
  getDeTaiById(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('authorization') auth?: string,
  ) {
    return this.deTaiService.findOneForUser(id, user, auth);
  }

  // PATCH / PUT /de-tai/:id: chỉ GV sở hữu đề tài hoặc QTV
  @Roles('GV', 'QTV')
  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateDeTaiDto,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('authorization') auth?: string,
  ) {
    return this.deTaiService.update(id, body, user, auth);
  }

  @Roles('GV', 'QTV')
  @Put(':id')
  updatePut(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateDeTaiDto,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('authorization') auth?: string,
  ) {
    return this.deTaiService.update(id, body, user, auth);
  }

  // A4 (FR-08): QTV duyệt đề tài (CHO_DUYET -> DANG_MO)
  @Roles('QTV')
  @Patch(':id/duyet')
  duyet(@Param('id', ParseIntPipe) id: number) {
    return this.deTaiService.duyet(id);
  }

  // A4 (FR-08): QTV từ chối đề tài (CHO_DUYET -> BI_TU_CHOI, bắt buộc lý do)
  @Roles('QTV')
  @Patch(':id/tu-choi')
  tuChoi(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: TuChoiDeTaiDto,
  ) {
    return this.deTaiService.tuChoi(id, body.lyDo ?? body.lyDoTuChoi);
  }

  // A4 (FR-08): QTV đóng đề tài (DANG_MO -> DA_DONG)
  @Roles('QTV')
  @Patch(':id/dong')
  dong(@Param('id', ParseIntPipe) id: number) {
    return this.deTaiService.dong(id);
  }

  // A4 (FR-08): QTV mở lại đề tài (DA_DONG -> DANG_MO)
  @Roles('QTV')
  @Patch(':id/mo')
  mo(@Param('id', ParseIntPipe) id: number) {
    return this.deTaiService.mo(id);
  }

  // B2 (FR-26): Chuyển trạng thái nhiều bước (DA_DONG -> DANG_THUC_HIEN -> CHO_NGHIEM_THU...)
  @Roles('GV', 'QTV')
  @Patch(':id/trang-thai')
  chuyenTrangThai(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: ChuyenTrangThaiDto,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('authorization') auth?: string,
  ) {
    return this.deTaiService.chuyenTrangThaiQuaApi(id, body, user, auth);
  }

  // Đợt 1: Cập nhật mốc thời gian thực hiện / gia hạn nghiệm thu cho đề tài
  @Roles('GV', 'QTV')
  @Patch(':id/moc-thoi-gian')
  capNhatMocThoiGian(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      ngayBatDauThucHien?: string;
      hanBaoCaoTienDo?: string;
      hanKetThuc?: string;
    },
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.deTaiService.capNhatMocThoiGian(id, body, user);
  }

  // D8: Cập nhật mức trùng AI cho đề tài sau khi kiểm tra trực tiếp trên giao diện
  @Roles('GV', 'QTV')
  @Patch(':id/muc-trung')
  capNhatMucTrung(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { mucTrung?: string; diemTuongDongMax?: number | null },
  ) {
    return this.deTaiService.capNhatMucTrung(
      id,
      body?.mucTrung,
      body?.diemTuongDongMax,
    );
  }

  // DELETE /de-tai/:id: chỉ GV sở hữu đề tài hoặc QTV
  @Roles('GV', 'QTV')
  @Delete(':id')
  remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('authorization') auth?: string,
  ) {
    return this.deTaiService.remove(id, user, auth);
  }
}
