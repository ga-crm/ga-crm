import type { INestApplicationContext } from '@nestjs/common';
import { Logger } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { Redis } from 'ioredis';
import { Server } from 'socket.io';
import type { ServerOptions } from 'socket.io';
import { adapterKey } from '../shared/realtime-events.constants.js';

/**
 * Section 9.1: with more than one instance holding sockets, events published on one reach sockets
 * held by the others through Redis pub/sub. Redis is a cache here (section 7): while it is down,
 * each instance still reaches its own sockets, publishes wait in the client's queue, and ioredis
 * keeps reconnecting.
 *
 * `listen: false` is the API when the realtime process holds the sockets (REALTIME_IN_API=false):
 * the gateway still starts, on a Socket.IO server bound to no HTTP server, so `/socket.io` is not
 * served here, while what the API emits, `fetchSockets` and session re-checks reach the realtime
 * process through Redis, like RedisPublisher in the worker.
 */
export class RedisIoAdapter extends IoAdapter {
  private readonly log = new Logger(RedisIoAdapter.name);
  private readonly pub: Redis;
  private readonly sub: Redis;
  private readonly listen: boolean;
  private readonly key: string;

  constructor(
    app: INestApplicationContext,
    url: string,
    options: { listen?: boolean } = {},
  ) {
    super(app);
    this.listen = options.listen ?? true;
    this.key = adapterKey(url);
    // Never reject a command: the adapter does not catch publish errors, and an unhandled
    // rejection would stop the process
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
            `Redis unavailable, realtime events stay on this instance: ${error.message}`,
          );
        down = true;
      });
      client.on('ready', () => {
        if (down) this.log.log('Redis reconnected');
        down = false;
      });
    }
  }

  override createIOServer(port: number, options?: ServerOptions): Server {
    const server = this.listen
      ? (super.createIOServer(port, options) as Server)
      : new Server({ serveClient: false });
    server.adapter(createAdapter(this.pub, this.sub, { key: this.key }));
    return server;
  }

  override async close(server: Server): Promise<void> {
    // A server bound to nothing has no engine: Socket.IO closes its adapters, then fails on it
    if (this.listen) await super.close(server);
    else await server.close().catch(() => undefined);
    await Promise.allSettled([this.pub.quit(), this.sub.quit()]);
  }
}
