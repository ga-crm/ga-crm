import { Global, Module } from '@nestjs/common';
import { RealtimeGateway } from './gateway/realtime.gateway.js';
import { SocketHooksService } from './gateway/socket-hooks.service.js';
import { RealtimeService } from './publisher/realtime.service.js';

/**
 * Section 9: pushes events to browsers. Global, because any module may announce a committed
 * change. The gateway depends on nothing but this module: auth, presence and chat register what it
 * asks of them through SocketHooksService.
 */
@Global()
@Module({
  providers: [RealtimeService, SocketHooksService, RealtimeGateway],
  exports: [RealtimeService, SocketHooksService],
})
export class RealtimeModule {}
