import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { ReportRangeDto } from '../shared/report.dto.js';

/** The reports on screen so far (slices 6a and 6b). */
export const REPORTS = [
  'conversion',
  'activities',
  'handovers',
  'funnel',
  'pipeline',
  'care',
] as const;

/** RPT-6 */
export class ExportReportDto extends ReportRangeDto {
  @ApiProperty({ enum: REPORTS })
  @IsIn(REPORTS)
  report: (typeof REPORTS)[number];
}
