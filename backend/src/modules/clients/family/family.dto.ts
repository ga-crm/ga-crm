import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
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
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { GENDERS } from '../shared/client.constants.js';
import { RELATIONS } from './family.rules.js';
import type { Relation } from './family.rules.js';

const trimmed = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
/** Present and not null: null clears the field on PATCH (MAN-6). */
const given = (_: unknown, value: unknown) =>
  value !== undefined && value !== null;

/** FAM-2 to FAM-4: a relation to a client, or a relative who is not a client yet. */
export class FamilyInputDto {
  @ApiProperty({ enum: RELATIONS })
  @IsIn(RELATIONS)
  relation: Relation;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @MaxLength(1000)
  note?: string;

  /** FAM-3: a client in scope, or someone on one of this client's policies. */
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  relatedClientId?: string;

  /** FAM-4: a relative who is not a client. */
  @ApiPropertyOptional({ example: 'Nguyễn Bé An' })
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  fullName?: string;

  @ApiPropertyOptional({ enum: GENDERS })
  @IsOptional()
  @IsIn(GENDERS)
  gender?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 31 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  birthDay?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 12 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  birthMonth?: number;

  @ApiPropertyOptional({ minimum: 1900, maximum: 2100 })
  @IsOptional()
  @IsInt()
  @Min(1900)
  @Max(2100)
  birthYear?: number;
}

/** FAM-2 + FAM-4: what may change on a relation; null clears an optional field. */
export class FamilyUpdateDto {
  @ApiPropertyOptional({ enum: RELATIONS })
  @IsOptional()
  @IsIn(RELATIONS)
  relation?: Relation;

  @ApiPropertyOptional({ nullable: true })
  @ValidateIf(given)
  @Transform(trimmed)
  @IsString()
  @MaxLength(1000)
  note?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  fullName?: string;

  @ApiPropertyOptional({ enum: GENDERS, nullable: true })
  @ValidateIf(given)
  @IsIn(GENDERS)
  gender?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @ValidateIf(given)
  @IsInt()
  @Min(1)
  @Max(31)
  birthDay?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @ValidateIf(given)
  @IsInt()
  @Min(1)
  @Max(12)
  birthMonth?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @ValidateIf(given)
  @IsInt()
  @Min(1900)
  @Max(2100)
  birthYear?: number | null;
}

/** FAM-6: the lead made for a relative; the name comes from the family record. */
export class FamilyNewLeadDto {
  @ApiProperty({ example: '0912345678' })
  @IsString()
  @MaxLength(30)
  phone: string;

  /** LEAD-3, changed 26/11/2026: may be answered later. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  consent?: boolean;
}

/** FAM-6: link a lead the person sees, or create one for the relative. */
export class FamilyLeadDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  leadId?: string;

  @ApiPropertyOptional({ type: () => FamilyNewLeadDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => FamilyNewLeadDto)
  create?: FamilyNewLeadDto;
}
