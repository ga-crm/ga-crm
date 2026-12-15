import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional } from 'class-validator';
import { IsCalendarDate, IsOnOrAfter } from '../../../common/validators.js';

/**
 * RPT-4: Vietnam dates, both included; this month when absent. Decided 15/12/2026 (CLAUDE.md rule
 * 11): the end is not before the start. It may be later than today, as a period is a whole week,
 * month or quarter; `ReportAccess.period` also caps the length (MAX_DAYS).
 */
export class ReportRangeDto {
  @ApiPropertyOptional({ example: '2026-11-01' })
  @IsOptional()
  @IsCalendarDate()
  from?: string;

  @ApiPropertyOptional({ example: '2026-11-30' })
  @IsOptional()
  @IsCalendarDate()
  @IsOnOrAfter('from')
  to?: string;
}
