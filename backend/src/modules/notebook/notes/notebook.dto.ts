import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { NOTEBOOK_RULES } from './notebook.rules.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** A quick note, written or changed. */
export class QuickNoteDto {
  @ApiProperty({ maxLength: NOTEBOOK_RULES.bodyMax })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(NOTEBOOK_RULES.bodyMax)
  body!: string;
}

export interface QuickNoteView {
  id: string;
  body: string;
  createdAt: Date;
  updatedAt: Date;
}
