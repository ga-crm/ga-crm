import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { EntityManager, QueryDeepPartialEntity } from 'typeorm';
import { getRequestContext } from '../../../common/request-context.js';
import { afterCommit } from '../../../core/persistence/after-commit.js';
import { RealtimeService } from '../../realtime/realtime.api.js';
import { AuditAction, AuditEvent } from '../shared/audit.entities.js';
import { insertEvent, setChainHead, takeChain } from './audit-log.queries.js';

export { AuditAction };

export interface AuditInput {
  tenantId?: string | null;
  userId?: string | null;
  action: AuditAction;
  entity: string;
  entityId?: string;
  meta?: Record<string, unknown>;
}

/** Changes the home charts count: once audited and committed, the GA's charts are refreshed. */
const DASHBOARD_ENTITIES = new Set([
  'lead',
  'lead_contact',
  'import',
  'agent',
  'lead_option',
]);

/** AUD-1..AUD-4: writing the audit trail, in the caller's transaction. */
@Injectable()
export class AuditService {
  constructor(private readonly realtime: RealtimeService) {}

  /**
   * AUD-3: written in the caller's transaction, so the event commits together with the change.
   * AUD-1: hash = SHA-256 of the event + the previous hash of its tenant. Taking the chain row
   * locks it until the transaction ends, so writers of one tenant queue instead of conflicting.
   */
  async record(input: AuditInput, db: EntityManager): Promise<void> {
    const context = getRequestContext();
    const tenantId = input.tenantId ?? null;
    const at = new Date();
    const prevHash = await takeChain(db, tenantId ?? 'platform');
    const body = {
      tenantId,
      userId: input.userId ?? null,
      action: input.action,
      entity: input.entity,
      entityId: input.entityId ?? null,
      meta: input.meta ?? null,
      ip: context?.ip ?? null,
      userAgent: context?.userAgent ?? null,
      at,
      prevHash,
    };
    const hash = createHash('sha256')
      .update(JSON.stringify(body))
      .digest('hex');
    // meta is plain JSON; TypeORM's deep-partial type cannot express `unknown` values
    await insertEvent(db, {
      ...body,
      hash,
    } as QueryDeepPartialEntity<AuditEvent>);
    await setChainHead(db, tenantId ?? 'platform', hash);
    if (tenantId && DASHBOARD_ENTITIES.has(input.entity))
      afterCommit(db, () => this.realtime.touchDashboard(tenantId));
  }
}
