import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { GROUP_MAX } from '../shared/chat.rules.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class OpenDirectDto {
  @ApiProperty({ description: 'Người muốn nhắn (cùng GA, đang hoạt động)' })
  @IsUUID()
  userId: string;
}

export class CreateGroupDto {
  @ApiProperty({ maxLength: 100 })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  title: string;

  @ApiProperty({
    type: [String],
    description: 'Thành viên, chưa gồm người tạo',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(GROUP_MAX - 1)
  @IsUUID(undefined, { each: true })
  memberIds: string[];
}

export class RenameGroupDto {
  @ApiProperty({ maxLength: 100 })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  title: string;
}

export class ChatPrefsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  muted?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  pinned?: boolean;
}

export class PeopleQueryDto {
  @ApiPropertyOptional({ description: 'Tên hoặc email' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  q?: string;
}
