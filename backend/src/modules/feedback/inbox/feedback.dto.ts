import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { PageQueryDto } from '../../../common/pagination.js';
import { FEEDBACK_KINDS, FEEDBACK_RULES, type FeedbackKind, PAGE_PATTERN } from './feedback.rules.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** The fields of the multipart form that sends feedback, beside its `files`. */
export class SendFeedbackDto {
  @ApiProperty({ enum: FEEDBACK_KINDS })
  @IsIn(FEEDBACK_KINDS)
  kind!: FeedbackKind;

  @ApiProperty({ maxLength: FEEDBACK_RULES.bodyMax })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(FEEDBACK_RULES.bodyMax)
  body!: string;

  @ApiPropertyOptional({ maxLength: FEEDBACK_RULES.pageMax, description: 'Màn hình đang mở, ví dụ `/leads`' })
  @IsOptional()
  @IsString()
  @MaxLength(FEEDBACK_RULES.pageMax)
  @Matches(PAGE_PATTERN)
  page?: string;
}

export class ListFeedbackQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: FEEDBACK_KINDS })
  @IsOptional()
  @IsIn(FEEDBACK_KINDS)
  kind?: FeedbackKind;
}
