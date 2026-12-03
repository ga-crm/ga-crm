import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import type { AiTier } from '../adapters/ai-providers.constants.js';
import { defaultTiers } from './ai-settings.rules.js';
import type { ModelRef } from './ai-settings.rules.js';

export interface StoredSettings {
  enabled: boolean;
  tiers: Record<AiTier, ModelRef>;
  router: ModelRef;
  monthlyTokenLimit: number;
  updatedAt: Date | null;
}

export interface StoredKey {
  provider: string;
  encryptedKey: string;
  last4: string;
  updatedAt: Date;
}

/** The GA's settings, created with the defaults on first read. */
export async function readSettings(
  db: EntityManager,
  tenantId: string,
  lock = false,
): Promise<StoredSettings> {
  const defaults = defaultTiers();
  await db.query(
    `INSERT INTO ai_settings (tenant_id, tiers, router) VALUES ($1, $2, $3)
     ON CONFLICT (tenant_id) DO NOTHING`,
    [tenantId, JSON.stringify(defaults), JSON.stringify(defaults.FAST)],
  );
  const [row] = await rowsOf<
    Omit<StoredSettings, 'monthlyTokenLimit'> & { monthlyTokenLimit: string }
  >(
    db,
    `SELECT enabled, tiers, router, monthly_token_limit AS "monthlyTokenLimit",
            updated_at AS "updatedAt"
       FROM ai_settings WHERE tenant_id = $1 ${lock ? 'FOR UPDATE' : ''}`,
    [tenantId],
  );
  return { ...row, monthlyTokenLimit: Number(row.monthlyTokenLimit) };
}

export async function writeSettings(
  db: EntityManager,
  tenantId: string,
  userId: string,
  settings: Omit<StoredSettings, 'updatedAt'>,
): Promise<void> {
  await db.query(
    `UPDATE ai_settings
        SET enabled = $2, tiers = $3, router = $4, monthly_token_limit = $5,
            updated_by = $6, updated_at = now()
      WHERE tenant_id = $1`,
    [
      tenantId,
      settings.enabled,
      JSON.stringify(settings.tiers),
      JSON.stringify(settings.router),
      settings.monthlyTokenLimit,
      userId,
    ],
  );
}

export function storedKeys(
  db: EntityManager,
  tenantId: string,
  provider?: string,
): Promise<StoredKey[]> {
  return rowsOf<StoredKey>(
    db,
    `SELECT provider, encrypted_key AS "encryptedKey", last4, updated_at AS "updatedAt"
       FROM ai_provider_keys WHERE tenant_id = $1 ${provider ? 'AND provider = $2' : ''}`,
    provider ? [tenantId, provider] : [tenantId],
  );
}

export async function saveKey(
  db: EntityManager,
  key: {
    tenantId: string;
    provider: string;
    encryptedKey: string;
    last4: string;
    userId: string;
  },
): Promise<void> {
  await db.query(
    `INSERT INTO ai_provider_keys (tenant_id, provider, encrypted_key, last4, updated_by)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (tenant_id, provider) DO UPDATE
       SET encrypted_key = EXCLUDED.encrypted_key, last4 = EXCLUDED.last4,
           updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [key.tenantId, key.provider, key.encryptedKey, key.last4, key.userId],
  );
}

export async function deleteKey(
  db: EntityManager,
  tenantId: string,
  provider: string,
): Promise<void> {
  await db.query(
    `DELETE FROM ai_provider_keys WHERE tenant_id = $1 AND provider = $2`,
    [tenantId, provider],
  );
}
