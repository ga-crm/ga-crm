import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDate,
  IsEmail,
  IsIn,
  IsUUID,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { IsBirthDate } from '../../../common/validators.js';
import {
  PRODUCT_KEY,
  PROVINCE_CODE,
  WARD_CODE,
} from '../shared/lead-input.constants.js';
import {
  LEAD_CARE_STATUSES,
  LEAD_INTERESTS,
  LEAD_STAGES,
  type LeadCareStatus,
  type LeadInterest,
  type LeadStage,
} from '../shared/lead.rules.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const isSet = (_: unknown, value: unknown) => value !== undefined;

/** LEAD-3. The phone is checked by the service, because an invalid one has its own error code. */
export class CreateLeadDto {
  @ApiProperty({ example: 'Nguyễn Văn A' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  fullName: string;

  @ApiProperty({ example: '0912345678' })
  @IsString()
  @MaxLength(30)
  phone: string;

  @ApiProperty({ example: 'Facebook' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  source: string;

  /**
   * LEAD-3, changed 26/11/2026: may be left out and answered later; until then the lead counts as
   * not consenting (PDP-5).
   */
  @ApiPropertyOptional({
    description: 'Bỏ trống: chưa có đồng ý, cập nhật sau',
  })
  @IsOptional()
  @IsBoolean()
  consent?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  province?: string;

  /** Decided 26/11/2026: a province after 1/7/2025, by its code. */
  @ApiPropertyOptional({ example: '01' })
  @IsOptional()
  @Matches(PROVINCE_CODE)
  provinceCode?: string;

  /** A commune, ward or special zone of that province. */
  @ApiPropertyOptional({ example: '00004' })
  @IsOptional()
  @Matches(WARD_CODE)
  wardCode?: string;

  @ApiPropertyOptional({ example: '12 Lê Lợi' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  addressLine?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(50)
  gender?: string;

  @ApiPropertyOptional({ example: '1990-01-15' })
  @IsOptional()
  @IsBirthDate()
  dob?: string;

  @ApiPropertyOptional({ description: 'Chỉ người quản lý lead' })
  @IsOptional()
  @IsUUID()
  campaignId?: string;

  @ApiPropertyOptional({ description: 'Trở thành ghi chú đầu tiên' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(4000)
  note?: string;

  @ApiPropertyOptional({ description: 'Chỉ người quản lý lead' })
  @IsOptional()
  @Matches(/^\d{1,20}$/)
  assignedAgentCode?: string;

  /** TENANT-5: a shown product of the catalogue. */
  @ApiPropertyOptional({ example: 'P001', description: 'Sản phẩm quan tâm' })
  @IsOptional()
  @Matches(PRODUCT_KEY)
  productCode?: string;
}

export class UpdateLeadDto {
  /** TENANT-5: null clears it. */
  @ApiPropertyOptional({ nullable: true, description: 'Sản phẩm quan tâm' })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @Matches(PRODUCT_KEY)
  productCode?: string | null;

  @ApiPropertyOptional()
  @ValidateIf(isSet)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  fullName?: string;

  @ApiPropertyOptional()
  @ValidateIf(isSet)
  @IsString()
  @MaxLength(30)
  phone?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsBirthDate()
  dob?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  province?: string | null;

  /** Decided 26/11/2026; null clears it, and the commune with it. */
  @ApiPropertyOptional({ example: '01', nullable: true })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @Matches(PROVINCE_CODE)
  provinceCode?: string | null;

  @ApiPropertyOptional({ example: '00004', nullable: true })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @Matches(WARD_CODE)
  wardCode?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  addressLine?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(trim)
  @IsEmail()
  @MaxLength(254)
  email?: string | null;

  @ApiPropertyOptional()
  @ValidateIf(isSet)
  @IsBoolean()
  consent?: boolean;

  /** LEAD-15: a shown value of the GA's catalogue, or the value the lead already has. */
  @ApiPropertyOptional({
    example: 'LIFE',
    description: `Mã trong Danh mục lead. Mã hệ thống: ${LEAD_INTERESTS.join(', ')}`,
  })
  @ValidateIf(isSet)
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  interest?: LeadInterest;

  @ApiPropertyOptional({
    example: 'CARING',
    description: `Mã trong Danh mục lead. Mã hệ thống: ${LEAD_CARE_STATUSES.join(', ')}`,
  })
  @ValidateIf(isSet)
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  careStatus?: LeadCareStatus;

  /** Decided 03/12/2026: "NGUỒN SĐT" of the GA's lead file is edited on the lead too; null clears it. */
  @ApiPropertyOptional({ nullable: true, example: 'Xin số' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  phoneSource?: string | null;

  /** Decided 03/12/2026: "TIẾN ĐỘ TƯ VẤN TVV" of the GA's lead file; null clears it. */
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(4000)
  progressNote?: string | null;

  /** Decided 17/12/2026 (owner): the customer's description on the lead page; null clears it. */
  @ApiPropertyOptional({ nullable: true, maxLength: 2000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  nextActionAt?: Date | null;

  @ApiPropertyOptional({ description: 'Chữ và số, 4-20 ký tự' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(50)
  applicationNo?: string | null;

  @ApiPropertyOptional({ description: 'Đúng 9 chữ số' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(50)
  policyNo?: string | null;

  @ApiPropertyOptional({ enum: LEAD_STAGES, description: 'LEAD-19' })
  @ValidateIf(isSet)
  @IsIn(LEAD_STAGES)
  stage?: LeadStage;

  @ApiPropertyOptional({ description: 'Chỉ người quản lý lead' })
  @ValidateIf(isSet)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  source?: string;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Chỉ người quản lý lead',
  })
  @IsOptional()
  @IsUUID()
  campaignId?: string | null;

  /** LEAD-19: an optional note on a manual stage move, kept in the lead's history. */
  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  stageNote?: string;
}
