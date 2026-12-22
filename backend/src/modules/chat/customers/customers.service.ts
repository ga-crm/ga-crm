import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { notFound } from '../../../common/errors.js';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { ClientTagService } from '../../clients/clients.api.js';
import { LeadTagService } from '../../leads/leads.api.js';
import { chatScope } from '../shared/chat.access.js';
import {
  sameCustomer,
  stillNamed,
  uniqueCustomers,
} from '../shared/chat-customers.rules.js';
import type {
  CustomerRef,
  TaggedCustomer,
} from '../shared/chat-customers.rules.js';

/** How many of each kind a search offers. */
const SHOWN = 4;

/**
 * Decided 22/12/2026 (owner): customers tagged in messages. The message keeps the kind, id and
 * name; everything else on the card is read for the person looking, so a phone never reaches a
 * member who may not see it (PDP-3).
 */
@Injectable()
export class ChatCustomersService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly leads: LeadTagService,
    private readonly clients: ClientTagService,
  ) {}

  search(actor: Actor, q: string) {
    return this.tenantDb.run(chatScope(actor), async (db) => ({
      items: [
        ...(await this.clients.search(actor, q, SHOWN, db)),
        ...(await this.leads.search(actor, q, SHOWN, db)),
      ],
    }));
  }

  cards(actor: Actor, wanted: { leads: string[]; clients: string[] }) {
    return this.tenantDb.run(chatScope(actor), async (db) => ({
      items: await this.read(actor, wanted, db),
    }));
  }

  /**
   * The customers a message of `actor` tags: those they see and still name in the text. One they
   * do not see looks missing (TEN-3), unless the message being edited already had it (`kept`).
   */
  async tagged(
    actor: Actor,
    refs: readonly CustomerRef[],
    body: string,
    db: EntityManager,
    kept: readonly TaggedCustomer[] = [],
  ): Promise<TaggedCustomer[]> {
    const wanted = uniqueCustomers(refs);
    const added = wanted.filter(
      (ref) => !kept.some((customer) => sameCustomer(customer, ref)),
    );
    const idsOf = (kind: CustomerRef['kind']) =>
      added.filter((ref) => ref.kind === kind).map((ref) => ref.id);
    const seen: TaggedCustomer[] = (
      await this.read(
        actor,
        { leads: idsOf('LEAD'), clients: idsOf('CLIENT') },
        db,
      )
    ).map(({ kind, id, name }) => ({ kind, id, name }));
    if (seen.length !== added.length) throw notFound();
    const known = [...kept, ...seen];
    return stillNamed(
      body,
      wanted.flatMap(
        (ref) => known.find((customer) => sameCustomer(customer, ref)) ?? [],
      ),
    );
  }

  private async read(
    actor: Actor,
    wanted: { leads: string[]; clients: string[] },
    db: EntityManager,
  ) {
    return [
      ...(await this.leads.byIds(actor, wanted.leads, db)),
      ...(await this.clients.byIds(actor, wanted.clients, db)),
    ];
  }
}
