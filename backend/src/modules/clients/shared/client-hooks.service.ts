import { Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { ClientNamesService } from '../../leads/leads.api.js';
import { UserDepartureService } from '../../users/users.api.js';
import { clientName } from '../lead-link/lead-link.queries.js';
import { ownedClientCounts } from './client-lookups.queries.js';

/**
 * leads (the name of the client a lead became) and users (the clients someone leaving owns) read
 * `clients`, which this module owns, but this module calls them. So each declares what it needs
 * and this registers it at start-up (docs/kien-truc-backend.md, section 6.2).
 */
@Injectable()
export class ClientHooksService implements OnModuleInit {
  constructor(
    private readonly clientNames: ClientNamesService,
    private readonly departure: UserDepartureService,
  ) {}

  onModuleInit(): void {
    this.clientNames.register(clientName);
    this.departure.onOwnedClients(ownedClientCounts);
  }
}
