import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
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
import { Roles, RolesGuard } from '@app/common';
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
  importKhoa(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('Vui lòng tải lên tệp .csv hoặc .xlsx');
    }
    return this.service.importFromFile(file);
  }

  @Roles('QTV')
  @Post()
  create(@Body() dto: CreateKhoaDto) {
    return this.service.create(dto);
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
  update(@Param('ma') ma: string, @Body() dto: UpdateKhoaDto) {
    return this.service.update(ma, dto);
  }

  @Roles('QTV')
  @Delete(':ma')
  remove(@Param('ma') ma: string) {
    return this.service.remove(ma);
  }
}
