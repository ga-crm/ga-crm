import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDate,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { CONTACT_TYPES } from '../shared/lead.entities.js';
import { CARE_RESULTS } from '../care/care-log.rules.js';
import type { CareResult } from '../care/care-log.rules.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const isSet = (_: unknown, value: unknown) => value !== undefined;

export class AddNoteDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  body: string;
}

export class AddActivityDto {
  @ApiProperty({ enum: CONTACT_TYPES })
  @IsIn(CONTACT_TYPES)
  type: (typeof CONTACT_TYPES)[number];

  @ApiProperty()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  note: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  outcome?: string;

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  occurredAt?: Date;
}

export class AddCommentDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  body: string;

  /** CMT-5: users named with @; each must be able to see the lead or client. */
  @ApiPropertyOptional({ type: [String], maxItems: 10 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsUUID(undefined, { each: true })
  mentions?: string[];
}

/** NOTE-8: the author changes their own note or contact text within 24 hours. */
export class EditNoteDto {
  /** A plain note needs text; a care entry's note may be blank (decided 17/12/2026). */
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MaxLength(4000)
  body: string;

  @ApiPropertyOptional({ enum: CARE_RESULTS, description: 'Kết quả của lần chăm sóc' })
  @IsOptional()
  @IsIn(CARE_RESULTS)
  result?: CareResult;

  @ApiPropertyOptional({ nullable: true, maxLength: 200 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  outcome?: string | null;
}

/** CMT-5: people who could be mentioned, by name or email. */
export class MentionQueryDto {
  @ApiPropertyOptional({ example: 'Trang' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  q?: string;
}

export class AddTaskDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiProperty({ type: String, format: 'date-time' })
  @Type(() => Date)
  @IsDate()
  dueAt: Date;
}

export class UpdateTaskDto {
  @ApiPropertyOptional()
  @ValidateIf(isSet)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @ValidateIf(isSet)
  @Type(() => Date)
  @IsDate()
  dueAt?: Date;

  @ApiPropertyOptional()
  @ValidateIf(isSet)
  @IsBoolean()
  done?: boolean;
}

/** Decided 17/12/2026: up to 5 uploaded images go on a lead's note or contact (`POST /leads/:id/images`). */
const imageIds = () => {
  const decorators = [
    ApiPropertyOptional({ type: [String], description: 'Ảnh đã tải lên, tối đa 5' }),
    IsOptional(),
    IsArray(),
    ArrayMaxSize(5),
    IsUUID('all', { each: true }),
  ];
  return (target: object, key: string) => decorators.forEach((decorator) => decorator(target, key));
};

/** A lead's note, which may carry images; a client's note does not. */
export class AddLeadNoteDto extends AddNoteDto {
  @imageIds()
  imageIds?: string[];
}

/** Decided 30/12/2026: images for the note written while adding the lead. */
export class AddNoteImagesDto {
  @ApiProperty({ type: [String], description: 'Ảnh đã tải lên, 1 đến 5' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(5)
  @IsUUID('all', { each: true })
  imageIds: string[];
}

export class AddLeadActivityDto extends AddActivityDto {
  @imageIds()
  imageIds?: string[];
}
