import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { APPLICATION_KEY } from '../shared/client.constants.js';

const trimmed = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** LEAD-32: the client a lead became, and the application if the agent knows it. */
export class LinkLeadDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  clientId: string;

  @ApiPropertyOptional({ example: 'A0001' })
  @IsOptional()
  @Matches(APPLICATION_KEY)
  applicationNo?: string;
}

/** LEAD-32: undoing a link needs a reason. */
export class UnlinkLeadDto {
  @ApiProperty({ example: 'Liên kết nhầm khách hàng trùng tên' })
  @Transform(trimmed)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason: string;
}

export class LinkSuggestionsQueryDto {
  @ApiPropertyOptional({
    description: 'Tìm theo tên, mã hợp đồng hoặc số điện thoại',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}
