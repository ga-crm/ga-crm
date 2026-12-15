import { listFlags, signals } from '../care/care-signals.rules.js';
import type { Client, Policy } from '../shared/client.entities.js';
import { isActiveStatus } from '../shared/client-links.rules.js';
import {
  enteredByHand,
  hasBasicFacts,
  peopleOn,
} from '../shared/client.rules.js';

/** CUS-14: one row of the client list. */
export function clientListRow(
  client: Client,
  input: {
    /** PDP-3 (03/12/2026): masked unless the viewer looks after the client or is the GA director (09/12/2026). */
    phone: string | null;
    policies: readonly Policy[];
    agentNames: ReadonlyMap<string, string>;
    today: string;
    /** CUS-6: owners, the director and Admin may change the client, as on its page. */
    canEdit: boolean;
  },
) {
  const { policies, agentNames, today } = input;
  const mine = policies.filter((policy) =>
    policy.clients.some((link) => link.clientId === client.id && !link.endedAt),
  );
  const active = mine.filter((policy) => isActiveStatus(policy.status));
  // The nearest premium due on an active policy the client pays for
  const nextDue =
    active
      .filter(
        (policy) =>
          policy.holderClientId === client.id &&
          policy.premiumDueDate &&
          policy.premiumDueDate >= today,
      )
      .map((policy) => policy.premiumDueDate!)
      .sort()[0] ?? null;
  return {
    id: client.id,
    name: client.name,
    // Decided 03/12/2026: "Mã Khách Hàng" shows to whoever sees the client
    successCode: client.successCode,
    phone: input.phone,
    tier: client.tier,
    // The policies the client is on and in which role, shown under the name
    policies: mine.map((policy) => ({
      policyNo: policy.policyNo,
      roles: [...(peopleOn(policy).get(client.id) ?? [])],
    })),
    gender: client.gender,
    activePolicies: active.length,
    // Decided 16/12/2026 (owner, client list layout A): "1/2" hiệu lực, and the money owed on the
    // policies the client pays for (premium not paid and the automatic premium loan)
    totalPolicies: mine.length,
    debtVnd: mine
      .filter((policy) => policy.holderClientId === client.id)
      .reduce(
        (sum, policy) =>
          sum +
          Number(policy.unpaidPremiumVnd ?? 0) +
          Number(policy.aplDebtVnd ?? 0),
        0,
      ),
    canEdit: input.canEdit,
    nextDue,
    // ASG-5: the agents who look after the client
    agents: client.ownerAgentCodes.map((code) => ({
      agentCode: code,
      name: agentNames.get(code) ?? null,
    })),
    manual: enteredByHand(client),
    // Decided 30/11/2026: the verified check by the name, as on the client's page
    verified: hasBasicFacts(client),
    // SIG-1 + CUS-14: the signal labels of the row
    ...listFlags(
      signals({
        client,
        policies: mine,
        coverage: [],
        family: [],
        today,
      }),
    ),
  };
}
