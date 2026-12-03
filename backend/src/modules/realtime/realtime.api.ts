/**
 * The face of the realtime module (docs/kien-truc-backend.md, section 6.1): what other modules may
 * use. Import from here, never from a file inside the module.
 */
export {
  HandshakeError,
  SocketHooksService,
} from './gateway/socket-hooks.service.js';
export type {
  SessionCheck,
  SocketAuthenticator,
  SocketIdentity,
  SocketPresence,
  TypingAudience,
} from './gateway/socket-hooks.service.js';
export {
  DASHBOARD_THROTTLE_MS,
  RealtimeService,
} from './publisher/realtime.service.js';
export { RedisPublisher } from './publisher/redis-publisher.adapter.js';
export { RealtimeEvent } from './shared/realtime-events.constants.js';
