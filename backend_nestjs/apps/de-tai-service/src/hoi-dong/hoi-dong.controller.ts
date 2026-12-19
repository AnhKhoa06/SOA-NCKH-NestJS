import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Roles, RolesGuard } from '@app/common';
import { CreateHoiDongDto } from './dto/create-hoi-dong.dto';
import { HoiDongService } from './hoi-dong.service';

@UseGuards(RolesGuard)
@Controller('hoi-dong')
export class HoiDongController {
  constructor(private readonly service: HoiDongService) {}

  @Roles('QTV')
  @Post()
  create(@Body() dto: CreateHoiDongDto) {
    return this.service.create(dto);
  }

  @Roles('QTV', 'GV')
  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Roles('QTV')
  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateHoiDongDto,
  ) {
    return this.service.update(id, dto);
  }

  @Roles('QTV')
  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.service.remove(id);
  }
}
