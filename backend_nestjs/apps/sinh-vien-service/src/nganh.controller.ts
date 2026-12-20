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
import { NganhService } from './nganh.service';
import { CreateNganhDto } from './dto/create-nganh.dto';
import { UpdateNganhDto } from './dto/update-nganh.dto';
import { QueryNganhDto } from './dto/query-nganh.dto';

@UseGuards(RolesGuard)
@Controller('nganh')
export class NganhController {
  constructor(private readonly service: NganhService) {}

  @Roles('QTV')
  @Post('import')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    }),
  )
  importNganh(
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
    @Body() dto: CreateNganhDto,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('x-correlation-id') correlationId?: string,
  ) {
    return this.service.create(dto, user, correlationId);
  }

  @Get()
  findAll(@Query() q: QueryNganhDto) {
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
    @Body() dto: UpdateNganhDto,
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
