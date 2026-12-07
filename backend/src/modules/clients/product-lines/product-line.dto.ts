import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { PageQueryDto } from '../../../common/pagination.js';

export const LINE_STATES = ['active', 'ended'] as const;

/** Decided 07/12/2026: the products on the customers' policies, a page of policies at a time. */
export class ListProductLinesQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description:
      'Tên sản phẩm, bên mua, người được bảo hiểm, số hợp đồng hoặc mã khách hàng',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({
    example: 'BẢO HIỂM CHÍNH',
    description: 'Loại sản phẩm, đúng chữ như file ghi (xem `types`)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  type?: string;

  @ApiPropertyOptional({
    enum: LINE_STATES,
    description: 'Sản phẩm đang hiệu lực, hoặc không còn hiệu lực',
  })
  @IsOptional()
  @IsIn(LINE_STATES)
  state?: (typeof LINE_STATES)[number];

  @ApiPropertyOptional({
    example: '00100004',
    description: 'Mã đại lý: sản phẩm trên hợp đồng của FC này',
  })
  @IsOptional()
  @Matches(/^\d{1,20}$/)
  agent?: string;
}
