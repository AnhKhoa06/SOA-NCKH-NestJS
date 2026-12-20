import {
  BadRequestException,
  Body,
  Controller,
  Delete,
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
import { KhoaService } from './khoa.service';
import { CreateKhoaDto } from './dto/create-khoa.dto';
import { UpdateKhoaDto } from './dto/update-khoa.dto';
import { QueryKhoaDto } from './dto/query-khoa.dto';

@UseGuards(RolesGuard)
@Controller('khoa')
export class KhoaController {
  constructor(private readonly service: KhoaService) {}

  @Roles('QTV')
  @Post('import')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    }),
  )
  importKhoa(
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
    @Body() dto: CreateKhoaDto,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('x-correlation-id') correlationId?: string,
  ) {
    return this.service.create(dto, user, correlationId);
  }

  @Get()
  findAll(@Query() q: QueryKhoaDto) {
    return this.service.findAll(q);
  }

  @Get(':ma')
  findOne(@Param('ma') ma: string) {
    return this.service.findOne(ma);
  }

  @Roles('QTV')
  @Patch(':ma')
  update(
    @Param('ma') ma: string,
    @Body() dto: UpdateKhoaDto,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('x-correlation-id') correlationId?: string,
  ) {
    return this.service.update(ma, dto, user, correlationId);
  }

  @Roles('QTV')
  @Delete(':ma')
  remove(
    @Param('ma') ma: string,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('x-correlation-id') correlationId?: string,
  ) {
    return this.service.remove(ma, user, correlationId);
  }
}
