import {
  Body,
  BadRequestException,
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
import { SinhVienService } from './sinh-vien.service';
import { CreateSinhVienDto } from './dto/create-sinh-vien.dto';
import { UpdateSinhVienDto } from './dto/update-sinh-vien.dto';
import { QuerySinhVienDto } from './dto/query-sinh-vien.dto';

@UseGuards(RolesGuard)
@Controller('sinh-vien')
export class SinhVienController {
  constructor(private readonly sinhVienService: SinhVienService) {}

  @Roles('QTV')
  @Post()
  create(
    @Body() data: CreateSinhVienDto,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('x-correlation-id') correlationId?: string,
  ) {
    return this.sinhVienService.create(data, user, correlationId);
  }

  @Roles('QTV')
  @Post('import')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
      fileFilter: (_request, file, callback) => {
        if (!/\.(csv|xlsx|xls)$/i.test(file.originalname || '')) {
          callback(
            new BadRequestException('Chỉ chấp nhận tệp .csv hoặc .xlsx'),
            false,
          );
          return;
        }
        callback(null, true);
      },
    }),
  )
  importExcel(
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('x-correlation-id') correlationId?: string,
  ) {
    if (!file) {
      throw new BadRequestException('Vui lòng tải lên tệp .csv hoặc .xlsx');
    }
    return this.sinhVienService.importFromExcel(file, user, correlationId);
  }

  @Get()
  findAll(
    @Query() q: QuerySinhVienDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.sinhVienService.findAll(q, user);
  }

  // Danh bạ tối giản (chỉ maSV, hoTen, lop, maNganh — không lộ email/GPA) phục vụ hiển thị nhóm SV thực hiện đề tài
  @Get('danh-ba')
  danhBa(@Query('maSV') maSV?: string) {
    return this.sinhVienService.danhBa(maSV);
  }

  @Get(':maSV')
  findOne(
    @Param('maSV') maSV: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    if (user.role === 'SV' && user.maDinhDanh !== maSV) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'KHONG_DU_QUYEN',
        message: 'Chỉ được xem hồ sơ của chính mình',
      });
    }
    return this.sinhVienService.findOne(maSV);
  }

  @Roles('QTV', 'SV')
  @Patch(':maSV')
  update(
    @Param('maSV') maSV: string,
    @Body() data: UpdateSinhVienDto,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('authorization') auth?: string,
    @Headers('x-correlation-id') correlationId?: string,
  ) {
    if (user.role === 'SV') {
      if (user.maDinhDanh?.toUpperCase() !== maSV.trim().toUpperCase()) {
        throw new ForbiddenException({
          statusCode: 403,
          code: 'KHONG_DU_QUYEN',
          message: 'Chỉ được cập nhật hồ sơ của chính mình',
        });
      }
      // SV chỉ được tự sửa họ tên và email, không tự sửa GPA/trạng thái/ngành
      const selfData: UpdateSinhVienDto = {
        ...(data.hoTen !== undefined ? { hoTen: data.hoTen } : {}),
        ...(data.email !== undefined ? { email: data.email } : {}),
      };
      return this.sinhVienService.update(maSV, selfData, auth, user, correlationId);
    }
    return this.sinhVienService.update(maSV, data, auth, user, correlationId);
  }

  @Roles('QTV')
  @Patch(':maSV/trang-thai')
  doiTrangThai(
    @Param('maSV') maSV: string,
    @Body('trangThai') trangThai: 'HOAT_DONG' | 'NGUNG_HOAT_DONG',
    @CurrentUser() user: CurrentUserPayload,
    @Headers('x-correlation-id') correlationId?: string,
  ) {
    if (trangThai !== 'HOAT_DONG' && trangThai !== 'NGUNG_HOAT_DONG') {
      throw new BadRequestException(
        'trangThai phải là HOAT_DONG hoặc NGUNG_HOAT_DONG',
      );
    }
    return this.sinhVienService.doiTrangThai(maSV, trangThai, user, correlationId);
  }

  @Roles('QTV')
  @Delete(':maSV')
  remove(
    @Param('maSV') maSV: string,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('x-correlation-id') correlationId?: string,
  ) {
    return this.sinhVienService.remove(maSV, user, correlationId);
  }
}
