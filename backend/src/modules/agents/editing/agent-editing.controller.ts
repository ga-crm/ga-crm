import { Body, Controller, Param, Patch, Post } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentActor,
  RequirePermissions,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import { Permission } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import {
  CreateAgentDto,
  SetManagerDto,
  UpdateAgentDto,
} from './agent-editing.dto.js';
import { AgentEditingService } from './agent-editing.service.js';

/** Section 17.6: adding an agent by hand, changing one, moving one (AGT-5). */
@ApiTags('Agents')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden' })
@Controller('agents')
export class AgentEditingController {
  constructor(private readonly agents: AgentEditingService) {}

  @Post()
  @RequirePermissions(Permission.AgentsEditTree)
  @ApiOperation({
    summary: 'Thêm đại lý (nhập tay)',
    description:
      'Quyền: `agents.edit_tree`. Lỗi: `agent_exists`, `manager_not_found`.',
  })
  create(@CurrentActor() actor: Actor, @Body() dto: CreateAgentDto) {
    return this.agents.create(actor, dto);
  }

  @Patch(':code')
  @RequirePermissions(Permission.AgentsEditTree)
  @ApiOperation({
    summary: 'Sửa thông tin đại lý',
    description: 'Quyền: `agents.edit_tree`.',
  })
  update(
    @CurrentActor() actor: Actor,
    @Param('code') code: string,
    @Body() dto: UpdateAgentDto,
  ) {
    return this.agents.update(actor, code, dto);
  }

  @Patch(':code/manager')
  @RequirePermissions(Permission.AgentsEditTree)
  @ApiOperation({
    summary: 'Đổi quản lý (AGT-5)',
    description:
      'Quyền: `agents.edit_tree`. Lỗi: `manager_not_found`, `manager_cycle`.',
  })
  setManager(
    @CurrentActor() actor: Actor,
    @Param('code') code: string,
    @Body() dto: SetManagerDto,
  ) {
    return this.agents.setManager(actor, code, dto.managerCode ?? null);
  }
}
