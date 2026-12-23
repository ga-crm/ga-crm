import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { SHEET_COLUMNS } from '../google-sheet-reading/google-sheet-columns.data.js';
import { HEADER_SEARCH_ROWS } from '../google-sheet-reading/google-sheet-layout.rules.js';

const FIELDS = [
  ...new Set(
    Object.values(SHEET_COLUMNS).flatMap((columns) =>
      columns.map((column) => column.field),
    ),
  ),
];
const KIND_PATHS = ['leads', 'clients'] as const;
const MAX_TAB_ID = 2 ** 31 - 1;

export class SheetKindDto {
  @ApiProperty({ enum: KIND_PATHS })
  @IsIn(KIND_PATHS)
  kind: (typeof KIND_PATHS)[number];
}

export class ReadGoogleSheetDto {
  @ApiProperty({ example: 'https://docs.google.com/spreadsheets/d/.../edit' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  link: string;

  @ApiPropertyOptional({
    description: 'Tab (gid). Mặc định: tab trong link, rồi tab đầu',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_TAB_ID)
  tabId?: number;

  @ApiPropertyOptional({
    description: 'Dòng tiêu đề. Mặc định: tự tìm (IMP-23)',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(HEADER_SEARCH_ROWS)
  headerRow?: number;

  @ApiPropertyOptional({
    description: 'Cột tư vấn viên đang chọn, để đọc các giá trị cần ghép',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(199)
  agentColumn?: number;
}

class LinkedColumnDto {
  @ApiProperty({ enum: FIELDS })
  @IsIn(FIELDS)
  field: string;

  @ApiProperty()
  @IsInt()
  @Min(0)
  @Max(199)
  index: number;
}

class LinkedAgentDto {
  @ApiProperty({ example: 'FC Trang' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  value: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Matches(/^\d{1,20}$/)
  agentCode: string | null;
}

export class SaveGoogleSheetDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  link: string;

  @ApiProperty()
  @IsInt()
  @Min(0)
  @Max(MAX_TAB_ID)
  tabId: number;

  @ApiProperty()
  @IsInt()
  @Min(1)
  @Max(HEADER_SEARCH_ROWS)
  headerRow: number;

  @ApiProperty({ type: [LinkedColumnDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(FIELDS.length)
  @ValidateNested({ each: true })
  @Type(() => LinkedColumnDto)
  columns: LinkedColumnDto[];

  @ApiProperty({ type: [LinkedAgentDto] })
  @IsArray()
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => LinkedAgentDto)
  agents: LinkedAgentDto[];
}

export class RunGoogleSheetDto {
  @ApiPropertyOptional({ description: 'Chỉ đọc và kiểm tra, không ghi' })
  @IsOptional()
  @IsBoolean()
  checkOnly?: boolean;
}

export class ConfirmHandoversDto {
  @ApiProperty({ description: '`link.importId` của lần kiểm tra đang xem' })
  @IsUUID()
  importId: string;

  @ApiProperty({
    type: [String],
    description: '`handovers.items[].id` được xác nhận',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(5000)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  ids: string[];
}

export class EnableGoogleSheetDto {
  @ApiProperty()
  @IsBoolean()
  enabled: boolean;
}
