import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode, pgError } from '../../../common/errors.js';
import { normalizeName, parsePhone } from '../../../common/normalize.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { newId } from '../../../core/persistence/ids.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { maskPhone } from '../../leads/leads.api.js';
import { lockPolicyNo, updatePolicyRow } from '../policies/policy.queries.js';
import { PolicyCreateService } from '../policies/policy-create.service.js';
import { ClientAccess } from '../shared/client.access.js';
import { POLICY_NO } from '../shared/client.constants.js';
import type { Client, Policy } from '../shared/client.entities.js';
import { recordChanges } from '../shared/client.queries.js';
import type { Reach } from '../shared/client.queries.js';
import {
  birthDayMonthOf,
  fieldText,
  peopleOn,
} from '../shared/client.rules.js';
import type { Fields } from '../shared/client.rules.js';
import { ClientLinksService } from '../shared/client-links.service.js';
import type { ClientFieldsDto, CreateClientDto } from './client.dto.js';
import {
  clientsByIds,
  insertClient,
  renameOnPolicies,
  updateClientRow,
} from './client-profile.queries.js';
import { placeOnPolicy } from './client-profile.rules.js';
import { CLIENT_CONTACT_FIELDS } from '../shared/client.constants.js';

const isContact = (field: string): boolean =>
  (CLIENT_CONTACT_FIELDS as readonly string[]).includes(field);

/** The client fields a person enters; everything else is worked out or comes from Success. */
const CLIENT_FIELDS = [
  'name',
  'phone',
  'tier',
  'dob',
  'gender',
  'maritalStatus',
  'loyaltyPoints',
  'ekycRegistered',
  'ekycRegisteredAt',
  'idUpdated',
  // Decided 03/12/2026: the client file's contact data and care note
  'email',
  'homePhone',
  'address',
  'careInfo',
] as const;

/** Sections 10.5 and 10.6: clients entered and edited by hand. */
@Injectable()
export class ClientProfileService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly access: ClientAccess,
    private readonly policies: PolicyCreateService,
    private readonly links: ClientLinksService,
    private readonly audit: AuditService,
  ) {}

  /** MAN-2 + MAN-6 + CUS-3: the stored values for the fields a person sent; null clears one. */
  private clientValues(
    dto: ClientFieldsDto,
    before?: Partial<Client>,
  ): { set: Fields; unset: string[] } {
    const set: Fields = {};
    const unset: string[] = [];
    for (const field of CLIENT_FIELDS) {
      const value = dto[field];
      if (value === undefined) continue;
      if (value === null) {
        unset.push(field);
        continue;
      }
      if (field === 'phone') {
        const phone = parsePhone(value as string);
        if (!phone)
          throw new ApiException(
            HttpStatus.BAD_REQUEST,
            ErrorCode.InvalidPhone,
          );
        set.phone = phone;
      } else if (field === 'ekycRegisteredAt') {
        set[field] = new Date(value as string);
      } else {
        set[field] = value;
      }
    }
    if (set.name) set.nameNorm = normalizeName(set.name as string);
    // MAN-2 + MAN-6: birthday and age band follow the birth date unless an age band was given
    const dob =
      'dob' in set
        ? (set.dob as string)
        : unset.includes('dob')
          ? undefined
          : (before?.dob ?? undefined);
    if ('dob' in set || unset.includes('dob')) {
      if (dob) {
        set.birthDayMonth = birthDayMonthOf(dob);
        set.birthMonth = Number(dob.slice(5, 7));
      } else {
        unset.push('birthDayMonth', 'birthMonth');
      }
    }
    return { set, unset };
  }

  /** MAN-1 + MAN-4: the policy number names a policy the person may add people to. */
  private assertPolicyOpen(
    policy: Policy,
    reach: Reach,
    dto: CreateClientDto,
    people: Map<string, Set<string>>,
  ): void {
    // Someone else's policy is refused without telling who is on it (as MAN-4 did for codes)
    const seen =
      reach.all ||
      policy.currentAgentCodes.some((code) => reach.codes.includes(code));
    if (!seen)
      throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.PolicyNotYours, {
        issues: [{ path: 'policyNo', message: ErrorCode.PolicyNotYours }],
      });
    if (
      dto.role === 'PO' &&
      [...people.values()].some((roles) => roles.has('PO'))
    )
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.HolderExists, {
        issues: [{ path: 'role', message: ErrorCode.HolderExists }],
      });
  }

  /** The same person twice on one policy: same name and, when both are known, birth date. */
  private async assertNotOnPolicy(
    db: EntityManager,
    scope: Scope,
    people: Map<string, Set<string>>,
    set: Fields,
  ): Promise<void> {
    const others =
      people.size > 0 ? await clientsByIds(db, scope, [...people.keys()]) : [];
    if (
      others.some(
        (other) =>
          other.nameNorm === set.nameNorm &&
          (!other.dob || !set.dob || other.dob === set.dob),
      )
    )
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.PersonOnPolicy, {
        issues: [{ path: 'name', message: ErrorCode.PersonOnPolicy }],
      });
  }

  /**
   * MAN-1 to MAN-3 and MAN-7, as decided on 25/11/2026: a client is added on a policy, by its
   * number and the role they hold. A number not in the GA yet starts a policy holding only that
   * number (POL-2); a number already there must be a policy the person may work on.
   */
  async create(actor: Actor, dto: CreateClientDto): Promise<{ id: string }> {
    const scope = this.access.scopeOf(actor);
    const reach = await this.access.reach(actor); // MAN-1: someone with no book is refused here
    if (!POLICY_NO.test(dto.policyNo))
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.InvalidPolicyNo,
        { issues: [{ path: 'policyNo', message: ErrorCode.InvalidPolicyNo }] },
      );
    const id = newId();
    try {
      await this.tenantDb.run(scope, async (db) => {
        const now = new Date();
        const policy = await lockPolicyNo(db, scope, dto.policyNo);
        const people = policy
          ? peopleOn(policy)
          : new Map<string, Set<string>>();
        if (policy) this.assertPolicyOpen(policy, reach, dto, people);
        // MAN-3: the policy's serving agent when the person entering it is not an agent
        const agentCode = await this.access.resolveAgent(
          actor,
          dto.agentCode,
          policy?.servicingAgentCode ?? undefined,
          db,
        );
        const { set } = this.clientValues(dto);
        await this.assertNotOnPolicy(db, scope, people, set);

        await insertClient(db, {
          id,
          tenantId: scope.tenantId,
          ...set,
          agentLinks: [{ agentCode, source: 'MANUAL', createdAt: now }],
          visibleAgentCodes: [agentCode],
          ownerAgentCodes: [agentCode],
          origin: 'MANUAL',
          createdBy: actor.id,
          createdAt: now,
          updatedAt: now,
        });
        const { link, fields, products } = placeOnPolicy({
          clientId: id,
          role: dto.role,
          name: set.name as string,
          nameNorm: set.nameNorm as string,
          policy,
        });
        if (policy)
          await updatePolicyRow(db, policy.id, {
            ...fields,
            clients: [...policy.clients, link],
            products,
            updatedAt: now,
          });
        else
          await this.policies.insertPolicy(
            scope,
            actor,
            dto.policyNo,
            { fields, clients: [link], products: [], agentCode },
            now,
            db,
          );
        await this.links.recomputeLinks(scope, [id, ...people.keys()], now, db);
        // MAN-7, PDP-9: the phone is masked in the audit log
        await this.audit.record(
          {
            tenantId: scope.tenantId,
            userId: actor.id,
            action: AuditAction.Create,
            entity: 'client',
            entityId: id,
            meta: {
              agentCode,
              policyNo: dto.policyNo,
              role: dto.role,
              ...(set.phone ? { phone: maskPhone(set.phone as string) } : {}),
            },
          },
          db,
        );
      });
    } catch (error) {
      // Two people starting the same new number at once: the second one is told it exists
      if (pgError(error)?.constraint === 'policies_no_key')
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.PolicyExists, {
          issues: [{ path: 'policyNo', message: ErrorCode.PolicyExists }],
        });
      throw error;
    }
    return { id };
  }

  /** MAN-6 + MAN-7: absent keeps a field, null clears it; the code and the agent never change here. */
  async update(
    actor: Actor,
    clientId: string,
    dto: ClientFieldsDto,
  ): Promise<void> {
    const scope = this.access.scopeOf(actor);
    const now = new Date();
    await this.tenantDb.run(scope, async (db) => {
      const client = await this.access.ownedClient(actor, clientId, db);
      const { set, unset } = this.clientValues(dto, client);
      const record = client as unknown as Fields;
      const changes = [...Object.keys(set), ...unset]
        .filter((field) => fieldText(record[field]) !== fieldText(set[field]))
        .filter((field) => !['nameNorm', 'birthMonth'].includes(field))
        .map((field) => ({
          entity: 'client',
          entityKey: client.id,
          field,
          // PDP-9: never contact data in clear in the history either (03/12/2026: all of it)
          oldValue:
            isContact(field) && record[field]
              ? maskPhone(record[field] as string)
              : fieldText(record[field]),
          newValue:
            isContact(field) && set[field]
              ? maskPhone(set[field] as string)
              : fieldText(set[field]),
        }));
      if (changes.length === 0) return;
      await updateClientRow(db, client.id, {
        ...set,
        ...Object.fromEntries(unset.map((field) => [field, null])),
        updatedAt: now,
      });
      // MAN-6: a new name reaches the policies the client holds or is the main insured of
      if (set.name)
        await renameOnPolicies(
          db,
          scope,
          client.id,
          set.name as string,
          set.nameNorm as string,
        );
      await recordChanges(db, scope, actor, changes, now);
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'client',
          entityId: client.id,
          meta: { fields: changes.map((change) => change.field) },
        },
        db,
      );
    });
  }
}
