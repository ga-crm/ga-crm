import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import { RealtimeService } from '../publisher/realtime.service.js';
import {
  HEARTBEAT,
  RealtimeEvent,
  tenantRoom,
  TYPING,
  userRoom,
} from '../shared/realtime-events.constants.js';
import type {
  HeartbeatPayload,
  RealtimeServer,
  TypingPayload,
  RealtimeSocket,
} from '../shared/realtime.types.js';
import { SocketHooksService } from './socket-hooks.service.js';

/** Heartbeats closer than this are dropped, unless the person went idle or came back. */
const MIN_BEAT_MS = 10_000;
/** Typing events closer than this are dropped; browsers send one every 3 seconds. */
const MIN_TYPING_MS = 2_000;

/**
 * Section 9: one WebSocket per tab, on the app's own origin and path `/socket.io`, so the session
 * cookie goes with it as for REST. The realtime process serves it (realtime.ts); the API does too
 * while REALTIME_IN_API is on (configure-realtime.ts). WebSocket transport only: long-polling
 * would need sticky sessions across instances (docs/thiet-ke-he-thong.md section 9.1).
 */
@WebSocketGateway({
  path: '/socket.io',
  transports: ['websocket'],
  serveClient: false,
  // Browsers send nothing yet; keep frames small
  maxHttpBufferSize: 16 * 1024,
})
export class RealtimeGateway
  implements
    OnGatewayInit<RealtimeServer>,
    OnGatewayConnection<RealtimeSocket>,
    OnGatewayDisconnect<RealtimeSocket>
{
  private readonly logger = new Logger(RealtimeGateway.name);

  constructor(
    private readonly realtime: RealtimeService,
    private readonly hooks: SocketHooksService,
  ) {}

  afterInit(server: RealtimeServer): void {
    server.use((socket, next) => {
      this.admit(socket).then(
        () => next(),
        (error: unknown) =>
          next(error instanceof Error ? error : new Error(String(error))),
      );
    });
    this.realtime.attach(server);
  }

  async handleConnection(socket: RealtimeSocket): Promise<void> {
    const { userId, tenantId, memberNo } = socket.data;
    await socket.join(
      tenantId ? [userRoom(userId), tenantRoom(tenantId)] : [userRoom(userId)],
    );
    if (!tenantId || memberNo === undefined) return;
    // Online at once for everyone in the GA, not at the next round
    socket.data.beatAt = Date.now();
    socket.data.active = true;
    const presence = this.hooks.presenceOf();
    if (!presence) return;
    await presence.heartbeat(tenantId, memberNo, true);
    await presence.publish(tenantId);
  }

  handleDisconnect(socket: RealtimeSocket): void {
    const { userId, tenantId, memberNo } = socket.data;
    const presence = this.hooks.presenceOf();
    if (!tenantId || memberNo === undefined || !presence) return;
    presence
      .disconnected(tenantId, userId, memberNo)
      .catch((error: unknown) =>
        this.logger.warn(`Presence update failed: ${String(error)}`),
      );
  }

  /** Every 30 seconds from each tab; `active` says whether the person used it in the last 5 minutes. */
  @SubscribeMessage(HEARTBEAT)
  async heartbeat(
    @ConnectedSocket() socket: RealtimeSocket,
    @MessageBody() body: HeartbeatPayload,
  ): Promise<void> {
    const { tenantId, memberNo, beatAt = 0, active: wasActive } = socket.data;
    if (!tenantId || memberNo === undefined) return;
    const active = body?.active === true;
    const now = Date.now();
    const changed = active !== wasActive;
    if (!changed && now - beatAt < MIN_BEAT_MS) return;
    socket.data.beatAt = now;
    socket.data.active = active;
    const presence = this.hooks.presenceOf();
    if (!presence) return;
    await presence.heartbeat(tenantId, memberNo, active, now);
    // Going idle or coming back shows at once; otherwise the round picks it up
    if (changed) await presence.publish(tenantId, now);
  }

  /** C2: tells the other members of a conversation that this person is typing. Not stored. */
  @SubscribeMessage(TYPING)
  async typing(
    @ConnectedSocket() socket: RealtimeSocket,
    @MessageBody() body: TypingPayload,
  ): Promise<void> {
    const { tenantId, userId, typedAt = 0 } = socket.data;
    const conversationId = body?.conversationId;
    if (!tenantId || typeof conversationId !== 'string') return;
    const now = Date.now();
    if (now - typedAt < MIN_TYPING_MS) return;
    socket.data.typedAt = now;
    // Only a member is heard, and only by the other members (TEN-7: ids are checked under RLS)
    const others = await this.hooks.typingTargets(
      tenantId,
      conversationId,
      userId,
    );
    this.realtime.toUsers(others, RealtimeEvent.ChatTyping, {
      conversationId,
      userId,
    });
  }

  /**
   * USER-18 and section 9.2: the session cookie decides who the socket belongs to, exactly as for
   * REST; the auth module checks the origin and the session (SocketHooksService.onHandshake).
   */
  private async admit(socket: RealtimeSocket): Promise<void> {
    socket.data = await this.hooks.admit(socket.handshake.headers);
    this.logger.debug(`Socket for user ${socket.data.userId}`);
  }
}
