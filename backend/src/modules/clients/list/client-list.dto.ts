import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { PageQueryDto } from '../../../common/pagination.js';
import { LIST_SIGNALS } from '../care/care-signals.rules.js';
import type { ListSignal } from '../care/care-signals.rules.js';
import { CLIENT_TIERS } from '../shared/client.constants.js';

/** CUS-14 */
export class ListClientsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description:
      'Tên, mã hợp đồng (ra mọi người trên hợp đồng) hoặc số điện thoại',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: CLIENT_TIERS })
  @IsOptional()
  @IsIn(CLIENT_TIERS)
  tier?: string;

  /**
   * CUS-7 + CUS-14: "Khách hàng của". Agent codes separated by commas, filtered by ownership; `ALL`
   * means every client in scope. Absent: the clients the signed-in agent owns, or every client in
   * scope for someone without an agent code.
   */
  @ApiPropertyOptional({
    example: '00100004,00100005',
    description:
      'Mã đại lý cách nhau bởi dấu phẩy (tối đa 200), ALL hoặc MINE (khách của tôi). Lọc theo khách hàng đại lý **sở hữu**. Để trống: Giám đốc GA và Quản trị viên thấy tất cả, người khác thấy khách của mình.',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @Matches(/^(ALL|MINE|\d{1,20}(,\d{1,20}){0,199})$/)
  agents?: string;

  /** Decided 16/12/2026 (owner): the clients one of the reader's own notices is about. */
  @ApiPropertyOptional({
    description:
      'Mã một thông báo của chính người xem: chỉ các khách thông báo đó nói tới (vẫn trong phạm vi được xem)',
  })
  @IsOptional()
  @IsUUID()
  notice?: string;

  /** SIG-1 */
  @ApiPropertyOptional({ enum: LIST_SIGNALS })
  @IsOptional()
  @IsIn(LIST_SIGNALS)
  signal?: ListSignal;
}
