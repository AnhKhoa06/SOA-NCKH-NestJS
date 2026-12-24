import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseIntPipe,
  Patch,
  Put,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, Roles, RolesGuard } from '@app/common';
import type { CurrentUserPayload } from '@app/common';
import { KinhPhiService } from './kinh-phi.service';
import {
  ChuyenTrangThaiKinhPhiDto,
  UpsertKinhPhiDto,
} from './kinh-phi.dto';

@UseGuards(RolesGuard)
@Controller('de-tai')
export class KinhPhiController {
  constructor(private readonly kinhPhiService: KinhPhiService) {}

  // Đặt trước :id để không bị trùng route với GET /de-tai/:id
  @Roles('GV', 'QTV')
  @Get('kinh-phi/tong-hop')
  tongHop(@CurrentUser() user: CurrentUserPayload) {
    return this.kinhPhiService.tongHopKinhPhi(user);
  }

  @Roles('SV', 'GV', 'QTV')
  @Get(':id/kinh-phi')
  xemKinhPhi(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('authorization') auth?: string,
  ) {
    return this.kinhPhiService.xemKinhPhi(id, user, auth);
  }

  @Roles('GV', 'QTV')
  @Put(':id/kinh-phi')
  luuDuToan(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpsertKinhPhiDto,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('authorization') auth?: string,
  ) {
    return this.kinhPhiService.luuDuToan(id, dto, user, auth);
  }

  @Roles('QTV')
  @Patch(':id/kinh-phi/trang-thai')
  chuyenTrangThai(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ChuyenTrangThaiKinhPhiDto,
    @CurrentUser() user: CurrentUserPayload,
    @Headers('authorization') auth?: string,
  ) {
    return this.kinhPhiService.chuyenTrangThai(id, dto, user, auth);
  }
}
