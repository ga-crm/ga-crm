import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode, notFound } from '../../../common/errors.js';
import { normalizeName } from '../../../common/normalize.js';
import { isId } from '../../../common/pagination.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { LeadCreateService, LeadDetailService } from '../../leads/leads.api.js';
import { onPolicy } from '../care/coverage.rules.js';
import { ClientAccess } from '../shared/client.access.js';
import type { FamilyLink } from '../shared/client.entities.js';
import { policiesNaming, visiblePolicies } from '../shared/client.queries.js';
import type {
  FamilyInputDto,
  FamilyLeadDto,
  FamilyUpdateDto,
} from './family.dto.js';
import {
  clientLink,
  countNamedClients,
  countSeenRelated,
  deleteFamilyLink,
  lockPairLink,
  saveFamilyLink,
  updateFamilyLink,
} from './family.queries.js';
import { inverseRelation } from './family.rules.js';

/** FAM-2 to FAM-8: the family of a client, as the people who look after it record it. */
@Injectable()
export class ClientFamilyService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly access: ClientAccess,
    private readonly leadDetails: LeadDetailService,
    private readonly leadCreation: LeadCreateService,
    private readonly audit: AuditService,
  ) {}

  /** FAM-3: a client in scope, or someone on one of this client's policies the person sees. */
  private async assertRelatable(
    actor: Actor,
    clientId: string,
    related: string,
    db: EntityManager,
  ) {
    if (related === clientId)
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.SameClient);
    const scope = this.access.scopeOf(actor);
    const reach = await this.access.reach(actor, db);
    const visible = await countSeenRelated(db, scope, reach, related);
    if (visible) return;
    const shared = (
      await visiblePolicies(db, scope, reach, policiesNaming([clientId]))
    ).some(
      (policy) =>
        onPolicy(policy, clientId) &&
        (onPolicy(policy, related) ||
          policy.products.some(
            (product) => product.insuredClientId === related,
          )),
    );
    if (!shared) throw notFound();
  }

  /**
   * FAM-4: a relative entered by name who is in fact a client is refused. A name alone is common,
   * so it takes a client on this client's policies with that name, or a client in scope with that
   * name and the full birth date given.
   */
  private async assertNotClient(
    actor: Actor,
    clientId: string,
    dto: FamilyInputDto,
    db: EntityManager,
  ) {
    const scope = this.access.scopeOf(actor);
    const reach = await this.access.reach(actor, db);
    const policies = await visiblePolicies(
      db,
      scope,
      reach,
      policiesNaming([clientId]),
    );
    const onPolicies = new Set(
      policies.flatMap((policy) => [
        ...policy.clients.map((link) => link.clientId),
        ...policy.products.flatMap((product) => product.insuredClientId ?? []),
      ]),
    );
    onPolicies.delete(clientId);
    const pad = (value: number) => String(value).padStart(2, '0');
    const dob =
      dto.birthYear && dto.birthMonth && dto.birthDay
        ? `${dto.birthYear}-${pad(dto.birthMonth)}-${pad(dto.birthDay)}`
        : null;
    const match = await countNamedClients(db, scope, reach, {
      nameNorm: normalizeName(dto.fullName!),
      clientId,
      onPolicies: [...onPolicies],
      dob,
    });
    if (match)
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.AlreadyClient);
  }

  /** FAM-2 to FAM-4 + FAM-8 */
  async addFamily(
    actor: Actor,
    clientId: string,
    dto: FamilyInputDto,
  ): Promise<{ id: string }> {
    const scope = this.access.scopeOf(actor);
    // A relation names a client or a relative, never both
    if (!dto.relatedClientId === !dto.fullName)
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput);
    return this.tenantDb.run(scope, async (db) => {
      await this.access.ownedClient(actor, clientId, db);
      if (dto.relatedClientId)
        await this.assertRelatable(actor, clientId, dto.relatedClientId, db);
      else await this.assertNotClient(actor, clientId, dto, db);

      const existing = dto.relatedClientId
        ? await lockPairLink(db, scope, clientId, dto.relatedClientId)
        : null;
      let id: string;
      if (existing) {
        // FAM-2: one record per pair; recorded from the other side, the relation is stored inverted
        await updateFamilyLink(
          db,
          { id: existing.id },
          {
            relation:
              existing.clientId === clientId
                ? dto.relation
                : inverseRelation(dto.relation),
            ...(dto.note !== undefined && { note: dto.note || null }),
          },
        );
        id = existing.id;
      } else {
        const created = await saveFamilyLink(db, {
          tenantId: scope.tenantId,
          clientId,
          relation: dto.relation,
          ...(dto.relatedClientId
            ? { relatedClientId: dto.relatedClientId }
            : {
                fullName: dto.fullName,
                gender: dto.gender ?? null,
                birthDay: dto.birthDay ?? null,
                birthMonth: dto.birthMonth ?? null,
                birthYear: dto.birthYear ?? null,
              }),
          note: dto.note || null,
          createdBy: actor.id,
        });
        id = created.id;
      }
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: existing ? AuditAction.Update : AuditAction.Create,
          entity: 'family_link',
          entityId: id,
          meta: {
            clientId,
            relation: dto.relation,
            ...(dto.relatedClientId && {
              relatedClientId: dto.relatedClientId,
            }),
          },
        },
        db,
      );
      return { id };
    });
  }

  /** A relation the client is on either side of, or 404. */
  private async linkOf(
    scope: Scope,
    clientId: string,
    id: string,
    db: EntityManager,
  ): Promise<FamilyLink> {
    if (!isId(id)) throw notFound();
    const link = await clientLink(db, scope, clientId, id);
    if (!link) throw notFound();
    return link;
  }

  /** FAM-2 + FAM-4 + FAM-8 */
  async updateFamily(
    actor: Actor,
    clientId: string,
    id: string,
    dto: FamilyUpdateDto,
  ): Promise<void> {
    const scope = this.access.scopeOf(actor);
    await this.tenantDb.run(scope, async (db) => {
      await this.access.ownedClient(actor, clientId, db);
      const link = await this.linkOf(scope, clientId, id, db);
      const patch: Partial<FamilyLink> = {};
      if (dto.relation)
        patch.relation =
          link.clientId === clientId
            ? dto.relation
            : inverseRelation(dto.relation);
      if (dto.note !== undefined) patch.note = dto.note || null;
      // FAM-4: the personal fields belong to a relative who is not a client
      if (!link.relatedClientId) {
        if (dto.fullName) patch.fullName = dto.fullName;
        for (const field of [
          'gender',
          'birthDay',
          'birthMonth',
          'birthYear',
        ] as const)
          if (dto[field] !== undefined)
            Object.assign(patch, { [field]: dto[field] ?? null });
      }
      if (Object.keys(patch).length > 0)
        await updateFamilyLink(db, { id: link.id }, patch);
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'family_link',
          entityId: id,
          meta: { clientId },
        },
        db,
      );
    });
  }

  /** FAM-8 */
  async removeFamily(
    actor: Actor,
    clientId: string,
    id: string,
  ): Promise<void> {
    const scope = this.access.scopeOf(actor);
    await this.tenantDb.run(scope, async (db) => {
      await this.access.ownedClient(actor, clientId, db);
      const link = await this.linkOf(scope, clientId, id, db);
      await deleteFamilyLink(db, { id: link.id, tenantId: scope.tenantId });
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Delete,
          entity: 'family_link',
          entityId: id,
          meta: { clientId },
        },
        db,
      );
    });
  }

  /**
   * FAM-6: a relative who is not a client becomes a lead (or is linked to a lead the person already
   * sees). The lead is made like any other, so LEAD-2 decides whose it is; a manager's goes to the
   * client's agent.
   */
  async familyLead(
    actor: Actor,
    clientId: string,
    id: string,
    dto: FamilyLeadDto,
  ): Promise<{ leadId: string }> {
    const scope = this.access.scopeOf(actor);
    const client = await this.access.ownedClient(actor, clientId);
    const link = await this.tenantDb.run(scope, (db) =>
      this.linkOf(scope, clientId, id, db),
    );
    if (link.relatedClientId || !link.fullName || !dto.leadId === !dto.create)
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput);
    let leadId = dto.leadId;
    if (leadId) await this.leadDetails.assertVisible(actor, leadId);
    else
      leadId = (
        await this.leadCreation.create(
          actor,
          {
            fullName: link.fullName,
            phone: dto.create!.phone,
            source: 'Giới thiệu',
            consent: dto.create!.consent,
            note: `Người thân của khách hàng ${client.name}`,
          },
          { ownerAgentCode: client.ownerAgentCodes[0], systemSource: true },
        )
      ).id;
    await this.tenantDb.run(scope, async (db) => {
      await updateFamilyLink(
        db,
        { id: link.id, tenantId: scope.tenantId },
        { leadId },
      );
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'family_link',
          entityId: id,
          meta: { clientId, leadId },
        },
        db,
      );
    });
    return { leadId };
  }
}
