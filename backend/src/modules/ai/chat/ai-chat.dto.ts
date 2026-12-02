import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { AI_TASKS } from './ai-router.rules.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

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
    description:
      'Loại việc của nút câu hỏi nhanh; có thì bỏ qua router (AI-10)',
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
  @ApiProperty({
    enum: ['UP', 'DOWN'],
    nullable: true,
    description: 'null bỏ đánh giá',
  })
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
