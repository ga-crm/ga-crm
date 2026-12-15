import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import type { Actor } from '../../../common/rbac.js';
import {
  AccessService,
  hasClientBook,
  runsGa,
} from '../../access/access.api.js';
import { readsCrm } from '../shared/ai.access.js';
import {
  becomeReader,
  readableClientIds,
  readableLeadIds,
} from './ai-context.queries.js';
import type { AiReach } from './ai-context.queries.js';

export type { AiReach } from './ai-context.queries.js';

const NONE: AiReach = {
  leadAll: false,
  leadCodes: [],
  clientAll: false,
  clientCodes: [],
};

/**
 * Slice 7b-5, layer 3: reads for the AI assistant run as `crm_ai` in a read-only transaction,
 * with the asker's tenant, user and reach pinned for row-level security (migration
 * AiReaderRole). `crm_ai` sees only the columns that decide reach, so this answers one question:
 * which of these records may the assistant read for this person?
 */
@Injectable()
export class AiDb {
  constructor(
    @InjectDataSource() private readonly source: DataSource,
    private readonly access: AccessService,
  ) {}

  /** The reach the services use, restated for the database (LEAD-6, CUS-8, decided 27/11/2026). */
  async reachOf(actor: Actor): Promise<AiReach> {
    if (!actor.tenantId || !readsCrm(actor)) return NONE;
    const codes = await this.access.leadAgentCodes(actor);
    const clients = hasClientBook(actor);
    return {
      leadAll: codes === null,
      leadCodes: codes ?? [],
      // Decided 04/12/2026: Admin sees every client as the director does
      clientAll: clients && runsGa(actor),
      // Decided 15/12/2026: a line manager reads the clients of their line too
      clientCodes: clients ? await this.access.lineCodes(actor) : [],
    };
  }

  /** Runs `work` as `crm_ai` for this person; nothing it does can write. */
  async run<T>(
    actor: Actor,
    work: (db: EntityManager) => Promise<T>,
  ): Promise<T> {
    if (!actor.tenantId) throw new Error('AI reads need a tenant');
    const tenantId = actor.tenantId;
    const reach = await this.reachOf(actor);
    return this.source.transaction(async (db) => {
      await becomeReader(db, { tenantId, userId: actor.id }, reach);
      return work(db);
    });
  }

  /** The leads among `ids` the database lets the assistant read for this person. */
  async leads(actor: Actor, ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const rows = await this.run(actor, (db) => readableLeadIds(db, ids));
    return new Set(rows.map((row) => row.id));
  }

  /** The clients among `ids` the database lets the assistant read for this person. */
  async clients(actor: Actor, ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const rows = await this.run(actor, (db) => readableClientIds(db, ids));
    return new Set(rows.map((row) => row.id));
  }
}
