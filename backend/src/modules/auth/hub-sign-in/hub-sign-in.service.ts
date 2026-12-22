import { createHash, timingSafeEqual } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { generateToken, sha256 } from '../../../common/crypto.js';
import {
  ApiException,
  ErrorCode,
  forbidden,
  unauthenticated,
} from '../../../common/errors.js';
import type { Actor } from '../../../common/rbac.js';
import type { Env } from '../../../config/env.validation.js';
import { PlatformDb } from '../../../core/tenancy/platform-db.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { findActorRow } from '../sign-in/actor.queries.js';
import { SessionsService } from '../sign-in/sessions.service.js';
import type {
  ExchangeHubCodeDto,
  HubPersonDto,
  StartHubSignInDto,
} from './hub-sign-in.dto.js';
import { gaOf, saveHubCode, spendHubCode } from './hub-sign-in.queries.js';

/** The hub's server exchanges the code at once, so a minute is plenty. */
const CODE_TTL_MS = 60_000;

/**
 * Decided 22/12/2026 (owner): the marketing hub is a project of its own, with its own database, and
 * the CRM only tells it who signed in. The authorization code flow of OAuth 2 with PKCE: the browser
 * carries a code worth nothing without the hub's secret, and the address it returns to comes from
 * our settings, never from the request.
 */
@Injectable()
export class HubSignInService {
  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly tenantDb: TenantDb,
    private readonly platformDb: PlatformDb,
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
  ) {}

  /** The signed-in person agrees to go on to the hub. */
  async start(actor: Actor, dto: StartHubSignInDto): Promise<{ url: string }> {
    const { callback } = this.settings();
    // DLVN staff belong to no GA, and the hub has nothing outside one
    if (!actor.tenantId) throw forbidden();
    const tenantId = actor.tenantId;
    const code = generateToken();
    await this.tenantDb.run({ tenantId }, (db) =>
      saveHubCode(db, {
        tenantId,
        userId: actor.id,
        codeHash: sha256(code),
        codeChallenge: dto.codeChallenge,
        expiresAt: new Date(Date.now() + CODE_TTL_MS),
      }),
    );
    const url = new URL(callback);
    url.searchParams.set('code', code);
    url.searchParams.set('state', dto.state);
    return { url: url.toString() };
  }

  /** The hub's server asks who the code belongs to; `authorization` carries its secret. */
  async exchange(
    authorization: string | undefined,
    dto: ExchangeHubCodeDto,
  ): Promise<HubPersonDto> {
    const { secret } = this.settings();
    if (!sameText(authorization ?? '', `Bearer ${secret}`))
      throw unauthenticated();
    // Refusals are thrown after the commit, so a code tried once stays spent
    const person = await this.platformDb.run('hub-sign-in', async (db) => {
      const spent = await spendHubCode(db, sha256(dto.code));
      if (!spent || !sameText(challengeOf(dto.codeVerifier), spent.codeChallenge))
        return null;
      // The account as it is now: disabled, or its GA suspended, a moment ago is refused
      const row = await findActorRow(db, spent.userId);
      const actor = row && this.sessions.actorOf(row);
      if (!actor?.tenantId) return null;
      await this.audit.record(
        {
          tenantId: actor.tenantId,
          userId: actor.id,
          action: AuditAction.Login,
          entity: 'hub',
          entityId: actor.id,
        },
        db,
      );
      return {
        id: actor.id,
        name: actor.name,
        roles: actor.roles,
        agentCode: actor.agentCode ?? null,
        ga: await gaOf(db, actor.tenantId),
      };
    });
    if (!person)
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.HubCodeInvalid);
    return person;
  }

  private settings(): { callback: string; secret: string } {
    const callback = this.config.get('HUB_CALLBACK_URL', { infer: true });
    const secret = this.config.get('HUB_CLIENT_SECRET', { infer: true });
    if (!callback || !secret)
      throw new ApiException(
        HttpStatus.SERVICE_UNAVAILABLE,
        ErrorCode.HubNotReady,
      );
    return { callback, secret };
  }
}

const challengeOf = (verifier: string): string =>
  createHash('sha256').update(verifier).digest('base64url');

/** Compares hashes, so neither the time nor the length tells anything. */
const sameText = (a: string, b: string): boolean =>
  timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)));
