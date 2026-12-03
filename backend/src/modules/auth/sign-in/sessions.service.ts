import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EntityManager } from 'typeorm';
import { generateToken, sha256 } from '../../../common/crypto.js';
import { DEFAULT_APPEARANCE, Role } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import type { Env } from '../../../config/env.validation.js';
import { PlatformDb } from '../../../core/tenancy/platform-db.js';
import {
  DEFAULT_GRANTS,
  resolvePermissions,
  resolveReach,
} from '../../access/access.api.js';
import { TenantStatus, actorTenant } from '../../tenants/tenants.api.js';
import { UserStatus } from '../../users/users.api.js';
import type { AccountRow } from '../../users/users.api.js';
import { findActorRow, findSession } from './actor.queries.js';
import type { ActorRow } from './actor.queries.js';
import { MfaSwitchService } from './mfa-switch.service.js';
import {
  insertSession,
  pruneSessions,
  renewSession,
  validTokenHashes,
} from './sessions.queries.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const RENEW_AFTER_MS = DAY_MS;
const MAX_SESSIONS_PER_USER = 10;

export interface SessionResult {
  actor: Actor;
  token: string;
  /** USER-16: the session waits for the MFA code. */
  mfaPending?: boolean;
}

/** USER-16: MFA is mandatory for these roles. */
const MFA_ROLES: readonly string[] = [Role.GAD, Role.Admin, Role.PlatformAdmin];

/**
 * USER-17: sessions. Every way of signing in (password, invitation, password change, the dev
 * switcher) opens one here, and every request is checked here.
 */
@Injectable()
export class SessionsService {
  constructor(
    private readonly platformDb: PlatformDb,
    private readonly config: ConfigService<Env, true>,
    private readonly mfaSwitch: MfaSwitchService,
  ) {}

  get sessionTtlMs(): number {
    return this.config.get('SESSION_TTL_DAYS', { infer: true }) * DAY_MS;
  }

  private get sessionMaxMs(): number {
    return this.config.get('SESSION_MAX_DAYS', { infer: true }) * DAY_MS;
  }

  /**
   * Section 2.5 steps 1-2 and USER-17: the session is checked and the Actor rebuilt from the database
   * on every request, so disabling a user, suspending a tenant or editing grants applies at once.
   * One query does it (session, user, tenant, settings): actor.queries.ts, a named cross-reader
   * (docs/kien-truc-backend.md, section 6.3).
   */
  async authenticate(token: string | undefined): Promise<{
    actor: Actor;
    renewed: boolean;
    /** USER-16: the code is still to come, or MFA must be set up first. */
    mfa: 'pending' | 'setup' | null;
  } | null> {
    if (!token) return null;
    return this.platformDb.run('session', async (db) => {
      const row = await findSession(db, sha256(token));
      if (!row) return null;
      const actor = this.actorOf(row);
      if (!actor) return null;

      const now = Date.now();
      const expiresAt = Math.min(
        now + this.sessionTtlMs,
        row.absolute_expires_at.getTime(),
      );
      const renewed = expiresAt - row.expires_at.getTime() >= RENEW_AFTER_MS;
      if (renewed) await renewSession(db, row.session_id, new Date(expiresAt));

      const mfa = row.mfa_pending
        ? 'pending'
        : actor.mfa?.required && !actor.mfa.enabled
          ? 'setup'
          : null;
      return { actor, renewed, mfa };
    });
  }

  async loadActor(userId: string): Promise<Actor | null> {
    const row = await this.platformDb.run('session', (db) =>
      findActorRow(db, userId),
    );
    return row ? this.actorOf(row) : null;
  }

  /**
   * Signing in (USER-16): completes the account (users, read with its password hash) with its
   * GA's status, grants and security settings (tenants) and the platform's MFA switch (platform,
   * through MfaSwitchService), read on `db`. The switch is read only when it can change whether
   * MFA is required.
   */
  async actorRowOf<T extends AccountRow>(
    db: EntityManager,
    account: T | undefined,
  ): Promise<(T & ActorRow) | undefined> {
    if (!account) return undefined;
    const tenant = account.tenant_id
      ? await actorTenant(db, account.tenant_id)
      : undefined;
    const security = tenant?.security ?? null;
    return {
      ...account,
      tenant_status: tenant?.status ?? null,
      grants: tenant?.grants ?? null,
      security,
      mfa_enforced: this.mfaMayBeRequired(account.roles, security)
        ? await this.mfaSwitch.enforced(db)
        : null,
    };
  }

  /** USER-17: which of these sessions still hold, for the realtime sweep. */
  async validTokens(tokenHashes: string[]): Promise<Set<string>> {
    const rows = await this.platformDb.run('session', (db) =>
      validTokenHashes(db, tokenHashes),
    );
    return new Set(rows.map((row) => row.token_hash));
  }

  /**
   * USER-16: mandatory for privileged roles, or for everyone when the GA says so, unless MFA_ENFORCE
   * is off. The platform's switch can still turn it off (actorOf).
   */
  private mfaMayBeRequired(
    roles: readonly string[],
    security: { mfaForAll?: boolean } | null,
  ): boolean {
    return (
      this.config.get('MFA_ENFORCE', { infer: true }) !== 'false' &&
      (!!security?.mfaForAll || roles.some((role) => MFA_ROLES.includes(role)))
    );
  }

  /** Null when the account may not act: not ACTIVE, or its tenant is gone or suspended (TENANT-3). */
  actorOf(row: ActorRow): Actor | null {
    if (row.status !== UserStatus.Active) return null;
    if (row.tenant_id && row.tenant_status !== TenantStatus.Active) return null;
    const grants = row.tenant_id
      ? (row.grants ?? DEFAULT_GRANTS)
      : DEFAULT_GRANTS;
    const roles = row.roles as Role[];
    return {
      // USER-16: mandatory for privileged roles, or for everyone when the GA says so. The
      // Platform Admin can stop forcing it for all GAs (decisions.md, 20/11/2026); whoever has
      // MFA on is still asked for the code.
      mfa: {
        enabled: row.mfa_enabled,
        required:
          this.mfaMayBeRequired(roles, row.security) &&
          row.mfa_enforced !== false,
      },
      id: row.id,
      email: row.email,
      name: row.name,
      tenantId: row.tenant_id,
      roles,
      agentCode: row.agent_code ?? undefined,
      memberNo: row.member_no ?? undefined,
      permissions: resolvePermissions(roles, grants),
      reach: resolveReach(roles),
      appearance: { ...DEFAULT_APPEARANCE, ...row.appearance },
    };
  }

  async createSession(
    user: { id: string; tenant_id: string | null },
    db: EntityManager,
    mfaPending = false,
  ): Promise<string> {
    const token = generateToken();
    await insertSession(db, {
      userId: user.id,
      tenantId: user.tenant_id,
      tokenHash: sha256(token),
      expiresAt: new Date(Date.now() + this.sessionTtlMs),
      absoluteExpiresAt: new Date(Date.now() + this.sessionMaxMs),
      mfaPending,
    });
    return token;
  }

  /** Repeated sign-ins cannot grow the sessions table without limit: the oldest ones end. */
  async pruneSessions(userId: string, db: EntityManager): Promise<void> {
    await pruneSessions(db, userId, MAX_SESSIONS_PER_USER);
  }
}
