import { PartialType } from '@nestjs/mapped-types';
import { CreateDotDeTaiDto } from './create-dot-de-tai.dto';

export class UpdateDotDeTaiDto extends PartialType(CreateDotDeTaiDto) {}
