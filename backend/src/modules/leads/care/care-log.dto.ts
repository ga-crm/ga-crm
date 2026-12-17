import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDate,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { IsCalendarDate } from '../../../common/validators.js';
import {
  CARE_KINDS,
  CARE_RESULTS,
  NEXT_CONTACT_CHOICES,
} from './care-log.rules.js';
import type { CareKind, CareResult, NextContact } from './care-log.rules.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Decided 17/12/2026 (owner): one care entry from the "Ghi nhận chăm sóc" dialog. */
export class AddCareDto {
  @ApiProperty({ enum: CARE_KINDS, description: 'Bạn vừa làm gì' })
  @IsIn(CARE_KINDS)
  kind: CareKind;

  @ApiProperty({ enum: CARE_RESULTS, description: 'Kết quả' })
  @IsIn(CARE_RESULTS)
  result: CareResult;

  @ApiPropertyOptional({
    enum: NEXT_CONTACT_CHOICES,
    description: 'Bao giờ liên hệ lại; bỏ trống khi khách từ chối hoặc lead đã kết thúc',
  })
  @IsOptional()
  @IsIn(NEXT_CONTACT_CHOICES)
  next?: NextContact;

  @ApiPropertyOptional({
    description: 'Ngày liên hệ lại người dùng sửa (YYYY-MM-DD), thay cho ngày của lựa chọn',
  })
  @IsOptional()
  @IsCalendarDate()
  nextOn?: string;

  @ApiPropertyOptional({ description: 'Giờ hẹn (HH:mm), mặc định 08:00' })
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  nextTime?: string;

  @ApiPropertyOptional({ maxLength: 4000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(4000)
  note?: string;

  @ApiPropertyOptional({ type: String, format: 'date-time', description: 'Lúc làm, tối đa 7 ngày trước' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  occurredAt?: Date;

  @ApiPropertyOptional({ type: [String], description: 'Ảnh đã tải lên, tối đa 5' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsUUID('all', { each: true })
  imageIds?: string[];
}
