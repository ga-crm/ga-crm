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
} from 'class-validator';
import { Role, TENANT_ROLES } from '../../../common/rbac.js';
import { UserDto } from '../directory/user-directory.dto.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const normalizeEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class InviteUserDto {
  @ApiProperty({ example: 'fc.moi@gacrm.local' })
  @Transform(normalizeEmail)
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'Trần Thị B' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  /** ROLE-3: PLATFORM_ADMIN is not assignable here. */
  @ApiProperty({ enum: TENANT_ROLES, isArray: true, example: [Role.FC] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsIn(TENANT_ROLES, { each: true })
  roles: Role[];

  @ApiPropertyOptional({
    example: '00123456',
    description:
      'Bắt buộc với FC, UM, BM, GAD. Chỉ gồm chữ số, giữ nguyên số 0 ở đầu.',
  })
  @IsOptional()
  @Matches(/^\d{1,20}$/)
  agentCode?: string;

  /** Decided 26/11/2026: the direct manager when the agent code is not on the tree yet. */
  @ApiPropertyOptional({
    example: '00100003',
    description:
      'Mã đại lý của quản lý trực tiếp. Chỉ dùng khi mã đại lý chưa có trong cây: tài khoản được thêm vào cây dưới người này.',
  })
  @IsOptional()
  @Matches(/^\d{1,20}$/)
  managerCode?: string;
}

export class InvitedUserDto {
  @ApiProperty({ type: UserDto })
  user: UserDto;

  @ApiProperty({ example: 'http://localhost:5173/invite/abc' })
  inviteUrl: string;

  /** Decided 26/11/2026: whether the account was added to the agent tree. */
  @ApiProperty()
  addedToTree: boolean;
}

export class InviteUrlDto {
  @ApiProperty({ example: 'http://localhost:5173/invite/abc' })
  inviteUrl: string;
}
