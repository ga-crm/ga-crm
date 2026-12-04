import { Logger } from '@nestjs/common';
import { createAdapter } from '@socket.io/redis-adapter';
import { Redis } from 'ioredis';
import { Server } from 'socket.io';
import { adapterKey } from '../shared/realtime-events.constants.js';
import type { RealtimeServer } from '../shared/realtime.types.js';

/**
 * Section 9: a process that holds no sockets (the worker) still pushes events. This Socket.IO
 * server listens on no port; through the Redis adapter, what it emits reaches the sockets the API
 * holds, and `fetchSockets` asks the API instances, so RealtimeService works unchanged on top of it.
 */
export class RedisPublisher {
  private readonly log = new Logger(RedisPublisher.name);
  private readonly pub: Redis;
  private readonly sub: Redis;
  readonly server: RealtimeServer;

  constructor(url: string) {
    // As in RedisIoAdapter: never reject a command, the adapter does not catch publish errors
    this.pub = new Redis(url, {
      maxRetriesPerRequest: null,
      connectionName: 'ga-crm-realtime-pub',
    });
    this.sub = this.pub.duplicate({ connectionName: 'ga-crm-realtime-sub' });
    let down = false;
    for (const client of [this.pub, this.sub]) {
      client.on('error', (error: Error) => {
        if (!down)
          this.log.warn(
            `Redis unavailable, events wait until it is back: ${error.message}`,
          );
        down = true;
      });
      client.on('ready', () => {
        if (down) this.log.log('Redis reconnected');
        down = false;
      });
    }
    this.server = new Server({ serveClient: false });
    this.server.adapter(
      createAdapter(this.pub, this.sub, { key: adapterKey(url) }),
    );
  }

  async close(): Promise<void> {
    await this.server.close().catch(() => undefined);
    await Promise.allSettled([this.pub.quit(), this.sub.quit()]);
  }
}
