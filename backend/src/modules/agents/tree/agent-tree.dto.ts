import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PageQueryDto } from '../../../common/pagination.js';
import {
  AGENT_RANKS,
  AGENT_STATUSES,
  type AgentRank,
  type AgentStatus,
} from '../shared/agent.constants.js';

export class ListAgentsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ description: 'Tìm theo họ tên hoặc mã đại lý' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: AGENT_RANKS })
  @IsOptional()
  @IsIn(AGENT_RANKS)
  rank?: AgentRank;

  @ApiPropertyOptional({ enum: AGENT_STATUSES })
  @IsOptional()
  @IsIn(AGENT_STATUSES)
  status?: AgentStatus;
}
