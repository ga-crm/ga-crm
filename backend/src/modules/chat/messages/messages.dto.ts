import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { CustomerRefDto } from '../customers/customers.dto.js';
import { MAX_FILES } from '../files/chat-files.rules.js';
import { BODY_MAX } from '../shared/chat.rules.js';
import { MAX_CUSTOMERS } from '../shared/chat-customers.rules.js';
import { STICKERS } from '../shared/chat-stickers.rules.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class SendMessageDto {
  @ApiProperty({
    description: 'Do trình duyệt tạo; gửi lại cùng giá trị thì vẫn là một tin',
  })
  @IsUUID()
  clientMsgId: string;

  @ApiPropertyOptional({
    maxLength: BODY_MAX,
    description: 'Có thể trống khi tin chỉ gồm file',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(BODY_MAX)
  body?: string;

  @ApiPropertyOptional({
    type: [String],
    description:
      'File đã tải lên cuộc trò chuyện này (POST .../files), tối đa 5',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_FILES)
  @IsUUID(undefined, { each: true })
  fileIds?: string[];

  // Decided 18/12/2026 (owner): a sticker, alone in its message
  @ApiPropertyOptional({
    enum: STICKERS,
    description: 'Nhãn dán; khi có thì không kèm nội dung hay file',
  })
  @IsOptional()
  @IsIn(STICKERS)
  sticker?: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'Người được @nhắc tên (chỉ trong nhóm)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID(undefined, { each: true })
  mentions?: string[];

  // Decided 22/12/2026 (owner): `@Tên khách` in the text, with a card under the message
  @ApiPropertyOptional({
    type: [CustomerRefDto],
    description:
      'Lead, khách hàng được tag bằng "@Tên" trong nội dung; người gửi phải xem được',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_CUSTOMERS)
  @ValidateNested({ each: true })
  @Type(() => CustomerRefDto)
  customers?: CustomerRefDto[];
}

export class EditMessageDto {
  @ApiProperty({ maxLength: BODY_MAX })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(BODY_MAX)
  body: string;

  // Decided 22/12/2026 (owner): `@Tên khách` in the text, with a card under the message
  @ApiPropertyOptional({
    type: [CustomerRefDto],
    description:
      'Lead, khách hàng được tag bằng "@Tên" trong nội dung; bỏ trống thì giữ các tag còn tên trong nội dung',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_CUSTOMERS)
  @ValidateNested({ each: true })
  @Type(() => CustomerRefDto)
  customers?: CustomerRefDto[];
}

export class MarkReadDto {
  @ApiProperty({ description: 'Đã đọc tới tin số này' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  seq: number;
}

export class MessagesQueryDto {
  @ApiPropertyOptional({ description: 'Các tin trước tin số này (cuộn lên)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  before?: number;

  @ApiPropertyOptional({
    description: 'Các tin sau tin số này (lấy bù khi kết nối lại)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  after?: number;

  @ApiPropertyOptional({ default: 50, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 50;
}

export class SearchQueryDto {
  @ApiProperty({
    minLength: 2,
    description: 'Từ cần tìm; không phân biệt dấu và hoa thường',
  })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  q: string;
}
