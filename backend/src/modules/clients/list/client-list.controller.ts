import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentActor,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import type { Actor } from '../../../common/rbac.js';
import { ListClientsQueryDto } from './client-list.dto.js';
import { ClientListService } from './client-list.service.js';

/** Section 17.8: the client list and its signal tabs. Who sees what is decided by the service (CUS-5, CUS-8). */
@ApiTags('Clients')
@ApiCookieAuth(SESSION_COOKIE)
@ApiForbiddenResponse({
  description: 'forbidden: Marketing và Admin không có sổ khách hàng (CUS-5)',
})
@Controller('clients')
export class ClientListController {
  constructor(private readonly listing: ClientListService) {}

  @Get()
  @ApiOperation({
    summary: 'Danh sách khách hàng trong phạm vi',
    description:
      'CUS-14. Mặc định là khách hàng đại lý đang đăng nhập sở hữu; `agents=ALL` là mọi khách trong phạm vi.',
  })
  list(@CurrentActor() actor: Actor, @Query() query: ListClientsQueryDto) {
    return this.listing.list(actor, query);
  }

  @Get('counts')
  @ApiOperation({
    summary: 'Đếm khách theo tab tín hiệu',
    description:
      'SIG-1. Cùng bộ lọc "Khách hàng của" với danh sách; 0 khi không có.',
  })
  counts(@CurrentActor() actor: Actor, @Query() query: ListClientsQueryDto) {
    return this.listing.counts(actor, query);
  }
}
