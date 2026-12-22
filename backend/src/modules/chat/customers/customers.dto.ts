import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { CUSTOMER_KINDS } from '../shared/chat-customers.rules.js';
import type { CustomerKind } from '../shared/chat-customers.rules.js';

/** The cards one request may ask for, of each kind. */
const MAX_CARDS = 50;

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const list = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.split(',').filter(Boolean) : value;

export class CustomerRefDto {
  @ApiProperty({ enum: CUSTOMER_KINDS })
  @IsIn(CUSTOMER_KINDS)
  kind: CustomerKind;

  @ApiProperty()
  @IsUUID()
  id: string;
}

export class CustomerSearchQueryDto {
  @ApiProperty({
    minLength: 2,
    description:
      'Tên khách, hoặc số điện thoại mà người tìm được xem; khách hàng tìm được theo số hợp đồng',
  })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  q: string;
}

export class CustomerCardsQueryDto {
  @ApiPropertyOptional({ description: 'Id lead, cách nhau bằng dấu phẩy' })
  @IsOptional()
  @Transform(list)
  @IsArray()
  @ArrayMaxSize(MAX_CARDS)
  @IsUUID(undefined, { each: true })
  leads: string[] = [];

  @ApiPropertyOptional({
    description: 'Id khách hàng, cách nhau bằng dấu phẩy',
  })
  @IsOptional()
  @Transform(list)
  @IsArray()
  @ArrayMaxSize(MAX_CARDS)
  @IsUUID(undefined, { each: true })
  clients: string[] = [];
}
