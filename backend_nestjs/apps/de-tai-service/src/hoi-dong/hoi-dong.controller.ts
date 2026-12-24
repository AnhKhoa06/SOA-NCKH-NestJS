import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, Roles, RolesGuard } from '@app/common';
import type { CurrentUserPayload } from '@app/common';
import { ChamDiemDto } from './dto/cham-diem.dto';
import { ChotHoiDongDto } from './dto/chot-hoi-dong.dto';
import { CreateHoiDongDto } from './dto/create-hoi-dong.dto';
import { QueryHoiDongDto } from './dto/query-hoi-dong.dto';
import { HoiDongService } from './hoi-dong.service';

@UseGuards(RolesGuard)
@Controller('hoi-dong')
export class HoiDongController {
  constructor(private readonly service: HoiDongService) {}

  @Roles('QTV')
  @Post()
  create(
    @Body() dto: CreateHoiDongDto,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('authorization') auth?: string,
    @Headers('x-correlation-id') correlationId?: string,
  ) {
    return this.service.create(dto, user, auth, correlationId);
  }

  @Roles('QTV', 'GV')
  @Get()
  findAll(
    @Query() query: QueryHoiDongDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.service.findAll(query, user);
  }

  @Roles('QTV', 'GV', 'SV')
  @Get('ket-qua-de-tai/:maDeTai')
  ketQuaTheoDeTai(
    @Param('maDeTai', ParseIntPipe) maDeTai: number,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('authorization') auth?: string,
    @Headers('x-correlation-id') correlationId?: string,
  ) {
    return this.service.ketQuaTheoDeTai(maDeTai, user, auth, correlationId);
  }

  @Roles('QTV', 'GV')
  @Get(':id')
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.service.findOne(id, user);
  }

  @Roles('QTV')
  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateHoiDongDto,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('authorization') auth?: string,
    @Headers('x-correlation-id') correlationId?: string,
  ) {
    return this.service.update(id, dto, user, auth, correlationId);
  }

  @Roles('QTV')
  @Patch(':id/chot')
  chotHoiDong(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ChotHoiDongDto,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('x-correlation-id') correlationId?: string,
  ) {
    return this.service.chotHoiDong(id, dto ?? {}, user, correlationId);
  }

  @Roles('GV')
  @Put(':id/diem')
  chamDiem(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ChamDiemDto,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('x-correlation-id') correlationId?: string,
  ) {
    return this.service.chamDiem(id, dto, user, correlationId);
  }

  @Roles('GV')
  @Patch(':id/chot-diem')
  chotDiem(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('x-correlation-id') correlationId?: string,
  ) {
    return this.service.chotDiem(id, user, correlationId);
  }

  @Roles('QTV')
  @Delete(':id')
  remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('x-correlation-id') correlationId?: string,
  ) {
    return this.service.remove(id, user, correlationId);
  }
}
