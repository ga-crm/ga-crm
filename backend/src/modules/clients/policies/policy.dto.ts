import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { IsBirthDate, IsCalendarDate } from '../../../common/validators.js';
import { GENDERS, PREMIUM_FREQUENCIES } from '../shared/client.constants.js';
import { PRODUCT_KEY, PRODUCT_ROLES } from '../../products/products.api.js';

const trimmed = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** PRD-1: one product for one insured person, in the order the GA asked for. */
export class ProductLineDto {
  @ApiPropertyOptional({
    example: 'Nguyễn Văn Con',
    description: 'Để trống = người được bảo hiểm chính',
  })
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @MaxLength(200)
  insuredName?: string;

  @ApiPropertyOptional({ example: '2015-04-02' })
  @IsOptional()
  @IsBirthDate()
  insuredDob?: string;

  @ApiPropertyOptional({ enum: GENDERS })
  @IsOptional()
  @IsIn(GENDERS)
  insuredGender?: string;

  /**
   * PRD-2 as decided on 25/11/2026: a product of the shared catalogue (TENANT-5), by its code. A
   * line already on the policy may keep a code the catalogue no longer shows.
   */
  @ApiProperty({ example: 'P001' })
  @Matches(PRODUCT_KEY)
  productCode: string;

  @ApiPropertyOptional({ example: 500000000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  sumAssuredVnd?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 120 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(120)
  termYears?: number;

  @ApiPropertyOptional({ example: 'Đang hiệu lực' })
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @MaxLength(100)
  status?: string;

  @ApiPropertyOptional({ example: 10000000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  annualPremiumVnd?: number;

  @ApiPropertyOptional({
    enum: PRODUCT_ROLES,
    description: 'Mặc định theo danh mục (PRG-7)',
  })
  @IsOptional()
  @IsIn(PRODUCT_ROLES)
  productRole?: string;

  @ApiPropertyOptional({ example: '2024-06-01' })
  @IsOptional()
  @IsCalendarDate()
  startDate?: string;
}

/** POL-2. Used to add a policy, and (without policyNo and agentCode) to change one. */
/**
 * POL-2, as decided on 25/11/2026: every field but the number may come later (or from Success),
 * so a person can be put on a policy from its number alone.
 */
export class PolicyFieldsDto {
  @ApiPropertyOptional({ example: 'Đang hiệu lực' })
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  status?: string;

  @ApiPropertyOptional({ example: '2024-06-01' })
  @IsOptional()
  @IsCalendarDate()
  effectiveDate?: string;

  @ApiPropertyOptional({ example: '2044-06-01' })
  @IsOptional()
  @IsCalendarDate()
  maturityDate?: string;

  @ApiPropertyOptional({ enum: PREMIUM_FREQUENCIES })
  @IsOptional()
  @IsIn(PREMIUM_FREQUENCIES)
  premiumFrequency?: string;

  @ApiPropertyOptional({ example: 12000000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  basePremiumVnd?: number;

  @ApiPropertyOptional({ example: '2027-06-01' })
  @IsOptional()
  @IsCalendarDate()
  premiumDueDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  plannedPremiumVnd?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  unpaidPremiumVnd?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  aplDebtVnd?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  hasBeneficiary?: boolean;

  /** Personal data: stored, never returned with the policy (decided 25/11/2026). */
  @ApiPropertyOptional({ example: '12 Lê Lợi, Quận 1, TP.HCM' })
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  contactAddress?: string;

  /** Used only when no main product line carries a sum assured. */
  @ApiPropertyOptional({ example: 1586000000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  sumAssuredVnd?: number;

  @ApiPropertyOptional({ example: '2027-08-01' })
  @IsOptional()
  @IsCalendarDate()
  graceEndDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  advancePremiumVnd?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  totalPaidPremiumVnd?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  basicPremiumVnd?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  topUpPremiumVnd?: number;

  /** POL-2: blank = the client is also the main insured. */
  @ApiPropertyOptional({ example: 'Nguyễn Văn Con' })
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @MaxLength(200)
  insuredName?: string;

  @ApiPropertyOptional({ type: [ProductLineDto], maxItems: 20 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => ProductLineDto)
  products?: ProductLineDto[];
}

export class CreatePolicyDto extends PolicyFieldsDto {
  /** POL-2: exactly 9 digits, unused in the GA. */
  @ApiProperty({ example: '000000123' })
  @IsString()
  policyNo: string;

  /** POL-2: blank = the person entering it, or the client's agent. */
  @ApiPropertyOptional({ example: '00100004' })
  @IsOptional()
  @Matches(/^\d{1,20}$/)
  agentCode?: string;
}
