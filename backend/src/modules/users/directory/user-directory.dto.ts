import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PageQueryDto } from '../../../common/pagination.js';
import { Role } from '../../../common/rbac.js';
import { UserStatus } from '../shared/user.entities.js';

export class ListUsersQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ description: 'Tìm theo họ tên, email hoặc mã đại lý' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: Role, enumName: 'Role' })
  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  @ApiPropertyOptional({
    enum: UserStatus,
    enumName: 'UserStatus',
    description: 'Mặc định không gồm người dùng đã lưu trữ (USER-7)',
  })
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;

  @ApiPropertyOptional({
    enum: ['asc', 'desc'],
    description:
      'Thứ tự theo lần đăng nhập gần nhất; mặc định là người mới tạo trước',
  })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  order?: 'asc' | 'desc';
}

export class UserDto {
  /** USER-7: null means this agent code is not on the tree yet. */
  @ApiPropertyOptional({ nullable: true, type: String })
  agentName?: string | null;

  @ApiProperty({ example: '665f1c2e8a1b2c3d4e5f6a7b' })
  id: string;

  @ApiProperty({ example: 'fc1@ga1.gacrm.local' })
  email: string;

  @ApiProperty({ example: 'Trần Thị B' })
  name: string;

  @ApiProperty({ enum: Role, enumName: 'Role', isArray: true })
  roles: Role[];

  @ApiPropertyOptional({ example: '00123456' })
  agentCode?: string;

  @ApiProperty({ enum: UserStatus, enumName: 'UserStatus' })
  status: UserStatus;

  @ApiPropertyOptional()
  lastLoginAt?: Date;

  @ApiPropertyOptional({
    description: 'USER-9: khi nào người dùng được lưu trữ',
  })
  archivedAt?: Date;

  @ApiPropertyOptional()
  archiveReason?: string;

  @ApiProperty({ description: 'USER-16: đã bật xác thực hai lớp' })
  mfaEnabled: boolean;

  @ApiProperty()
  createdAt: Date;
}

export class UsersPageDto {
  @ApiProperty({ type: [UserDto] })
  items: UserDto[];

  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 25 })
  pageSize: number;

  @ApiProperty({ example: 1 })
  total: number;
}
