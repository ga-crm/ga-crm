import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsUUID,
  IsOptional,
} from 'class-validator';
import { PageQueryDto } from '../../../common/pagination.js';

const flag = ({ value }: { value: unknown }) =>
  value === true || value === 'true' || value === '1';

/** Section 17.12 GET /notifications */
export class ListNotificationsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ description: 'Chỉ thông báo chưa đọc' })
  @IsOptional()
  @Transform(flag)
  @IsBoolean()
  unreadOnly?: boolean;
}

/** Section 17.12 POST /notifications/read: `{ids}` or `{all: true}`. */
export class MarkReadDto {
  @ApiPropertyOptional({ type: [String], maxItems: 200 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsUUID(undefined, { each: true })
  ids?: string[];

  @ApiPropertyOptional({ description: 'Đánh dấu mọi thông báo là đã đọc' })
  @IsOptional()
  @IsBoolean()
  all?: boolean;
}
