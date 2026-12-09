import { Controller, Delete, Get, Param } from '@nestjs/common';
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
import { AgentRemovalService } from './agent-removal.service.js';

/** Decided 09/12/2026 (owner): removing an agent, whose customers go to the GA director. */
@ApiTags('Agents')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden' })
@Controller('agents')
export class AgentRemovalController {
  constructor(private readonly removal: AgentRemovalService) {}

  @Get(':code/removal')
  @RequirePermissions(Permission.AgentsEditTree)
  @ApiOperation({
    summary: 'Xem trước khi xóa đại lý',
    description:
      'Quyền: `agents.edit_tree`. Trả về Giám đốc GA nhận khách, quản lý nhận cấp dưới, số cấp dưới trực tiếp và số lead, khách hàng, hợp đồng, việc, yêu cầu, tài khoản sẽ chuyển. Lỗi: `agent_is_director`, `director_not_on_tree`, `cannot_remove_self`.',
  })
  preview(@CurrentActor() actor: Actor, @Param('code') code: string) {
    return this.removal.preview(actor, code);
  }

  @Delete(':code')
  @RequirePermissions(Permission.AgentsEditTree)
  @ApiOperation({
    summary: 'Xóa đại lý khỏi cây',
    description:
      'Quyền: `agents.edit_tree`. Lead, khách hàng, hợp đồng và việc đang mở chuyển cho Giám đốc GA; cấp dưới chuyển lên quản lý của người bị xóa; tài khoản bị khóa; yêu cầu phân công đang chờ cho người này bị hủy. Hồ sơ đại lý được giữ (ẩn khỏi cây) để lịch sử và báo cáo cũ còn tên. Ghi kiểm toán DELETE. Lỗi: `agent_is_director`, `director_not_on_tree`, `cannot_remove_self`.',
  })
  remove(@CurrentActor() actor: Actor, @Param('code') code: string) {
    return this.removal.remove(actor, code);
  }
}
