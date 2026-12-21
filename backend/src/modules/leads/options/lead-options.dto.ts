import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { LEAD_OPTION_KINDS } from '../shared/lead.entities.js';
import { CARE_EVERY_MAX_DAYS } from './lead-options.constants.js';
import type { LeadOption, LeadOptionKind } from '../shared/lead.entities.js';

/**
 * Decided 29/11/2026: the icons a list value may carry (Lucide names; the web app draws them). Keep
 * in step with OPTION_ICONS in frontend/src/lib/optionIcons.tsx.
 */
export const OPTION_ICONS = [
  'globe',
  'message-circle',
  'users',
  'user-plus',
  'handshake',
  'megaphone',
  'presentation',
  'phone',
  'mail',
  'calendar',
  'map-pin',
  'store',
  'building-2',
  'briefcase',
  'newspaper',
  'tv',
  'search',
  'share-2',
  'qr-code',
  'link',
  'gift',
  'star',
  'heart',
  'shield-check',
] as const;

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateLeadOptionDto {
  @ApiProperty({ enum: LEAD_OPTION_KINDS })
  @IsIn(LEAD_OPTION_KINDS)
  kind: LeadOptionKind;

  /** OPT-3: at most 60 characters. */
  @ApiProperty({ example: 'Quan tâm hưu trí', maxLength: 60 })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  label: string;

  @ApiPropertyOptional({ description: 'Chỉ với Nhu cầu: tính là cơ hội' })
  @IsOptional()
  @IsBoolean()
  isOpportunity?: boolean;

  @ApiPropertyOptional({ description: 'Chỉ với Nhu cầu: khóa sau khi chọn' })
  @IsOptional()
  @IsBoolean()
  isFinal?: boolean;
}

/** Open question D: a whole list at once, one label per entry (OPT-3: at most 60 characters each). */
export class BulkLeadOptionsDto {
  @ApiProperty({ enum: LEAD_OPTION_KINDS })
  @IsIn(LEAD_OPTION_KINDS)
  kind: LeadOptionKind;

  @ApiProperty({
    type: [String],
    maxItems: 200,
    example: ['Miền Bắc', 'Miền Trung', 'Miền Nam'],
  })
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value)
      ? value.map((item) => (typeof item === 'string' ? item.trim() : item))
      : value,
  )
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(60, { each: true })
  labels: string[];
}

export class UpdateLeadOptionDto {
  @ApiPropertyOptional({ maxLength: 60 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  label?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isOpportunity?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isFinal?: boolean;

  @ApiPropertyOptional({ description: 'Hiện trong ô chọn' })
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @ApiPropertyOptional({
    enum: OPTION_ICONS,
    nullable: true,
    description: 'Biểu tượng hiện cạnh tên; null để bỏ',
  })
  @IsOptional()
  @IsIn([...OPTION_ICONS, null])
  icon?: string | null;

  @ApiPropertyOptional({ minimum: 0, maximum: 10000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  sortOrder?: number;

  /** Decided 22/12/2026 (owner): care results only; null for no reminder. */
  @ApiPropertyOptional({
    minimum: 1,
    maximum: CARE_EVERY_MAX_DAYS,
    nullable: true,
    description:
      'Chỉ với Kết quả chăm sóc: ghi nhận chăm sóc tối thiểu mỗi bao nhiêu ngày; null để không nhắc',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(CARE_EVERY_MAX_DAYS)
  careEveryDays?: number | null;
}

export class LeadOptionDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ enum: LEAD_OPTION_KINDS })
  kind: LeadOptionKind;

  @ApiProperty({ example: 'LIFE' })
  code: string;

  @ApiProperty({ example: 'Quan tâm nhân thọ' })
  label: string;

  @ApiProperty()
  isOpportunity: boolean;

  @ApiProperty()
  isFinal: boolean;

  @ApiProperty()
  active: boolean;

  @ApiProperty()
  sortOrder: number;

  @ApiProperty()
  builtIn: boolean;

  @ApiProperty({ enum: OPTION_ICONS, nullable: true })
  icon: string | null;

  @ApiProperty({
    description:
      'Chỉ với Nguồn: nguồn mặc định của GA, không phải nguồn do file thêm',
  })
  isDefault: boolean;

  @ApiProperty({
    nullable: true,
    description: 'Chỉ với Nguồn: mã nguồn mà nguồn này đã được chuyển sang',
  })
  mergedInto: string | null;

  @ApiProperty({
    nullable: true,
    description:
      'Chỉ với Kết quả chăm sóc: ghi nhận chăm sóc tối thiểu mỗi bao nhiêu ngày (Đang chăm sóc: cả lead chưa có kết quả)',
  })
  careEveryDays: number | null;
}

export class MergeSourceDto {
  @ApiProperty({ description: 'Nguồn nhận các lead' })
  @IsUUID()
  targetId: string;
}

export class MergedSourceDto {
  @ApiProperty({ type: LeadOptionDto })
  option: LeadOptionDto;

  @ApiProperty({ description: 'Số lead đã chuyển nguồn' })
  leads: number;
}

export class SourceCountDto {
  @ApiProperty()
  code: string;

  @ApiProperty()
  leads: number;
}

export class SourceCountsDto {
  @ApiProperty({ type: [SourceCountDto] })
  items: SourceCountDto[];
}

export class LeadOptionsDto {
  @ApiProperty({ type: [LeadOptionDto] })
  items: LeadOptionDto[];
}

export const toLeadOptionDto = (option: LeadOption): LeadOptionDto => ({
  id: option.id,
  kind: option.kind,
  code: option.code,
  label: option.label,
  isOpportunity: option.isOpportunity,
  isFinal: option.isFinal,
  active: option.active,
  sortOrder: option.sortOrder,
  builtIn: option.builtIn,
  icon: option.icon ?? null,
  isDefault: option.isDefault,
  mergedInto: option.mergedInto ?? null,
  careEveryDays: option.careEveryDays ?? null,
});
