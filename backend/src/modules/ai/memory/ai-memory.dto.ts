import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import { MEMORY_KINDS } from './ai-memory.rules.js';
import type { MemoryKind } from './ai-memory.rules.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** POST / PATCH /ai/memories */
export class AiMemoryDto {
  @ApiProperty({ enum: MEMORY_KINDS })
  @IsIn(MEMORY_KINDS)
  kind: MemoryKind;

  @ApiProperty({
    minLength: 5,
    maxLength: 300,
    description: 'Một câu về chính bạn',
  })
  @Transform(trim)
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  content: string;
}
