import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import {
  Permission,
  Role,
  UI_SIDEBARS,
  UI_THEMES,
} from '../../../common/rbac.js';
import type { Reach, UiSidebar, UiTheme } from '../../../common/rbac.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class AppearanceDto {
  @ApiProperty({ enum: UI_THEMES, example: 'dark' })
  @IsIn(UI_THEMES)
  theme: UiTheme;

  @ApiProperty({ example: '#0057d2', description: 'Màu nhấn dạng #rrggbb' })
  @Matches(/^#[0-9a-fA-F]{6}$/)
  accent: string;

  // Decided 16/12/2026 (owner): layout A or B of the sidebar; left out, it stays navy
  @ApiPropertyOptional({ enum: UI_SIDEBARS, example: 'light' })
  @IsOptional()
  @IsIn(UI_SIDEBARS)
  sidebar?: UiSidebar;
}

export class UpdateMeDto {
  @ApiPropertyOptional({ example: 'Nguyễn Văn A' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({ type: AppearanceDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => AppearanceDto)
  appearance?: AppearanceDto;
}

class MeUserDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  email: string;

  @ApiProperty()
  name: string;

  @ApiPropertyOptional()
  agentCode?: string;

  @ApiPropertyOptional({
    nullable: true,
    description:
      'Lúc đổi ảnh đại diện; null khi chưa có. Ảnh ở `/users/{id}/avatar?v=<giá trị này>`.',
  })
  avatarAt?: string | null;
}

class MeTenantDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ example: 'GA-HN' })
  gaCode: string;

  @ApiProperty()
  name: string;
}

/** Section 17.2: GET /me */
export class MeDto {
  @ApiProperty({ type: MeUserDto })
  user: MeUserDto;

  @ApiProperty({ type: MeTenantDto, nullable: true })
  tenant: MeTenantDto | null;

  @ApiProperty({ enum: Role, enumName: 'Role', isArray: true })
  roles: Role[];

  @ApiProperty({ enum: Permission, enumName: 'Permission', isArray: true })
  permissions: Permission[];

  @ApiProperty({ enum: ['TENANT', 'DOWNLINE', 'OWN', 'NONE'] })
  reach: Reach;

  @ApiProperty({ type: AppearanceDto })
  appearance: AppearanceDto;

  @ApiProperty({ type: Object })
  settings: Record<string, unknown>;

  @ApiProperty({
    type: Object,
    description: 'USER-16: `{enabled, required, setupRequired}`',
  })
  mfa: { enabled: boolean; required: boolean; setupRequired: boolean };
}
