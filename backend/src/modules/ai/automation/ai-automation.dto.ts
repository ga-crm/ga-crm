import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';

/** PUT /ai/automations: only the switches sent change (slice 7f, off by default). */
export class AiAutomationsDto {
  @ApiProperty({
    required: false,
    description: 'Bản tin sáng các ngày làm việc',
  })
  @IsOptional()
  @IsBoolean()
  morning?: boolean;

  @ApiProperty({
    required: false,
    description: 'Soạn tin chào lead mới được giao',
  })
  @IsOptional()
  @IsBoolean()
  newLead?: boolean;

  @ApiProperty({
    required: false,
    description: 'Lời chúc sinh nhật / kỷ niệm hợp đồng của khách',
  })
  @IsOptional()
  @IsBoolean()
  care?: boolean;

  @ApiProperty({
    required: false,
    description: 'Tổng kết tuần vào chiều thứ Sáu',
  })
  @IsOptional()
  @IsBoolean()
  weekly?: boolean;
}
