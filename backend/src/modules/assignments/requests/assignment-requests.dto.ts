import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class ListAssignmentRequestsDto {
  @ApiPropertyOptional({
    enum: ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'],
  })
  @IsOptional()
  @IsIn(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'])
  status?: string;
}

/** Decided 29/11/2026: who will support the lead, when answering a request for a supporter. */
export class ApproveAssignmentDto {
  @ApiPropertyOptional({
    description: 'Người hỗ trợ được chọn; bắt buộc với yêu cầu SUPPORT.',
  })
  @IsOptional()
  @IsUUID()
  userId?: string;
}

export class RejectAssignmentDto {
  @ApiPropertyOptional({ example: 'Để chị Hà tiếp tục chăm sóc' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  note?: string;
}
