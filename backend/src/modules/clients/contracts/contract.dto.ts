import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { PageQueryDto } from '../../../common/pagination.js';
import { CLIENT_TIERS } from '../shared/client.constants.js';

/** Decided 03/12/2026: the client list as policies, one per row (the client file's layout). */
export class ListContractsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description:
      'Tên bên mua / người được bảo hiểm, số hợp đồng hoặc mã khách hàng',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: CLIENT_TIERS, description: 'Nhóm khách hàng' })
  @IsOptional()
  @IsIn(CLIENT_TIERS)
  tier?: string;

  @ApiPropertyOptional({
    example: '00100004',
    description: 'Mã đại lý: hợp đồng của FC này (và tỉ lệ chia của FC này)',
  })
  @IsOptional()
  @Matches(/^\d{1,20}$/)
  agent?: string;
}
