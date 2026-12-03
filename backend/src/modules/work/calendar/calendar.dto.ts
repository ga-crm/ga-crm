import { ApiProperty } from '@nestjs/swagger';
import { IsCalendarDate } from '../../../common/validators.js';

/** TASK-6 */
export class CalendarQueryDto {
  @ApiProperty({ example: '2026-11-01' })
  @IsCalendarDate()
  from: string;

  @ApiProperty({ example: '2026-11-30' })
  @IsCalendarDate()
  to: string;
}
