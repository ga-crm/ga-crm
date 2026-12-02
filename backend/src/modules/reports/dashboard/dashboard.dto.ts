import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsOptional } from 'class-validator';

/** Home dashboard: how many days the trend and source charts cover. */
export const DASHBOARD_DAYS = [7, 30, 90] as const;

export class DashboardQueryDto {
  @ApiPropertyOptional({ enum: DASHBOARD_DAYS, default: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsIn(DASHBOARD_DAYS)
  days?: (typeof DASHBOARD_DAYS)[number];
}
