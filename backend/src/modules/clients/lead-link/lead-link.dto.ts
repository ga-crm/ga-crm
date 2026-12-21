import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsDefined,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { ClientPolicyDetailsDto, CreateClientDto } from '../profile/client.dto.js';
import {
  APPLICATION_KEY,
  CONVERT_POLICY_STATUSES,
} from '../shared/client.constants.js';
import type { ConvertPolicyStatus } from '../shared/client.constants.js';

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

/** Decided 21/12/2026 (owner): the policy of a lead won, its status picked from two. */
export class ConvertPolicyDto extends OmitType(ClientPolicyDetailsDto, [
  'status',
] as const) {
  @ApiProperty({
    enum: CONVERT_POLICY_STATUSES,
    description:
      'Đang hiệu lực: hợp đồng đã phát hành, lead sang Đã phát hành HĐ. Chờ phát hành: hồ sơ đang thẩm định',
  })
  @IsIn(CONVERT_POLICY_STATUSES)
  status: ConvertPolicyStatus;
}

/**
 * Decided 10/12/2026 (owner): a lead marked "Đã chốt" becomes a client. The agent fills the
 * client's required fields (MAN-2: policy number, role, client code for the holder, name); the
 * client belongs to the lead's agent, so the agent is not chosen here.
 */
export class ConvertLeadDto extends OmitType(CreateClientDto, [
  'agentCode',
  'policy',
] as const) {
  @ApiProperty({ type: () => ConvertPolicyDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => ConvertPolicyDto)
  policy: ConvertPolicyDto;

  /** Decided 22/12/2026 (owner): the lead's application number, required to win it (LEAD-11, LEAD-19). */
  @ApiProperty({
    example: 'HS12345',
    description:
      'Số hồ sơ YCBH, 4-20 chữ và số; điền sẵn từ lead, lưu lại vào lead',
  })
  @Transform(trimmed)
  @IsString()
  @Matches(APPLICATION_KEY)
  applicationNo: string;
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
