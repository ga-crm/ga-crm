import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { PageQueryDto } from '../../../common/pagination.js';
import { LIST_SIGNALS } from '../care/care-signals.rules.js';
import type { ListSignal } from '../care/care-signals.rules.js';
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

  /**
   * SIG-1 (decided 16/12/2026, owner): the list tabs on the contract list too: the owners with a
   * policy behind the tab, with every policy they own.
   */
  @ApiPropertyOptional({
    enum: LIST_SIGNALS,
    description:
      'Tab: due (đến hạn phí 30 ngày), debt (nợ phí/APL), maturity (đáo hạn 12 tháng), birthday (sinh nhật tháng này), lapsed (có HĐ mất hiệu lực)',
  })
  @IsOptional()
  @IsIn(LIST_SIGNALS)
  signal?: ListSignal;
}

/** SIG-1: the counts of the contract list's tabs, for the same agent as the list. */
export class ContractCountsQueryDto {
  @ApiPropertyOptional({ example: '00100004' })
  @IsOptional()
  @Matches(/^\d{1,20}$/)
  agent?: string;
}
