import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import type { AddActivityDto, AddNoteDto } from '../../leads/leads.api.js';
import { TeamActivityService } from '../../notifications/notifications.api.js';
import { ClientAccess } from '../shared/client.access.js';
import { saveInteraction } from './care.queries.js';

/** NOTE-1, NOTE-2, NOTE-5: notes and recorded contacts on a client. */
@Injectable()
export class ClientNotesService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly access: ClientAccess,
    private readonly audit: AuditService,
    private readonly team: TeamActivityService,
  ) {}

  private async addInteraction(
    actor: Actor,
    clientId: string,
    entry: { type: string; note: string; outcome?: string; occurredAt?: Date },
  ): Promise<{ id: string }> {
    const scope = this.access.scopeOf(actor);
    const now = new Date();
    const occurredAt = entry.occurredAt ?? now;
    // NOTE-2: a contact may be recorded late, never ahead of time
    if (occurredAt.getTime() > now.getTime() + 60_000)
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput);
    return this.tenantDb.run(scope, async (db) => {
      const client = await this.access.ownedClient(actor, clientId, db); // NOTE-5
      const created = await saveInteraction(db, {
        tenantId: scope.tenantId,
        clientId,
        agentCode: actor.agentCode ?? client.ownerAgentCodes[0] ?? null,
        type: entry.type,
        note: entry.note,
        outcome: entry.outcome ?? null,
        occurredAt,
        source: 'APP',
        createdBy: actor.id,
        createdAt: now,
      });
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Create,
          entity: 'client_note',
          entityId: created.id,
          meta: { clientId, type: entry.type },
        },
        db,
      );
      // Decided 22/12/2026 (owner): a contact (not a note) reaches the managers above, the GA
      // director and Admin; the notice never carries what was written (NTF-4)
      if (entry.type !== 'NOTE')
        await this.team.tell(actor, { kind: 'CLIENT_CONTACT' }, clientId, db);
      return { id: created.id };
    });
  }

  addNote(actor: Actor, clientId: string, dto: AddNoteDto) {
    return this.addInteraction(actor, clientId, {
      type: 'NOTE',
      note: dto.body,
    });
  }

  addActivity(actor: Actor, clientId: string, dto: AddActivityDto) {
    return this.addInteraction(actor, clientId, dto);
  }
}
