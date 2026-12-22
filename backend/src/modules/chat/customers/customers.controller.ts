import { Controller, Get, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentActor,
  SESSION_COOKIE,
} from '../../../common/auth.decorators.js';
import type { Actor } from '../../../common/rbac.js';
import {
  CustomerCardsQueryDto,
  CustomerSearchQueryDto,
} from './customers.dto.js';
import { ChatCustomersService } from './customers.service.js';

/** Decided 22/12/2026 (owner): tagging a customer in a message, and the card each reader sees. */
@ApiTags('Chat')
@ApiCookieAuth(SESSION_COOKIE)
@Controller('chat/customers')
export class ChatCustomersController {
  constructor(private readonly customers: ChatCustomersService) {}

  @Get()
  @ApiOperation({
    summary: 'Lead và khách hàng tôi được xem, để tag trong tin nhắn',
  })
  search(@CurrentActor() actor: Actor, @Query() query: CustomerSearchQueryDto) {
    return this.customers.search(actor, query.q);
  }

  @Get('cards')
  @ApiOperation({
    summary:
      'Thẻ của khách được tag, theo quyền của người xem; khách không được xem thì không có trong kết quả',
  })
  cards(@CurrentActor() actor: Actor, @Query() query: CustomerCardsQueryDto) {
    return this.customers.cards(actor, query);
  }
}
