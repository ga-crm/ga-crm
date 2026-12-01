import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { AI_PROVIDER_IDS } from './ai-providers.js';
import { MEMORY_KINDS } from './ai-memory.js';
import type { MemoryKind } from './ai-memory.js';
import { AI_TASKS } from './ai-router.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** AI-15 */
export class SaveAiKeyDto {
  @ApiProperty({
    minLength: 8,
    maxLength: 500,
    description: 'Khóa API, chỉ ghi',
  })
  @Transform(trim)
  @IsString()
  @MinLength(8)
  @MaxLength(500)
  apiKey: string;
}

/** AI-11: a provider and one of its models. */
export class ModelRefDto {
  @ApiProperty({ enum: AI_PROVIDER_IDS })
  @IsIn(AI_PROVIDER_IDS)
  provider: string;

  @ApiProperty({ example: 'gemini-3.8-flash' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  @Matches(/^[\w.:/-]+$/)
  model: string;
}

export class AiTiersDto {
  @ApiProperty({ type: ModelRefDto })
  @ValidateNested()
  @Type(() => ModelRefDto)
  FAST: ModelRefDto;

  @ApiProperty({ type: ModelRefDto })
  @ValidateNested()
  @Type(() => ModelRefDto)
  BALANCED: ModelRefDto;

  @ApiProperty({ type: ModelRefDto })
  @ValidateNested()
  @Type(() => ModelRefDto)
  DEEP: ModelRefDto;
}

/** Section 17.13 PUT /ai/admin/settings */
export class UpdateAiSettingsDto {
  @ApiProperty()
  @IsBoolean()
  enabled: boolean;

  @ApiProperty({ type: AiTiersDto })
  @ValidateNested()
  @Type(() => AiTiersDto)
  tiers: AiTiersDto;

  @ApiProperty({ type: ModelRefDto })
  @ValidateNested()
  @Type(() => ModelRefDto)
  router: ModelRefDto;

  @ApiProperty({
    example: 0,
    description: 'Token mỗi tháng, 0 = không giới hạn',
  })
  @IsInt()
  @Min(0)
  @Max(1_000_000_000_000)
  monthlyTokenLimit: number;
}

/** AI-1: the assistants a GA has. Custom ones come with the assistant admin screen. */
export const AI_AGENT_KINDS = ['ASSISTANT'] as const;
/** AI-4: the screens a conversation belongs to; LEAD and CLIENT name their record. */
export const AI_CONTEXTS = [
  'GENERAL',
  'LEAD',
  'CLIENT',
  'LEAD_LIST',
  'CLIENT_LIST',
] as const;
export type AiContext = (typeof AI_CONTEXTS)[number];
/** The contexts that belong to one record (AI-5: the user must see it). */
export const RECORD_CONTEXTS: readonly string[] = ['LEAD', 'CLIENT'];

/** Section 17.13 POST /ai/conversations */
export class CreateAiConversationDto {
  @ApiProperty({ enum: AI_AGENT_KINDS, description: 'Trợ lý' })
  @IsString()
  agentId: string;

  @ApiProperty({ enum: AI_CONTEXTS, description: 'Màn hình (AI-4)' })
  @IsString()
  context: string;

  @ApiProperty({
    required: false,
    description: 'Id của lead hoặc khách với ngữ cảnh LEAD / CLIENT',
  })
  @IsOptional()
  @IsUUID()
  contextRef?: string;
}

/** Section 17.13 GET /ai/conversations */
export class ListAiConversationsQueryDto {
  @ApiProperty({ enum: AI_CONTEXTS, required: false })
  @IsOptional()
  @IsIn(AI_CONTEXTS)
  context?: string;

  @ApiProperty({ required: false, description: 'Id của lead / khách' })
  @IsOptional()
  @IsUUID()
  ref?: string;
}

/** Section 17.13 POST /ai/conversations/{id}/messages */
export class SendAiMessageDto {
  @ApiProperty({ minLength: 1, maxLength: 4000, description: 'Câu hỏi' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  text: string;

  @ApiProperty({
    required: false,
    enum: AI_TASKS,
    description: 'Loại việc của nút câu hỏi nhanh; có thì bỏ qua router (AI-10)',
  })
  @IsOptional()
  @IsIn(AI_TASKS)
  task?: string;
}

/** Slice 7b-4: why an answer was not good (a short list, never free text). */
export const AI_FEEDBACK_REASONS = [
  'WRONG',
  'NOT_HELPFUL',
  'TOO_LONG',
  'OTHER',
] as const;

/** PUT /ai/conversations/{id}/messages/{messageId}/feedback */
export class AiFeedbackDto {
  @ApiProperty({ enum: ['UP', 'DOWN'], nullable: true, description: 'null bỏ đánh giá' })
  @IsOptional()
  @IsIn(['UP', 'DOWN'])
  value?: 'UP' | 'DOWN' | null;

  @ApiProperty({ enum: AI_FEEDBACK_REASONS, required: false })
  @IsOptional()
  @IsIn(AI_FEEDBACK_REASONS)
  reason?: string;
}

/** PUT /ai/preferences: only the settings sent change. */
export class AiPreferencesDto {
  @ApiProperty({
    required: false,
    description: 'Gợi ý câu hỏi tiếp theo sau mỗi câu trả lời',
  })
  @IsOptional()
  @IsBoolean()
  suggestions?: boolean;

  @ApiProperty({
    required: false,
    description: 'Cho AI học từ các cuộc trò chuyện (lát 7e)',
  })
  @IsOptional()
  @IsBoolean()
  memory?: boolean;
}

/** POST / PATCH /ai/memories */
export class AiMemoryDto {
  @ApiProperty({ enum: MEMORY_KINDS })
  @IsIn(MEMORY_KINDS)
  kind: MemoryKind;

  @ApiProperty({ minLength: 5, maxLength: 300, description: 'Một câu về chính bạn' })
  @Transform(trim)
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  content: string;
}

/** PUT /ai/automations: only the switches sent change (slice 7f, off by default). */
export class AiAutomationsDto {
  @ApiProperty({ required: false, description: 'Bản tin sáng các ngày làm việc' })
  @IsOptional()
  @IsBoolean()
  morning?: boolean;

  @ApiProperty({ required: false, description: 'Soạn tin chào lead mới được giao' })
  @IsOptional()
  @IsBoolean()
  newLead?: boolean;

  @ApiProperty({ required: false, description: 'Lời chúc sinh nhật / kỷ niệm hợp đồng của khách' })
  @IsOptional()
  @IsBoolean()
  care?: boolean;

  @ApiProperty({ required: false, description: 'Tổng kết tuần vào chiều thứ Sáu' })
  @IsOptional()
  @IsBoolean()
  weekly?: boolean;
}
