import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser, Roles } from '@app/common';
import type { CurrentUserPayload } from '@app/common';
import {
  CreateTaiKhoanDto,
  DatLaiMatKhauDto,
  DoiMatKhauDto,
} from './dto/tai-khoan.dto';
import { TaiKhoanService } from './tai-khoan.service';

@Controller('tai-khoan')
@Roles('QTV')
export class TaiKhoanController {
  constructor(private readonly svc: TaiKhoanService) {}

  @Post()
  tao(@Body() dto: CreateTaiKhoanDto, @Headers('authorization') auth?: string) {
    return this.svc.tao(dto, auth);
  }

  @Post('dong-bo-ho-so')
  dongBoHoSo(
    @Body() body: { vaiTro: 'SV' | 'GV'; matKhauMacDinh?: string },
    @Headers('authorization') auth?: string,
  ) {
    return this.svc.dongBoHoSo(body?.vaiTro, body?.matKhauMacDinh, auth);
  }

  @Get()
  danhSach(
    @Query('page') page?: string,
    @Query('size') size?: string,
    @Query('vaiTro') vaiTro?: string,
    @Query('q') q?: string,
  ) {
    return this.svc.danhSach(Number(page), Number(size), vaiTro, q);
  }

  // Mọi vai trò xem được tài khoản của chính mình (khai báo trước các route có :id)
  @Roles('QTV', 'GV', 'SV')
  @Get('me')
  toi(@CurrentUser('sub') sub: string) {
    return this.svc.toi(Number(sub));
  }

  // Mọi vai trò đều cập nhật được email tài khoản của chính mình
  @Roles('QTV', 'GV', 'SV')
  @Patch('me')
  capNhatToi(
    @CurrentUser('sub') sub: string,
    @Body() body: { email?: string },
  ) {
    return this.svc.capNhatEmail(Number(sub), body?.email);
  }

  // Mọi vai trò đều đổi được mật khẩu của chính mình
  @Roles('QTV', 'GV', 'SV')
  @HttpCode(200)
  @Patch('me/mat-khau')
  doiMatKhau(@CurrentUser('sub') sub: string, @Body() dto: DoiMatKhauDto) {
    return this.svc.doiMatKhau(Number(sub), dto.matKhauCu, dto.matKhauMoi);
  }

  @Roles('QTV', 'GV', 'SV')
  @Patch('dong-bo-email')
  dongBoEmail(
    @CurrentUser() user: CurrentUserPayload,
    @Body() body: { maDinhDanh: string; email?: string | null },
  ) {
    const ma = (body?.maDinhDanh || '').trim().toUpperCase();
    if (
      user.role !== 'QTV' &&
      user.maDinhDanh?.toUpperCase() !== ma
    ) {
      throw new ForbiddenException('Không có quyền đồng bộ email tài khoản khác');
    }
    return this.svc.dongBoEmailTheoMa(ma, body?.email);
  }

  @Patch(':id/khoa')
  khoa(@Param('id', ParseIntPipe) id: number, @CurrentUser('sub') sub: string) {
    return this.svc.khoa(id, Number(sub));
  }

  @Patch(':id/mo-khoa')
  moKhoa(@Param('id', ParseIntPipe) id: number) {
    return this.svc.moKhoa(id);
  }

  @Patch(':id/dat-lai-mat-khau')
  datLai(@Param('id', ParseIntPipe) id: number, @Body() dto: DatLaiMatKhauDto) {
    return this.svc.datLaiMatKhau(id, dto.matKhauMoi);
  }

  @Delete(':id')
  xoa(@Param('id', ParseIntPipe) id: number, @CurrentUser('sub') sub: string) {
    return this.svc.xoa(id, Number(sub));
  }
}
