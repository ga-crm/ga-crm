import './config/load-env.side-effect.js';
import type { Server } from 'node:http';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { Env } from './config/env.validation.js';
import { socketsInApi } from './config/env.validation.js';
import { configureRealtime } from './configure-realtime.js';
import { startMetricsPush } from './core/metrics/metrics.js';
import { RealtimeAppModule } from './realtime-app.module.js';

/**
 * The realtime process (docs/thiet-ke-he-thong.md sections 2.1 and 9, G7 stage 4): one WebSocket
 * per signed-in tab, on REALTIME_PORT, behind the same origin as the app (nginx and the Vite dev
 * proxy send `/socket.io/` here). It authenticates sockets, puts them in their rooms, keeps
 * presence and passes typing on; the API and the workers publish to them through Redis. No REST.
 */
async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(RealtimeAppModule, {
    bodyParser: false,
  });
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const port = config.get('REALTIME_PORT', { infer: true });

  configureRealtime(app);
  // SIGTERM closes the sockets (browsers reconnect on their own), then Redis and the database
  app.enableShutdownHooks();
  await app.listen(port);
  startMetricsPush(config.get('METRICS_URL', { infer: true }), 'realtime');

  // Slow-client protection for the HTTP part of the handshake, as in main.ts
  const server = app.getHttpServer() as Server;
  server.requestTimeout = 30_000;
  server.headersTimeout = 15_000;
  server.keepAliveTimeout = 65_000;
  const log = new Logger('Realtime');
  log.log(`Realtime process: ws://localhost:${port}/socket.io (no REST)`);
  if (
    socketsInApi({
      NODE_ENV: config.get('NODE_ENV', { infer: true }),
      REALTIME_IN_API: config.get('REALTIME_IN_API', { infer: true }),
    })
  )
    // Harmless (both reach each other through Redis), but browsers keep connecting to the API
    log.warn(
      'REALTIME_IN_API is on, so the API holds sockets too and nginx / the Vite proxy may still send browsers there; set REALTIME_IN_API=false',
    );
}
await bootstrap();
