import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentActor,
  RequireRoles,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import { forbidden } from '../../../common/errors.js';
import { IdPipe } from '../../../common/pagination.js';
import { Role } from '../../../common/rbac.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import {
  BulkLeadOptionsDto,
  CreateLeadOptionDto,
  LeadOptionDto,
  LeadOptionsDto,
  MergedSourceDto,
  MergeSourceDto,
  SourceCountsDto,
  toLeadOptionDto,
  UpdateLeadOptionDto,
} from './lead-options.dto.js';
import { LeadOptionsEditorService } from './lead-options-editor.service.js';
import { LeadOptionsService } from './lead-options.service.js';

const scopeOf = (actor: Actor): Scope => {
  if (!actor.tenantId) throw forbidden();
  return { tenantId: actor.tenantId };
};

/** Section 17.5 and 5.3: the GA's lead catalogue. Everyone reads it (OPT-9); only GA_HEAD edits (PERM-3). */
@ApiTags('Lead catalogue')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({ description: 'forbidden' })
@Controller('lead-options')
export class LeadOptionsController {
  constructor(
    private readonly options: LeadOptionsService,
    private readonly editor: LeadOptionsEditorService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Danh mục lead: Nhu cầu, Trạng thái hiện tại, Nguồn',
    description: 'Mọi người trong GA (OPT-9). Gồm cả giá trị đã ẩn.',
  })
  @ApiOkResponse({ type: LeadOptionsDto })
  async list(@CurrentActor() actor: Actor): Promise<LeadOptionsDto> {
    const items = await this.options.list(scopeOf(actor));
    return { items: items.map(toLeadOptionDto) };
  }

  @Post()
  @RequireRoles(Role.GAD, Role.Admin)
  @ApiOperation({
    summary: 'Thêm giá trị',
    description: 'Giám đốc GA và Quản trị viên (PERM-3)',
  })
  @ApiCreatedResponse({ type: LeadOptionDto })
  @ApiConflictResponse({ description: 'option_exists' })
  async create(
    @CurrentActor() actor: Actor,
    @Body() dto: CreateLeadOptionDto,
  ): Promise<LeadOptionDto> {
    return toLeadOptionDto(
      await this.editor.create(scopeOf(actor), actor, dto),
    );
  }

  @Get('source-counts')
  @RequireRoles(Role.GAD, Role.Admin)
  @ApiOperation({
    summary: 'Số lead theo từng nguồn',
    description:
      'Giám đốc GA và Quản trị viên, để rà nguồn do file thêm (quyết định 10/12/2026)',
  })
  @ApiOkResponse({ type: SourceCountsDto })
  async sourceCounts(@CurrentActor() actor: Actor): Promise<SourceCountsDto> {
    return { items: await this.editor.sourceCounts(scopeOf(actor)) };
  }

  @Post(':id/make-default')
  @RequireRoles(Role.GAD, Role.Admin)
  @ApiOperation({
    summary: 'Đặt nguồn do file thêm làm nguồn mặc định',
    description:
      'Giám đốc GA và Quản trị viên (quyết định 10/12/2026). Nguồn cũng được hiện trong ô chọn.',
  })
  @ApiCreatedResponse({ type: LeadOptionDto })
  @ApiConflictResponse({ description: 'source_merged' })
  async makeDefault(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
  ): Promise<LeadOptionDto> {
    return toLeadOptionDto(
      await this.editor.makeDefault(scopeOf(actor), actor, id),
    );
  }

  @Post(':id/merge')
  @RequireRoles(Role.GAD, Role.Admin)
  @ApiOperation({
    summary: 'Chuyển nguồn do file thêm sang nguồn khác',
    description:
      'Giám đốc GA và Quản trị viên (quyết định 10/12/2026). Mọi lead mang nguồn này chuyển sang nguồn đích (ghi lịch sử từng lead); file nhập sau ghi tên nguồn này được hiểu là nguồn đích. Nguồn này bị ẩn.',
  })
  @ApiCreatedResponse({ type: MergedSourceDto })
  @ApiConflictResponse({ description: 'source_is_default, source_merged' })
  async merge(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Body() dto: MergeSourceDto,
  ): Promise<MergedSourceDto> {
    const { option, leads } = await this.editor.merge(
      scopeOf(actor),
      actor,
      id,
      dto.targetId,
    );
    return { option: toLeadOptionDto(option), leads };
  }

  @Post('bulk')
  @RequireRoles(Role.GAD, Role.Admin)
  @ApiOperation({
    summary: 'Thêm nhiều giá trị một lần',
    description:
      'Giám đốc GA và Quản trị viên. Tối đa 200 nhãn, mỗi nhãn ≤ 60 ký tự. Nhãn đã có (không phân biệt hoa thường, dấu) hoặc lặp lại được bỏ qua. Trả về các nhãn đã thêm và đã bỏ qua.',
  })
  createMany(@CurrentActor() actor: Actor, @Body() dto: BulkLeadOptionsDto) {
    return this.editor.createMany(scopeOf(actor), actor, dto.kind, dto.labels);
  }

  @Patch(':id')
  @RequireRoles(Role.GAD, Role.Admin)
  @ApiOperation({
    summary: 'Đổi tên, cờ, hiện / ẩn, thứ tự',
    description:
      'Giám đốc GA và Quản trị viên. Đổi tên không đổi mã mà lead đang mang (OPT-3).',
  })
  @ApiOkResponse({ type: LeadOptionDto })
  @ApiConflictResponse({ description: 'option_exists' })
  async update(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
    @Body() dto: UpdateLeadOptionDto,
  ): Promise<LeadOptionDto> {
    return toLeadOptionDto(
      await this.editor.update(scopeOf(actor), actor, id, dto),
    );
  }

  @Delete(':id')
  @RequireRoles(Role.GAD, Role.Admin)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Xóa giá trị GA tự thêm và chưa có lead dùng',
    description: 'Giám đốc GA và Quản trị viên (OPT-5)',
  })
  @ApiNoContentResponse()
  @ApiConflictResponse({ description: 'option_built_in, option_in_use' })
  async remove(
    @CurrentActor() actor: Actor,
    @Param('id', IdPipe) id: string,
  ): Promise<void> {
    await this.editor.remove(scopeOf(actor), actor, id);
  }
}
