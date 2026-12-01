import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { hasClientBook, Role } from '../../common/rbac.js';
import type { Actor } from '../../common/rbac.js';
import { AccessService } from '../access/access.service.js';
import { readsCrm } from './ai-crm-tools.js';

/** What the assistant may read for one person, as the database will enforce it. */
export interface AiReach {
  leadAll: boolean;
  leadCodes: string[];
  clientAll: boolean;
  clientCodes: string[];
}

const NONE: AiReach = {
  leadAll: false,
  leadCodes: [],
  clientAll: false,
  clientCodes: [],
};

/** A Postgres text[] literal of agent codes (digits only, so no quoting is needed). */
const arrayLiteral = (codes: string[]) =>
  `{${codes.filter((code) => /^[0-9A-Za-z_-]+$/.test(code)).join(',')}}`;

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
      clientAll: clients && actor.roles.includes(Role.GAD),
      clientCodes: clients && actor.agentCode ? [actor.agentCode] : [],
    };
  }

  /** Runs `work` as `crm_ai` for this person; nothing it does can write. */
  async run<T>(
    actor: Actor,
    work: (db: EntityManager) => Promise<T>,
  ): Promise<T> {
    if (!actor.tenantId) throw new Error('AI reads need a tenant');
    const reach = await this.reachOf(actor);
    return this.source.transaction(async (db) => {
      await db.query('SET TRANSACTION READ ONLY');
      await db.query(
        `SELECT set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true),
                set_config('app.ai_lead_all', $3, true), set_config('app.ai_lead_codes', $4, true),
                set_config('app.ai_client_all', $5, true), set_config('app.ai_client_codes', $6, true)`,
        [
          actor.tenantId,
          actor.id,
          reach.leadAll ? '1' : '0',
          arrayLiteral(reach.leadCodes),
          reach.clientAll ? '1' : '0',
          arrayLiteral(reach.clientCodes),
        ],
      );
      await db.query(`SET LOCAL statement_timeout = '5s'`);
      await db.query('SET LOCAL ROLE crm_ai');
      return work(db);
    });
  }

  /** The leads among `ids` the database lets the assistant read for this person. */
  async leads(actor: Actor, ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const rows = await this.run(
      actor,
      (db) =>
        db.query(`SELECT id FROM leads WHERE id = ANY($1::uuid[])`, [
          ids,
        ]) as Promise<{ id: string }[]>,
    );
    return new Set(rows.map((row) => row.id));
  }

  /** The clients among `ids` the database lets the assistant read for this person. */
  async clients(actor: Actor, ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const rows = await this.run(
      actor,
      (db) =>
        db.query(`SELECT id FROM clients WHERE id = ANY($1::uuid[])`, [
          ids,
        ]) as Promise<{ id: string }[]>,
    );
    return new Set(rows.map((row) => row.id));
  }
}
