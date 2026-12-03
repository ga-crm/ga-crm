import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

/** Decided 26/11/2026: the user to add as a supporter of a lead. */
export class AddSupporterDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  userId: string;
}

/** Decided 29/11/2026: what the person working the lead needs help with. */
export class SupportRequestDto {
  @ApiPropertyOptional({
    example: 'Khách hỏi sâu về sản phẩm đầu tư, cần người đi gặp cùng',
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(500)
  reason?: string;
}
