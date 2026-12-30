import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsUUID,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { IsBirthDate } from '../../../common/validators.js';
import {
  PRODUCT_KEY,
  PROVINCE_CODE,
  WARD_CODE,
} from '../shared/lead-input.constants.js';
import { LEAD_INTERESTS, type LeadInterest } from '../shared/lead.rules.js';
import { trim } from './lead.dto.js';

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

  /** Decided 30/12/2026 (owner): the customer described while adding the lead, as on its page. */
  @ApiPropertyOptional({ maxLength: 2000, description: 'Mô tả khách hàng; ảnh thêm sau khi có lead (`addImageIds`)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ description: 'Chỉ người quản lý lead' })
  @IsOptional()
  @Matches(/^\d{1,20}$/)
  assignedAgentCode?: string;

  /** TENANT-5: a shown product of the catalogue. */
  @ApiPropertyOptional({ example: 'P001', description: 'Sản phẩm quan tâm' })
  @IsOptional()
  @Matches(PRODUCT_KEY)
  productCode?: string;

  /** Decided 20/12/2026 (owner): the interest found while adding the lead (OPT-8). */
  @ApiPropertyOptional({
    example: 'LIFE',
    description: `Mã trong Danh mục lead. Mã hệ thống: ${LEAD_INTERESTS.join(', ')}`,
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  interest?: LeadInterest;
}
