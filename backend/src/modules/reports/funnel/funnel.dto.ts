import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { ReportRangeDto } from '../shared/report.dto.js';
import { FUNNEL_GROUPS, type FunnelGroup } from './funnel.constants.js';

export class FunnelQueryDto extends ReportRangeDto {
  @ApiPropertyOptional({ enum: FUNNEL_GROUPS, default: 'source' })
  @IsOptional()
  @IsIn(FUNNEL_GROUPS)
  groupBy?: FunnelGroup;
}
