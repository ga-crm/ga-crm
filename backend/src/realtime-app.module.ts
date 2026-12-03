import { Module } from '@nestjs/common';
import { FEATURE_MODULES, INFRASTRUCTURE_MODULES } from './app.features.js';

/**
 * The realtime process (realtime.ts, docs/thiet-ke-he-thong.md sections 2.1 and 9): holds the
 * browsers' sockets. The gateway asks auth (who a socket belongs to, which sessions still hold),
 * presence (online, idle, offline) and chat (who hears typing) through the hooks they register at
 * start-up, and auth in turn reads hooks of platform (the MFA switch). So it loads the same modules
 * as the API and the worker: a hand-picked subset would boot with a hook missing and decide
 * differently from the API without failing. It has none of the API's guards, throttler or health
 * controller, and configureRealtime drops the modules' controllers before any route is mapped: the
 * only things served are `/socket.io` and `GET /health`.
 */
@Module({ imports: [...INFRASTRUCTURE_MODULES, ...FEATURE_MODULES] })
export class RealtimeAppModule {}
