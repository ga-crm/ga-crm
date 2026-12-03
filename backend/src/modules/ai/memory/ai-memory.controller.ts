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
  ApiCookieAuth,
  ApiNoContentResponse,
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
import { AiMemoryDto } from './ai-memory.dto.js';
import { AiMemoryService } from './ai-memory.service.js';

/** Slice 7e: what the assistant remembers about its user; each user reaches only their own. */
@ApiTags('AI')
@ApiCookieAuth(SESSION_COOKIE)
@RequirePermissions(Permission.AiUse)
@Controller('ai')
export class AiMemoryController {
  constructor(private readonly memory: AiMemoryService) {}

  @Get('memories')
  @ApiOperation({
    summary: 'Điều AI nhớ về mình',
    description:
      'Lát 7e: chỉ chính người dùng xem được; kèm `learning` (AI có đang học không).',
  })
  memories(@CurrentActor() actor: Actor) {
    return this.memory.list(actor);
  }

  @Post('memories')
  @ApiOperation({
    summary: 'Thêm một điều cho AI nhớ',
    description:
      '`ai_memory_unsafe` nếu có thông tin khách, số hoặc sức khỏe; `ai_memory_full` khi đủ 50. Có audit.',
  })
  addMemory(@CurrentActor() actor: Actor, @Body() dto: AiMemoryDto) {
    return this.memory.add(actor, dto.kind, dto.content);
  }

  @Patch('memories/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Sửa một điều AI nhớ', description: 'Có audit.' })
  @ApiNoContentResponse()
  async updateMemory(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
    @Body() dto: AiMemoryDto,
  ): Promise<void> {
    await this.memory.update(actor, id, dto.kind, dto.content);
  }

  @Delete('memories')
  @ApiOperation({
    summary: 'Xóa mọi điều AI nhớ về mình',
    description: 'Có audit.',
  })
  removeMemories(@CurrentActor() actor: Actor) {
    return this.memory.removeAll(actor);
  }

  @Delete('memories/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Xóa một điều AI nhớ', description: 'Có audit.' })
  @ApiNoContentResponse()
  async removeMemory(
    @CurrentActor() actor: Actor,
    @Param('id') id: string,
  ): Promise<void> {
    await this.memory.remove(actor, id);
  }
}
