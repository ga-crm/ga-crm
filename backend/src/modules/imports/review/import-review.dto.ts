import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { PageQueryDto } from '../../../common/pagination.js';
import { REVIEW_NOTE_MAX } from '../shared/import-review.rules.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Decided 11/12/2026: what the uploader fixes before sending the file again. */
export class ImportNoteDto {
  @ApiProperty({
    maxLength: REVIEW_NOTE_MAX,
    example: 'Cột Nguồn để trống, điền theo file mẫu rồi nhập lại.',
  })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(REVIEW_NOTE_MAX)
  note: string;
}

/** Decided 11/12/2026: the rows of a file waiting for review, one sheet at a time. */
export class ImportRowsQueryDto extends PageQueryDto {
  @ApiProperty({ example: 'Chia Lead' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  sheet: string;

  @ApiPropertyOptional({ description: 'Chỉ các dòng có lỗi hoặc cảnh báo' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  problems?: boolean;
}

/** Decided 11/12/2026: the corrected cells of a row, in the order of the sheet's columns. */
export class EditImportRowDto {
  @ApiProperty({
    type: [String],
    example: ['0901234567', 'Nguyễn Văn A', 'Facebook'],
  })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(1000, { each: true })
  cells: string[];
}

/** Decided 11/12/2026: deleting what a written file created, all of it or only the records chosen. */
export class RevertImportDto extends ImportNoteDto {
  @ApiPropertyOptional({
    type: [String],
    description:
      'Chỉ xóa các lead hoặc khách hàng này (do lần nhập tạo); bỏ trống là xóa toàn bộ',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  ids?: string[];
}
