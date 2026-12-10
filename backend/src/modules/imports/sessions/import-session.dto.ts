import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  Validate,
  ValidateIf,
  ValidateNested,
  type ValidationArguments,
  ValidatorConstraint,
  type ValidatorConstraintInterface,
} from 'class-validator';
import { PageQueryDto } from '../../../common/pagination.js';
import {
  IMPORT_KINDS,
  IMPORT_SCOPES,
  ImportStatus,
  type ImportKind,
  type ImportScope,
} from '../shared/import.entities.js';

export const MAX_ROWS_PER_CHUNK = 500; // Section 17.10
const MAX_CELLS_PER_ROW = 40;
const MAX_CELL_LENGTH = 4001; // Section 19.7: progress notes go up to 4000, and the extra one reports too_long

@ValidatorConstraint({ name: 'importCell' })
class ImportCellConstraint implements ValidatorConstraintInterface {
  validate(cells: unknown): boolean {
    return (
      Array.isArray(cells) &&
      cells.every(
        (cell) =>
          cell === null ||
          (typeof cell === 'number' && Number.isFinite(cell)) ||
          (typeof cell === 'string' && cell.length <= MAX_CELL_LENGTH),
      )
    );
  }

  defaultMessage(): string {
    return 'cells must be text of at most 4001 characters, numbers or null';
  }
}

class SheetHeadersDto {
  @ApiProperty({ example: '01_Agents' })
  @IsString()
  @MaxLength(100)
  name: string;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  headers: string[];
}

class AgentMappingDto {
  @ApiProperty({ example: 'FC Trang' })
  @IsString()
  @MaxLength(200)
  value: string;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'null là chưa phân công',
  })
  @IsOptional()
  @Matches(/^\d{1,20}$/)
  agentCode: string | null;
}

/** IMP-23 and IMP-24 */
class LeadMappingDto {
  @ApiProperty({
    description: 'Trường → vị trí cột trong file',
    example: { fullName: 0 },
  })
  @IsObject()
  columns: Record<string, number>;

  @ApiProperty({ type: [AgentMappingDto] })
  @IsArray()
  @ArrayMaxSize(5000)
  @ValidateNested({ each: true })
  @Type(() => AgentMappingDto)
  agents: AgentMappingDto[];
}

/** Decided 30/11/2026: a lead file is one sheet the person picked (IMP-23). */
@ValidatorConstraint({ name: 'importSheets' })
class ImportSheetsConstraint implements ValidatorConstraintInterface {
  validate(sheets: unknown, args: ValidationArguments): boolean {
    const { kind } = args.object as { kind?: unknown };
    return kind !== 'LEADS' || !Array.isArray(sheets) || sheets.length <= 1;
  }

  defaultMessage(): string {
    return 'a lead import takes one sheet';
  }
}

export class CreateImportDto {
  @ApiProperty({ example: 'cay-dai-ly.xlsx' })
  @IsString()
  @MaxLength(255)
  fileName: string;

  /**
   * Decided 06/12/2026 (owner): the day of the data is the day it is imported, in Vietnam time, set
   * by the server. Older clients may still send a day; it is accepted and ignored.
   */
  @ApiPropertyOptional({
    example: '2026-11-06',
    deprecated: true,
    description: 'Ignored: the server uses the day of the import',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  snapshotDate?: string;

  @ApiProperty({ enum: IMPORT_KINDS })
  @IsIn(IMPORT_KINDS)
  kind: ImportKind;

  @ApiPropertyOptional({
    enum: IMPORT_SCOPES,
    description:
      'Bắt buộc với SUCCESS: CLIENTS (02-05), AGENTS (01) hoặc ACTIVITIES (07). Sheet khác trong file không được nhập.',
  })
  @ValidateIf(
    (dto: { kind?: unknown; scope?: unknown }) =>
      dto.kind === 'SUCCESS' || dto.scope !== undefined,
  )
  @IsIn(IMPORT_SCOPES)
  scope?: ImportScope;

  @ApiProperty({
    type: [SheetHeadersDto],
    description: 'LEADS: đúng một sheet.',
  })
  @IsArray()
  @ArrayMaxSize(30)
  @Validate(ImportSheetsConstraint)
  @ValidateNested({ each: true })
  @Type(() => SheetHeadersDto)
  sheets: SheetHeadersDto[];

  @ApiPropertyOptional({ type: LeadMappingDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => LeadMappingDto)
  mapping?: LeadMappingDto;

  @ApiPropertyOptional({
    example: '00100004',
    description:
      'SUCCESS / CLIENTS: mã FC của file "Danh sách hợp đồng còn hiệu lực cá nhân" (dòng "FC: mã - tên"). Tỉ lệ chia được kiểm tra như file của một FC (IMP-16).',
  })
  @IsOptional()
  @Matches(/^\d{1,20}$/)
  agentFile?: string;
}

class ImportRowDto {
  @ApiProperty({ description: 'Số dòng trên Excel' })
  @IsInt()
  @Min(1)
  r: number;

  @ApiProperty({
    description: 'Giá trị theo đúng thứ tự cột `present` của kế hoạch',
    type: 'array',
    items: { oneOf: [{ type: 'string' }, { type: 'number' }] },
  })
  @ArrayMaxSize(MAX_CELLS_PER_ROW)
  @Validate(ImportCellConstraint)
  c: (string | number | null)[];
}

export class AddImportRowsDto {
  @ApiProperty({ example: '01_Agents' })
  @IsString()
  @MaxLength(100)
  sheet: string;

  @ApiProperty({ type: [ImportRowDto] })
  @IsArray()
  @ArrayMaxSize(MAX_ROWS_PER_CHUNK)
  @ValidateNested({ each: true })
  @Type(() => ImportRowDto)
  rows: ImportRowDto[];
}

/** DATA-7: import errors may be read 500 at a time. */
export class ListImportErrorsQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ default: 25, minimum: 1, maximum: 500 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  pageSize: number = 25;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  sheet?: string;

  @ApiPropertyOptional({ enum: ['error', 'warning', 'skipped'] })
  @IsOptional()
  @IsIn(['error', 'warning', 'skipped'])
  severity?: 'error' | 'warning' | 'skipped';
}

/** IMP-12 + decided 11/12/2026: the history narrowed by status, kind and, for the GA, uploader. */
export class ListImportsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: Object.values(ImportStatus) })
  @IsOptional()
  @IsIn(Object.values(ImportStatus))
  status?: ImportStatus;

  @ApiPropertyOptional({ enum: IMPORT_KINDS })
  @IsOptional()
  @IsIn(IMPORT_KINDS)
  kind?: ImportKind;

  /** Only with `imports.view_all`; anyone else only ever reads their own */
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  userId?: string;
}
