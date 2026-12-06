import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Actor, Scope } from '../../../common/rbac.js';
import { updatePolicyRow } from '../policies/policy.queries.js';
import { PolicyCreateService } from '../policies/policy-create.service.js';
import type { PolicyRole } from '../shared/client.constants.js';
import type { Policy } from '../shared/client.entities.js';
import { recordChanges } from '../shared/client.queries.js';
import { fieldText } from '../shared/client.rules.js';
import type { Fields } from '../shared/client.rules.js';
import type { ClientPolicyDetailsDto } from './client.dto.js';
import { placeOnPolicy, policyDetails } from './client-profile.rules.js';

/** MAN-1 + CUS-11 (decided 25/11/2026): a client added by hand joins the policy their number names. */
@Injectable()
export class ClientPlacementService {
  constructor(private readonly policies: PolicyCreateService) {}

  /**
   * Puts the client on the stored policy, or starts a new one with only that number. Decided
   * 07/12/2026: with the policy columns of the client file typed alongside; a stored policy only
   * takes those it lacks, written in its history (MAN-7).
   */
  async place(
    scope: Scope,
    actor: Actor,
    input: {
      clientId: string;
      role: PolicyRole;
      name: string;
      nameNorm: string;
      policyNo: string;
      policy: Policy | null;
      details: ClientPolicyDetailsDto | undefined;
      agentCode: string;
    },
    now: Date,
    db: EntityManager,
  ): Promise<void> {
    const { policy } = input;
    const { link, fields, products } = placeOnPolicy(input);
    const details = policyDetails({ ...input, placed: fields });
    const links = [link, ...(details.insuredLink ? [details.insuredLink] : [])];
    if (!policy) {
      await this.policies.insertPolicy(
        scope,
        actor,
        input.policyNo,
        {
          fields: { ...fields, ...details.fields },
          clients: links,
          products: [],
          agentCode: input.agentCode,
        },
        now,
        db,
      );
      return;
    }
    await updatePolicyRow(db, policy.id, {
      ...fields,
      ...details.fields,
      clients: [...policy.clients, ...links],
      products,
      updatedAt: now,
    });
    const record = policy as unknown as Fields;
    await recordChanges(
      db,
      scope,
      actor,
      Object.keys(details.fields)
        .filter(
          (field) => !field.endsWith('Norm') && !field.endsWith('ClientId'),
        )
        .map((field) => ({
          entity: 'policy',
          entityKey: policy.policyNo,
          field,
          oldValue: fieldText(record[field]),
          newValue: fieldText(details.fields[field]),
        })),
      now,
    );
  }
}
