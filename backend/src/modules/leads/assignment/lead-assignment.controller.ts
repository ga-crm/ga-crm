import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentActor,
  RequireAnyPermission,
  RequirePermissions,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import { Permission } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import { AssigneesQueryDto, AssignLeadsDto } from './lead-assignment.dto.js';
import { DepartedLeadsService } from './departed-leads.service.js';
import { LeadAssignmentService } from './lead-assignment.service.js';

/** Section 17.7: assigning leads (LEAD-21) and the work of people who have left (question 12e). */
@ApiTags('Leads')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden' })
@Controller('leads')
export class LeadAssignmentController {
  constructor(
    private readonly assignment: LeadAssignmentService,
    private readonly departedLeads: DepartedLeadsService,
  ) {}

  @Get('uploader-handback')
  @RequirePermissions(Permission.LeadsManage)
  @ApiOperation({
    summary:
      'Lead chưa phân công sẽ trả về người đã nhập (quyết định 10/12/2026)',
    description:
      'Chỉ Giám đốc GA và Admin. Lead do tư vấn viên nhập từ file, chưa từng được phân công hay trả về kho, và người nhập còn hoạt động trên cây đại lý: số lead theo từng người.',
  })
  uploaderHandbackPreview(@CurrentActor() actor: Actor) {
    return this.assignment.uploaderHandbackPreview(actor);
  }

  @Post('uploader-handback')
  @RequirePermissions(Permission.LeadsManage)
  @ApiOperation({
    summary: 'Trả lead chưa phân công về người đã nhập (quyết định 10/12/2026)',
    description:
      'Chỉ Giám đốc GA và Admin. Phân công như LEAD-22 (lịch sử, việc liên hệ, thông báo, nhật ký từng lead).',
  })
  uploaderHandback(@CurrentActor() actor: Actor) {
    return this.assignment.uploaderHandback(actor);
  }

  @Get('departed')
  @RequirePermissions(Permission.LeadsManage)
  @ApiOperation({
    summary: 'Lead và khách còn đứng tên người đã nghỉ (câu 12e)',
    description:
      'Người có tài khoản đã khóa / lưu trữ (và không ai đang dùng mã đại lý đó) hoặc đại lý ngưng hoạt động: số lead đang mở, số khách sở hữu. Lọc danh sách lead bằng `assignee=DEPARTED` hoặc mã đại lý.',
  })
  departed(@CurrentActor() actor: Actor) {
    return this.departedLeads.departedWork(actor);
  }

  @Get('assignees')
  @RequireAnyPermission(Permission.LeadsManage, Permission.LeadsAssignLine)
  @ApiOperation({
    summary: 'Danh sách đại lý để phân công (LEAD-23)',
    description:
      'Quyền: `leads.manage` (cả GA) hoặc `leads.assign_line` (chỉ đại lý trong tuyến của mình).',
  })
  assignees(@CurrentActor() actor: Actor, @Query() query: AssigneesQueryDto) {
    return this.assignment.assignees(actor, query.q);
  }

  @Post('assign')
  @RequireAnyPermission(Permission.LeadsManage, Permission.LeadsAssignLine)
  @ApiOperation({
    summary: 'Phân công tối đa 200 lead (LEAD-21)',
    description:
      'Quyền: `leads.manage`, hoặc `leads.assign_line` cho quản lý tuyến: chỉ lead và đại lý trong tuyến của mình, không bỏ phân công. Lỗi: `agent_not_found`, `agent_out_of_line`, `own_lead_locked`.',
  })
  assign(@CurrentActor() actor: Actor, @Body() dto: AssignLeadsDto) {
    return this.assignment.assign(actor, dto.leadIds, dto.agentCode ?? null);
  }
}
