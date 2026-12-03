import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentActor,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import type { Actor } from '../../../common/rbac.js';
import { ListAgentsQueryDto } from './agent-tree.dto.js';
import { AgentTreeService } from './agent-tree.service.js';

/** Section 17.6: the directory, the tree and one agent. Reads are limited to the actor's branch by the service (AGT-6). */
@ApiTags('Agents')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden' })
@Controller('agents')
export class AgentsController {
  constructor(private readonly agents: AgentTreeService) {}

  @Get()
  @ApiOperation({
    summary: 'Danh bạ đại lý',
    description: '`agents.view_all` xem toàn GA; người khác xem tuyến dưới.',
  })
  list(@CurrentActor() actor: Actor, @Query() query: ListAgentsQueryDto) {
    return this.agents.list(actor, query);
  }

  @Get('tree')
  @ApiOperation({ summary: 'Toàn bộ cây đại lý trong phạm vi được xem' })
  tree(@CurrentActor() actor: Actor) {
    return this.agents.tree(actor);
  }

  @Get(':code')
  @ApiOperation({
    summary: 'Chi tiết đại lý',
    description: 'Ngày sinh và điện thoại chỉ trả về cho Chủ GA và Admin.',
  })
  get(@CurrentActor() actor: Actor, @Param('code') code: string) {
    return this.agents.get(actor, code);
  }
}
