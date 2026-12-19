import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import type { Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import 'multer';
import { CurrentUser, Roles, RolesGuard } from '@app/common';
import type { CurrentUserPayload } from '@app/common';
import { NopHoSoDto } from './dto/nop-ho-so.dto';
import { HoSoDeTaiService } from './ho-so-de-tai.service';

@UseGuards(RolesGuard)
@Controller('de-tai/:id/ho-so')
export class HoSoDeTaiController {
  constructor(private readonly hoSoService: HoSoDeTaiService) {}

  @Roles('GV', 'SV')
  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        files: 1,
        fileSize: Number(process.env.FILE_MAX_MB ?? 10) * 1024 * 1024,
      },
    }),
  )
  nopHoSo(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: NopHoSoDto,
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('authorization') auth?: string,
  ) {
    return this.hoSoService.nopHoSo(id, dto.loai, file, user, auth);
  }

  @Roles('GV', 'SV', 'QTV')
  @Get()
  danhSachHoSo(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: CurrentUserPayload,
    @Query('loai') loai?: string,
    @Headers('authorization') auth?: string,
  ) {
    return this.hoSoService.danhSachHoSo(id, user, loai, auth);
  }

  @Roles('GV', 'SV', 'QTV')
  @Get(':maHoSo/tai')
  async taiHoSo(
    @Param('id', ParseIntPipe) id: number,
    @Param('maHoSo', ParseIntPipe) maHoSo: number,
    @CurrentUser() user: CurrentUserPayload,
    @Res() res: Response,
    @Query('download') download?: string,
    @Headers('authorization') auth?: string,
  ) {
    const { buffer, tenTep, contentType } = await this.hoSoService.layTepHoSo(
      id,
      maHoSo,
      user,
      auth,
    );
    const disposition = download === '1' ? 'attachment' : 'inline';
    res.setHeader('Content-Type', contentType);
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename*=UTF-8''${encodeURIComponent(tenTep)}`,
    );
    res.send(buffer);
  }

  @Roles('GV', 'SV', 'QTV')
  @Delete(':maHoSo')
  xoaHoSo(
    @Param('id', ParseIntPipe) id: number,
    @Param('maHoSo', ParseIntPipe) maHoSo: number,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.hoSoService.xoaHoSo(id, maHoSo, user);
  }
}
