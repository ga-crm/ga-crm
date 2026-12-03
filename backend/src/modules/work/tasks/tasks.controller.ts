import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentActor,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import type { Actor } from '../../../common/rbac.js';
import { IdPipe } from '../../../common/pagination.js';
import {
  CreateClientTaskDto,
  CreateTaskDto,
  ListTasksQueryDto,
  EditTaskDto,
} from './task.dto.js';
import { TasksService } from './tasks.service.js';

/** Section 17.14: tasks of a lead, of a client and personal ones (TASK-1, TASK-2, SIG-2). */
@ApiTags('Tasks')
@ApiCookieAuth(SESSION_COOKIE)
@Controller()
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get('tasks')
  @ApiOperation({
    summary: 'Việc cần làm của tôi (hoặc của tuyến với team=1)',
    description:
      'Việc của lead, của khách hàng và việc cá nhân; mặc định đang mở, theo hạn.',
  })
  list(@CurrentActor() actor: Actor, @Query() query: ListTasksQueryDto) {
    return this.tasks.list(actor, query);
  }

  @Post('tasks')
  @ApiOperation({
    summary: 'Thêm việc cá nhân, hoặc việc của khách hàng (clientId)',
    description: 'TASK-1. Việc của khách hàng: người sở hữu khách (CUS-6).',
  })
  @ApiCreatedResponse({ description: '{ id }' })
  create(@CurrentActor() actor: Actor, @Body() dto: CreateTaskDto) {
    return this.tasks.create(actor, dto);
  }

  @Patch('tasks/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Sửa, hoàn thành, mở lại, hủy việc',
    description:
      'TASK-2. Theo quyền của lead (LEAD-7), khách hàng (CUS-6) hoặc người tạo việc cá nhân.',
  })
  @ApiParam({ name: 'id' })
  @ApiNoContentResponse()
  async update(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() dto: EditTaskDto,
  ): Promise<void> {
    await this.tasks.update(actor, id, dto);
  }

  @Post('clients/:clientId/tasks')
  @ApiTags('Clients')
  @ApiOperation({
    summary: 'Thêm việc cho khách hàng, có thể từ một cơ hội chăm sóc',
    description: 'Mục 17.8 + SIG-2: `signal` ghi nguồn SIGNAL.',
  })
  @ApiParam({ name: 'clientId', format: 'uuid' })
  @ApiCreatedResponse({ description: '{ id }' })
  createForClient(
    @CurrentActor() actor: Actor,
    @Param('clientId', IdPipe) clientId: string,
    @Body() dto: CreateClientTaskDto,
  ) {
    return this.tasks.createForClient(actor, clientId, dto);
  }
}
