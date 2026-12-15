import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsOptional,
  Matches,
} from 'class-validator';
import { ReportRangeDto } from '../shared/report.dto.js';

/** R2 columns a list can be opened for (decided 26/11/2026). */
export const ACTIVITY_COLUMNS = [
  'CALL',
  'ZALO',
  'MEETING',
  'SEMINAR',
  'PROPOSAL',
  'SOCIAL_POST',
  'CHECKIN',
  'COACHING',
  'OTHER',
  /** Decided 15/12/2026: comments on leads and clients, apart from the total */
  'COMMENT',
  /** Decided 16/12/2026: the agents' own notes ("Tiến độ tư vấn"), apart from the total */
  'NOTE',
] as const;
export const ACTIVITY_SOURCES = ['CRM', 'SUCCESS'] as const;

/**
 * Decided 26/11/2026: the activities behind one number of R2, so a manager can check it: for some
 * agents (one row, or a team's), one type or source, over the period.
 */
export class ActivityDetailsQueryDto extends ReportRangeDto {
  @ApiProperty({
    type: String,
    example: '00100004,00100005',
    description: 'Mã đại lý, cách nhau bằng dấu phẩy (tối đa 300)',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.split(',').filter(Boolean) : value,
  )
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(300)
  @Matches(/^\d{1,20}$/, { each: true })
  agents: string[];

  @ApiPropertyOptional({ enum: ACTIVITY_COLUMNS })
  @IsOptional()
  @IsIn(ACTIVITY_COLUMNS)
  type?: (typeof ACTIVITY_COLUMNS)[number];

  @ApiPropertyOptional({ enum: ACTIVITY_SOURCES })
  @IsOptional()
  @IsIn(ACTIVITY_SOURCES)
  source?: (typeof ACTIVITY_SOURCES)[number];
}
