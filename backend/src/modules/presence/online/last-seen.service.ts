import { Injectable } from '@nestjs/common';
import { forbidden } from '../../../common/errors.js';
import type { Actor } from '../../../common/rbac.js';
import { RedisService } from '../../../core/redis/redis.service.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { presenceKeys } from '../shared/presence-bits.rules.js';
import { saveLastSeen, storedLastSeen } from '../../users/users.api.js';

/**
 * K5: when a colleague was last active. Redis holds the working copy (set by each heartbeat and
 * disconnect); PresenceService copies it to users.last_seen_at so it survives Redis.
 */
@Injectable()
export class LastSeenService {
  constructor(
    private readonly redis: RedisService,
    private readonly tenantDb: TenantDb,
  ) {}

  /** K5: copies Redis last-seen times to users.last_seen_at (never moving them back). */
  async flushSeen(tenantId: string, numbers?: number[]): Promise<void> {
    const redis = this.redis.client;
    if (!redis) return;
    const key = presenceKeys(tenantId).seen;
    const pairs: [number, number][] = numbers
      ? (await redis.hmget(key, ...numbers.map(String))).flatMap(
          (value, index) =>
            value ? [[numbers[index], Number(value)] as [number, number]] : [],
        )
      : Object.entries(await redis.hgetall(key)).map(([no, value]) => [
          Number(no),
          Number(value),
        ]);
    if (pairs.length === 0) return;
    await this.tenantDb.run({ tenantId }, (db) =>
      saveLastSeen(db, tenantId, pairs),
    );
  }

  /**
   * K5: when each of these colleagues was last active (epoch ms), from Redis when it has a value,
   * else the copy in PostgreSQL. Users of another GA are simply not found (TEN-7).
   */
  async lastSeen(
    actor: Actor,
    userIds: string[],
  ): Promise<{ items: { id: string; lastSeenAt: number | null }[] }> {
    if (!actor.tenantId) throw forbidden();
    const tenantId = actor.tenantId;
    const rows = await this.tenantDb.run({ tenantId }, (db) =>
      storedLastSeen(db, tenantId, userIds),
    );
    const redis = this.redis.client;
    const live =
      redis && rows.length
        ? await redis.hmget(
            presenceKeys(tenantId).seen,
            ...rows.map((row) => String(row.member_no ?? -1)),
          )
        : [];
    return {
      items: rows.map((row, index) => {
        const stored = row.last_seen_at?.getTime() ?? null;
        const fresh = live[index] ? Number(live[index]) : null;
        return {
          id: row.id,
          lastSeenAt: fresh === null ? stored : Math.max(fresh, stored ?? 0),
        };
      }),
    };
  }
}
