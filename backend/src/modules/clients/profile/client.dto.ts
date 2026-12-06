import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsISO8601,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { IsBirthDate } from '../../../common/validators.js';
import { PolicyFieldsDto } from '../policies/policy.dto.js';
import {
  CLIENT_TIERS,
  GENDERS,
  MARITAL_STATUSES,
  POLICY_ROLES,
} from '../shared/client.constants.js';
import type { PolicyRole } from '../shared/client.constants.js';

const trimmed = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
/** Present and not null: null clears the field on PATCH (MAN-6). */
const given = (_: unknown, value: unknown) =>
  value !== undefined && value !== null;

/** MAN-2 and MAN-6: the client fields a person may enter. */
export class ClientFieldsDto {
  @ApiPropertyOptional({ example: 'Nguyễn Văn Khách' })
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name?: string;

  /**
   * MAN-2 + MAN-8 (decided 07/12/2026): "Mã Khách Hàng" of the client file, typed by hand so the
   * next Success file updates this client. Exactly 10 digits, kept as text; required on create and
   * never removed on edit; checked by the service so the error names the field.
   */
  @ApiPropertyOptional({ example: '0012345678', nullable: true })
  @ValidateIf(given)
  @Transform(trimmed)
  @IsString()
  successCode?: string | null;

  /** CUS-3: kept by the GA. */
  @ApiPropertyOptional({ example: '0912345678', nullable: true })
  @ValidateIf(given)
  @IsString()
  @MaxLength(30)
  phone?: string | null;

  @ApiPropertyOptional({ enum: CLIENT_TIERS, nullable: true })
  @ValidateIf(given)
  @IsIn(CLIENT_TIERS)
  tier?: string | null;

  @ApiPropertyOptional({ example: '1985-05-12', nullable: true })
  @ValidateIf(given)
  @IsBirthDate()
  dob?: string | null;

  /** MAN-2: blank is worked out from the birth date. */

  @ApiPropertyOptional({ enum: GENDERS, nullable: true })
  @ValidateIf(given)
  @IsIn(GENDERS)
  gender?: string | null;

  @ApiPropertyOptional({ enum: MARITAL_STATUSES, nullable: true })
  @ValidateIf(given)
  @IsIn(MARITAL_STATUSES)
  maritalStatus?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @ValidateIf(given)
  @IsInt()
  @Min(0)
  loyaltyPoints?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @ValidateIf(given)
  @IsBoolean()
  ekycRegistered?: boolean | null;

  @ApiPropertyOptional({ nullable: true })
  @ValidateIf(given)
  @IsISO8601({ strict: true })
  ekycRegisteredAt?: string | null;

  /** Decided 07/12/2026: "Sử dụng D-Connect" of the client file, entered by hand too. */
  @ApiPropertyOptional({ nullable: true })
  @ValidateIf(given)
  @IsBoolean()
  usesDconnect?: boolean | null;

  /** Decided 03/12/2026: contact data, seen only by whoever looks after the client (PDP-3). */
  @ApiPropertyOptional({ example: 'khach@example.com', nullable: true })
  @ValidateIf(given)
  @IsEmail()
  @MaxLength(254)
  email?: string | null;

  @ApiPropertyOptional({ example: '02438000000', nullable: true })
  @ValidateIf(given)
  @IsString()
  @MaxLength(30)
  homePhone?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @ValidateIf(given)
  @IsString()
  @MaxLength(500)
  address?: string | null;

  /** "thông tin chăm sóc"; never sent to the assistant. */
  @ApiPropertyOptional({ nullable: true })
  @ValidateIf(given)
  @IsString()
  @MaxLength(4000)
  careInfo?: string | null;

  /** Decided 07/12/2026: "Tỉnh/ Thành Phố" of the client file, as written. */
  @ApiPropertyOptional({ example: 'Hà Nội', nullable: true })
  @ValidateIf(given)
  @Transform(trimmed)
  @IsString()
  @MaxLength(100)
  province?: string | null;

  /** PDP-1: whether the ID card was updated; the number is never stored. */
  @ApiPropertyOptional({ nullable: true })
  @ValidateIf(given)
  @IsBoolean()
  idUpdated?: boolean | null;
}

/**
 * Decided 07/12/2026 (owner): the policy columns of the client file, entered with the client. A new
 * number starts a policy with them; a stored policy only takes those it lacks.
 */
export class ClientPolicyDetailsDto extends PickType(PolicyFieldsDto, [
  'insuredName',
  'status',
  'effectiveDate',
  'maturityDate',
  'premiumFrequency',
  'plannedPremiumVnd',
  'basePremiumVnd',
  'unpaidPremiumVnd',
  'aplDebtVnd',
  'hasBeneficiary',
] as const) {}

/**
 * MAN-1 to MAN-3, as decided on 25/11/2026: a client is added on a policy, by its number and the
 * role they hold. A number not in the GA yet starts a policy with only that number.
 */
export class CreateClientDto extends ClientFieldsDto {
  /** POL-2: exactly 9 digits; checked by the service so the error names the field. */
  @ApiProperty({ example: '000000123', description: 'Mã hợp đồng (số HĐBH)' })
  @IsString()
  policyNo: string;

  @ApiProperty({
    enum: POLICY_ROLES,
    description: 'PO bên mua BH, LI người được BH, BEN người thụ hưởng',
  })
  @IsIn(POLICY_ROLES)
  role: PolicyRole;

  @ApiProperty({ example: 'Nguyễn Văn Khách' })
  @Transform(trimmed)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  declare name: string;

  /** Decided 07/12/2026: required for the policy holder (role PO) added by hand (MAN-2). */
  @ApiPropertyOptional({
    example: '0012345678',
    description:
      'Mã khách hàng (Success), 10 chữ số; bắt buộc khi vai trò là PO',
  })
  declare successCode?: string;

  @ApiPropertyOptional({ type: ClientPolicyDetailsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ClientPolicyDetailsDto)
  policy?: ClientPolicyDetailsDto;

  /** MAN-3 */
  @ApiPropertyOptional({ example: '00100004' })
  @IsOptional()
  @Matches(/^\d{1,20}$/)
  agentCode?: string;
}
