import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EntityManager } from 'typeorm';
import {
  ApiException,
  ErrorCode,
  forbidden,
  notFound,
} from '../../../common/errors.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import type { Env } from '../../../config/env.validation.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import {
  AiProviderClient,
  AiProviderFailure,
} from '../adapters/ai-provider.adapter.js';
import {
  AI_PROVIDERS,
  AI_TIERS,
  providerOf,
} from '../adapters/ai-providers.constants.js';
import { decryptKey, encryptKey } from './ai-key-crypto.util.js';
import {
  deleteKey,
  readSettings,
  saveKey,
  storedKeys,
} from './ai-settings.queries.js';
import type { KeySource } from './ai-settings.rules.js';

/** Development and tests only; production refuses to start without AI_KEYS_SECRET. */
const DEV_SECRET = 'ga-crm-development-ai-keys-secret-not-for-production';

const FAILURE_STATUS: Record<AiProviderFailure['code'], number> = {
  ai_key_invalid: HttpStatus.BAD_REQUEST,
  ai_model_unavailable: HttpStatus.BAD_REQUEST,
  ai_rate_limited: HttpStatus.TOO_MANY_REQUESTS,
  ai_provider_error: HttpStatus.BAD_GATEWAY,
};

/**
 * AI-15 to AI-17: the GA's provider keys. Stored encrypted and write-only; a call gets the GA's
 * own key, else the platform's. Checking a key and listing models call the provider outside any
 * transaction, so a slow provider holds no connection.
 */
@Injectable()
export class AiKeysService {
  private readonly logger = new Logger(AiKeysService.name);
  private readonly secret: string;

  constructor(
    private readonly tenantDb: TenantDb,
    private readonly audit: AuditService,
    private readonly client: AiProviderClient,
    private readonly config: ConfigService<Env, true>,
  ) {
    const configured = this.config.get('AI_KEYS_SECRET', { infer: true });
    if (!configured)
      this.logger.warn(
        'AI_KEYS_SECRET is not set; using the development secret.',
      );
    this.secret = configured ?? DEV_SECRET;
  }

  private scopeOf(actor: Actor): Scope {
    if (!actor.tenantId) throw forbidden();
    return { tenantId: actor.tenantId };
  }

  private provider(id: string) {
    const entry = providerOf(id);
    if (!entry) throw notFound();
    return entry;
  }

  private platformKey(id: string): string | null {
    const entry = providerOf(id);
    return (
      (entry && this.config.get(entry.platformKeyEnv, { infer: true })) || null
    );
  }

  private open(scope: Scope, provider: string, stored: string): string | null {
    return decryptKey(this.secret, `${scope.tenantId}:${provider}`, stored);
  }

  /**
   * AI-15: the key a call uses: the GA's own, else the platform's, else none. Other capabilities
   * call this; the key never leaves the server.
   */
  async resolveKey(
    scope: Scope,
    provider: string,
    outer?: EntityManager,
  ): Promise<{ key: string; source: Exclude<KeySource, null> } | null> {
    const [stored] = await this.tenantDb.run(
      scope,
      (db) => storedKeys(db, scope.tenantId, provider),
      outer,
    );
    const own = stored ? this.open(scope, provider, stored.encryptedKey) : null;
    if (own) return { key: own, source: 'GA' };
    const platform = this.platformKey(provider);
    return platform ? { key: platform, source: 'PLATFORM' } : null;
  }

  /** AI-15: each provider's key state for the settings screen; never the key itself. */
  async providers(db: EntityManager, scope: Scope) {
    const stored = await storedKeys(db, scope.tenantId);
    return AI_PROVIDERS.map((entry) => {
      const key = stored.find((item) => item.provider === entry.id);
      const readable = key
        ? this.open(scope, entry.id, key.encryptedKey) !== null
        : false;
      const platform = this.platformKey(entry.id) !== null;
      const keySource: KeySource = readable
        ? 'GA'
        : platform
          ? 'PLATFORM'
          : null;
      return {
        provider: entry.id,
        label: entry.label,
        ready: keySource !== null,
        keySource,
        last4: key?.last4 ?? null,
        keyUpdatedAt: key?.updatedAt ?? null,
        keyUnreadable: !!key && !readable,
        suggested: entry.suggested,
      };
    });
  }

  /** AI-15: write-only; the audit names the provider and the last 4 characters, never the key. */
  async saveKey(actor: Actor, provider: string, apiKey: string) {
    const scope = this.scopeOf(actor);
    this.provider(provider);
    const last4 = apiKey.slice(-4);
    await this.tenantDb.run(scope, async (db) => {
      await saveKey(db, {
        tenantId: scope.tenantId,
        provider,
        encryptedKey: encryptKey(
          this.secret,
          `${scope.tenantId}:${provider}`,
          apiKey,
        ),
        last4,
        userId: actor.id,
      });
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'ai_key',
          entityId: provider,
          meta: { provider, last4 },
        },
        db,
      );
    });
    return { ok: true, last4 };
  }

  async deleteKey(actor: Actor, provider: string): Promise<void> {
    const scope = this.scopeOf(actor);
    this.provider(provider);
    await this.tenantDb.run(scope, async (db) => {
      await deleteKey(db, scope.tenantId, provider);
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Delete,
          entity: 'ai_key',
          entityId: provider,
          meta: { provider },
        },
        db,
      );
    });
  }

  private async keyOrFail(actor: Actor, provider: string) {
    const scope = this.scopeOf(actor);
    this.provider(provider);
    const resolved = await this.resolveKey(scope, provider);
    if (!resolved)
      throw new ApiException(
        HttpStatus.SERVICE_UNAVAILABLE,
        ErrorCode.AiProviderMissing,
      );
    return { scope, key: resolved.key };
  }

  private fail(provider: string, error: unknown): never {
    if (error instanceof AiProviderFailure) {
      // The HTTP status tells a bad key (401) from an empty balance (400, 402) in the logs
      this.logger.warn(
        `AI provider ${provider} check failed: ${error.code} (HTTP ${error.status ?? 'none'})`,
      );
      throw new ApiException(FAILURE_STATUS[error.code], error.code);
    }
    throw error;
  }

  /** AI-17: the provider's chat models, read live. */
  async models(actor: Actor, provider: string) {
    const { key } = await this.keyOrFail(actor, provider);
    try {
      return { items: await this.client.listModels(provider, key) };
    } catch (error) {
      this.fail(provider, error);
    }
  }

  /** AI-16: a 5-token request on the model the GA uses with this provider, or its suggestion. */
  async test(actor: Actor, provider: string) {
    const { scope, key } = await this.keyOrFail(actor, provider);
    const settings = await this.tenantDb.run(scope, (db) =>
      readSettings(db, scope.tenantId),
    );
    const model =
      AI_TIERS.map((tier) => settings.tiers?.[tier]).find(
        (ref) => ref?.provider === provider,
      )?.model ?? this.provider(provider).suggested.FAST;
    try {
      await this.client.ping(provider, key, model);
    } catch (error) {
      this.fail(provider, error);
    }
    return { ok: true, model };
  }
}
