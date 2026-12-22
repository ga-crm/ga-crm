import { Controller, Get, Query } from '@nestjs/common';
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
import { LeadAgentOverviewService } from './lead-agent-overview.service.js';
import { LeadTrackingQueryDto, ListLeadsQueryDto } from './lead-list.dto.js';
import { LeadCountsService } from './lead-counts.service.js';
import { LeadListService } from './lead-list.service.js';

/**
 * Section 17.7: the lead list, its board and its tabs. What each person sees is decided by the
 * service (LEAD-6). Registered before the controller of `leads/:id`, so these paths win.
 */
@ApiTags('Leads')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden' })
@Controller('leads')
export class LeadListController {
  constructor(
    private readonly listing: LeadListService,
    private readonly tallies: LeadCountsService,
    private readonly byAgent: LeadAgentOverviewService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Danh sách lead trong phạm vi được xem',
    description: 'Số điện thoại bị che với cấp quản lý tuyến trên (PDP-3).',
  })
  list(@CurrentActor() actor: Actor, @Query() query: ListLeadsQueryDto) {
    return this.listing.list(actor, query);
  }

  @Get('ids')
  @ApiOperation({
    summary: 'Id của các lead theo bộ lọc, để chọn tất cả (LEAD-24)',
    description:
      'Người quản lý lead, hoặc quản lý tuyến (`leads.assign_line`, chỉ lead trong tuyến). Cùng bộ lọc và thứ tự với danh sách, tối đa 200 id (một lần phân công). `total` là tổng số lead khớp bộ lọc.',
  })
  selectIds(@CurrentActor() actor: Actor, @Query() query: ListLeadsQueryDto) {
    return this.listing.selectIds(actor, query);
  }

  @Get('board')
  @ApiOperation({
    summary: 'Kanban theo giai đoạn (LEAD-19)',
    description:
      'Cùng bộ lọc với danh sách (bỏ qua `stage`); mỗi cột có tổng và tối đa 50 thẻ theo thứ tự LEAD-38. `canWork` cho biết thẻ nào kéo được.',
  })
  board(@CurrentActor() actor: Actor, @Query() query: ListLeadsQueryDto) {
    return this.listing.board(actor, query);
  }

  @Get('counts')
  @ApiOperation({ summary: 'Số lượng trên từng tab (LEAD-36)' })
  counts(@CurrentActor() actor: Actor) {
    return this.tallies.counts(actor);
  }

  @Get('by-agent')
  @ApiOperation({
    summary: 'Tổng quan lead theo nhân viên',
    description:
      'Người quản lý lead, hoặc quản lý tuyến (UM, BM) với các đại lý trong tuyến (15/12/2026). Mỗi đại lý đang làm việc một dòng (cả người chưa có lead), thêm dòng lead chưa giao (`agentCode` null): tổng, số theo giai đoạn, quá hạn (LEAD-29), chưa xem. Chỉ số lượng; khách của một người xem qua danh sách với `assignee`.',
  })
  overview(@CurrentActor() actor: Actor) {
    return this.byAgent.overview(actor);
  }

  @Get('tracking')
  @ApiOperation({
    summary: 'Theo dõi lead theo nhân viên (theo mẫu bảng tính của GA)',
    description:
      'Người quản lý lead, hoặc quản lý tuyến (UM, BM) với các đại lý trong tuyến (15/12/2026). Dòng tổng (của GA, hoặc của tuyến), dòng lead chưa giao và mỗi đại lý đang làm việc một dòng: tổng, mới trong ngày / tuần / tháng (tính theo `to`, mặc định hôm nay), đã liên hệ, chưa liên hệ sau 12 giờ, quá hẹn chưa cập nhật, số theo phân loại quan tâm, trạng thái chăm sóc và nguồn (cột theo danh mục của GA, `columns`). Chỉ số lượng. Lọc theo ngày nhận lead với `from` / `to` (15/12/2026).',
  })
  trackingSheet(
    @CurrentActor() actor: Actor,
    @Query() query: LeadTrackingQueryDto,
  ) {
    return this.byAgent.tracking(actor, query);
  }

  @Get('facets')
  @ApiOperation({ summary: 'Giá trị cho bộ lọc' })
  facets(@CurrentActor() actor: Actor) {
    return this.tallies.facets(actor);
  }
}
