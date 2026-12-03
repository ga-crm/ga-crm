import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';

/** LEAD-32: the name of a client of the GA; nothing when there is no such client. */
export type ClientNameReader = (
  db: EntityManager,
  scope: Scope,
  clientId: string,
) => Promise<{ name: string }[]>;

/**
 * The lead page names the client a lead became. `clients` belongs to the clients module, which
 * depends on this one, so this module declares what it needs and clients registers it at start-up
 * (docs/kien-truc-backend.md, section 6.2).
 */
@Injectable()
export class ClientNamesService {
  private reader?: ClientNameReader;

  register(reader: ClientNameReader): void {
    this.reader = reader;
  }

  nameOf(db: EntityManager, scope: Scope, clientId: string) {
    if (!this.reader)
      throw new Error(
        'Nothing has registered the client names (clients module)',
      );
    return this.reader(db, scope, clientId);
  }
}
