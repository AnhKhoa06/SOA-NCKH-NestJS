import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import 'multer';
import { CurrentUser, Roles, RolesGuard } from '@app/common';
import type { CurrentUserPayload } from '@app/common';
import { GiangVienService } from './giang-vien.service';
import { CreateGiangVienDto } from './dto/create-giang-vien.dto';
import { UpdateGiangVienDto } from './dto/update-giang-vien.dto';
import { QueryGiangVienDto } from './dto/query-giang-vien.dto';

@UseGuards(RolesGuard)
@Controller('giang-vien')
export class GiangVienController {
  constructor(private readonly service: GiangVienService) {}

  @Roles('QTV')
  @Post('import')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    }),
  )
  importGiangVien(
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('x-correlation-id') correlationId?: string,
  ) {
    if (!file) {
      throw new BadRequestException('Vui lòng tải lên tệp .csv hoặc .xlsx');
    }
    return this.service.importFromFile(file, user, correlationId);
  }

  @Roles('QTV')
  @Post()
  create(
    @Body() dto: CreateGiangVienDto,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('x-correlation-id') correlationId?: string,
  ) {
    return this.service.create(dto, user, correlationId);
  }

  @Roles('QTV', 'GV')
  @Get()
  async findAll(
    @Query() q: QueryGiangVienDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const res = await this.service.findAll(q);
    if (user.role === 'GV') {
      const myGV = (user.maDinhDanh ?? '').trim().toUpperCase();
      return {
        ...res,
        data: (res.data ?? []).map((gv: any) =>
          String(gv.maGV ?? '').trim().toUpperCase() === myGV
            ? gv
            : {
                maGV: gv.maGV,
                hoTen: gv.hoTen,
                maKhoa: gv.maKhoa,
                trangThai: gv.trangThai,
              },
        ),
      };
    }
    return res;
  }

  @Get(':maGV')
  findOne(
    @Param('maGV') maGV: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    if (user.role === 'GV' && user.maDinhDanh !== maGV) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'KHONG_DU_QUYEN',
        message: 'Chỉ được xem hồ sơ của chính mình',
      });
    }
    return this.service.findOne(maGV);
  }

  @Roles('QTV', 'GV')
  @Patch(':maGV')
  update(
    @Param('maGV') maGV: string,
    @Body() dto: UpdateGiangVienDto,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('authorization') auth?: string,
    @Headers('x-correlation-id') correlationId?: string,
  ) {
    if (user.role === 'GV') {
      if (user.maDinhDanh?.toUpperCase() !== maGV.trim().toUpperCase()) {
        throw new ForbiddenException({
          statusCode: 403,
          code: 'KHONG_DU_QUYEN',
          message: 'Chỉ được cập nhật hồ sơ của chính mình',
        });
      }
      const selfData: UpdateGiangVienDto = {
        ...(dto.hoTen !== undefined ? { hoTen: dto.hoTen } : {}),
        ...(dto.email !== undefined ? { email: dto.email } : {}),
      };
      return this.service.update(maGV, selfData, auth, user, correlationId);
    }
    return this.service.update(maGV, dto, auth, user, correlationId);
  }

  @Roles('QTV')
  @Patch(':maGV/trang-thai')
  doiTrangThai(
    @Param('maGV') maGV: string,
    @Body('trangThai') trangThai: 'HOAT_DONG' | 'NGUNG_HOAT_DONG',
    @CurrentUser() user: CurrentUserPayload,
    @Headers('x-correlation-id') correlationId?: string,
  ) {
    if (trangThai !== 'HOAT_DONG' && trangThai !== 'NGUNG_HOAT_DONG') {
      throw new BadRequestException(
        'trangThai phải là HOAT_DONG hoặc NGUNG_HOAT_DONG',
      );
    }
    return this.service.doiTrangThai(maGV, trangThai, user, correlationId);
  }

  @Roles('QTV')
  @Delete(':maGV')
  remove(
    @Param('maGV') maGV: string,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('x-correlation-id') correlationId?: string,
  ) {
    return this.service.remove(maGV, user, correlationId);
  }
}
