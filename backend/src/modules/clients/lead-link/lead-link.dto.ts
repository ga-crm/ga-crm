import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { CreateClientDto } from '../profile/client.dto.js';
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

/**
 * Decided 10/12/2026 (owner): a lead marked "Đã chốt" becomes a client. The agent fills the
 * client's required fields (MAN-2: policy number, role, client code for the holder, name); the
 * client belongs to the lead's agent, so the agent is not chosen here.
 */
export class ConvertLeadDto extends OmitType(CreateClientDto, ['agentCode'] as const) {}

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
