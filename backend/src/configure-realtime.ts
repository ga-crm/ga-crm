import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ModulesContainer } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import { ErrorCode } from './common/errors.js';
import type { Env } from './config/env.validation.js';
import { socketsInApi } from './config/env.validation.js';
import { RedisIoAdapter } from './modules/realtime/gateway/redis-io.adapter.js';

/**
 * Socket.IO of the API process (main.ts). With REALTIME_IN_API on (development and tests by
 * default) the API holds the sockets itself, on the Redis adapter when REDIS_URL is set. Off
 * (production), the realtime process holds them: the gateway's server here binds to no port and
 * only publishes and asks through Redis (RedisIoAdapter `listen: false`), so `/socket.io` on the
 * API answers 404. `inApi` is for tests that boot both processes. Returns whether the API holds
 * the sockets.
 */
export function useApiSockets(
  app: INestApplication,
  inApi?: boolean,
): boolean {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const redisUrl = config.get('REDIS_URL', { infer: true });
  const here =
    inApi ??
    socketsInApi({
      NODE_ENV: config.get('NODE_ENV', { infer: true }),
      REALTIME_IN_API: config.get('REALTIME_IN_API', { infer: true }),
    });
  if (here) {
    // Section 9.1: realtime events cross instances through Redis; without it they stay in this process
    if (redisUrl) app.useWebSocketAdapter(new RedisIoAdapter(app, redisUrl));
    return true;
  }
  // validateEnv refuses REALTIME_IN_API=false without REDIS_URL; this guards `inApi` from a test
  if (!redisUrl)
    throw new Error('Sockets outside the API need REDIS_URL to reach them');
  app.useWebSocketAdapter(
    new RedisIoAdapter(app, redisUrl, { listen: false }),
  );
  return false;
}

/**
 * The realtime process (realtime.ts) and its e2e test: Socket.IO on the Redis adapter, so what the
 * API and the workers publish reaches the sockets held here, and nothing that serves REST. Call
 * before `init` / `listen`. The controllers the loaded modules declare are dropped before Nest maps
 * any route, and the first HTTP middleware answers every request that is not a WebSocket handshake
 * (Socket.IO takes those before Express sees them): `GET /health` for the deploy check, 404 for
 * the rest.
 */
export function configureRealtime(app: INestApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const redisUrl = config.get('REDIS_URL', { infer: true });
  if (!redisUrl)
    throw new Error(
      'REDIS_URL is required: the realtime process hears the API and the workers through Redis',
    );
  // No controller serves here: the modules are loaded for their providers (the socket hooks)
  for (const module of app.get(ModulesContainer).values())
    module.controllers.clear();
  app.use((req: Request, res: Response, _next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'GET' && req.path === '/health') {
      res.json({ status: 'ok' });
      return;
    }
    res.status(404).json({ error: ErrorCode.NotFound });
  });
  app.useWebSocketAdapter(new RedisIoAdapter(app, redisUrl));
}
