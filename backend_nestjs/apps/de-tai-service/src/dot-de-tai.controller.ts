import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Roles, RolesGuard } from '@app/common';
import { DotDeTaiService } from './dot-de-tai.service';
import { CreateDotDeTaiDto } from './dto/create-dot-de-tai.dto';
import { QueryDotDeTaiDto } from './dto/query-dot-de-tai.dto';
import { UpdateDotDeTaiDto } from './dto/update-dot-de-tai.dto';

@UseGuards(RolesGuard)
@Controller('dot-de-tai')
export class DotDeTaiController {
  constructor(private readonly dotService: DotDeTaiService) {}

  @Roles('QTV')
  @Post()
  create(@Body() dto: CreateDotDeTaiDto) {
    return this.dotService.create(dto);
  }

  @Get()
  findAll(@Query() query: QueryDotDeTaiDto) {
    return this.dotService.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.dotService.findOne(id);
  }

  @Roles('QTV')
  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateDotDeTaiDto) {
    return this.dotService.update(id, dto);
  }

  @Roles('QTV')
  @Patch(':id/dong')
  dong(@Param('id', ParseIntPipe) id: number) {
    return this.dotService.dong(id);
  }

  @Roles('QTV')
  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.dotService.remove(id);
  }
}
