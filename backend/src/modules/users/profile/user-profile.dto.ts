import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { TENANT_ROLES } from '../../../common/rbac.js';
import type { Role } from '../../../common/rbac.js';
import { UserDto } from '../directory/user-directory.dto.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const normalizeEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class UpdateUserDto {
  /** USER-6: normalised like an invite; must be unused across the system (USER-2). */
  @ApiPropertyOptional({ example: 'fc.moi@gacrm.local' })
  @IsOptional()
  @Transform(normalizeEmail)
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ example: 'Trần Thị B' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({ enum: TENANT_ROLES, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsIn(TENANT_ROLES, { each: true })
  roles?: Role[];

  @ApiPropertyOptional({ type: String, nullable: true, example: '00123456' })
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @Matches(/^\d{1,20}$/)
  agentCode?: string | null;

  /** Decided 26/11/2026: as on invite; ignored once the code is on the tree. */
  @ApiPropertyOptional({ type: String, nullable: true, example: '00100003' })
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @Matches(/^\d{1,20}$/)
  managerCode?: string | null;
}

/** Decided 13/12/2026 (owner): what is under an account's code and follows it to a new code. */
export class CodeChangeCountsDto {
  @ApiProperty()
  leads: number;

  @ApiProperty()
  clients: number;

  @ApiProperty()
  policies: number;

  @ApiProperty()
  tasks: number;

  @ApiProperty()
  requests: number;
}

export class UpdatedUserDto extends UserDto {
  /** Decided 26/11/2026: whether the account was added to the agent tree. */
  @ApiProperty()
  addedToTree: boolean;

  /** Decided 13/12/2026: what moved to the new code, when the code changed. */
  @ApiPropertyOptional({ type: CodeChangeCountsDto })
  moved?: CodeChangeCountsDto;
}

export class CodeChangeImpactDto {
  @ApiProperty({ type: String, nullable: true })
  agentCode: string | null;

  @ApiProperty({ type: CodeChangeCountsDto })
  counts: CodeChangeCountsDto;
}
