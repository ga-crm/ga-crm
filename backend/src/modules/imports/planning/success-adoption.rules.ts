import { refId, SUCCESS_SHEETS } from '../../clients/clients.api.js';
import type {
  Application,
  ParsedApplicationRow,
  ParsedClientRow,
  ParsedPolicyRow,
  ParsedProductRow,
  Policy,
  SuccessPlan,
} from '../../clients/clients.api.js';

/** Who sheets 03-05 name, by Success code: the people of 02 and the policies and applications. */
export function codesOfFile(rows: {
  clients: { data: ParsedClientRow }[];
  policies: { data: ParsedPolicyRow }[];
  products: { data: ParsedProductRow }[];
  applications: { data: ParsedApplicationRow }[];
}): string[] {
  return [
    ...new Set([
      ...rows.clients.map((row) => row.data.clientCode),
      ...rows.policies.flatMap((row) => [
        row.data.holderClientCode,
        ...(row.data.insuredClientCode ? [row.data.insuredClientCode] : []),
      ]),
      ...rows.products.flatMap((row) => row.data.holderCode ?? []),
      ...rows.applications.flatMap((row) => row.data.clientCode ?? []),
    ]),
  ];
}

/** Every person a stored policy or application names, by client id. */
export function peopleOf(
  policies: readonly Policy[],
  applications: readonly Application[],
): Set<string> {
  const peopleIds = new Set<string>();
  for (const policy of policies) {
    for (const link of policy.clients) peopleIds.add(link.clientId);
    for (const product of policy.products)
      if (product.insuredClientId) peopleIds.add(product.insuredClientId);
    if (policy.holderClientId) peopleIds.add(policy.holderClientId);
    if (policy.insuredClientId) peopleIds.add(policy.insuredClientId);
  }
  for (const application of applications)
    if (application.clientId) peopleIds.add(application.clientId);
  return peopleIds;
}

/** Decided 25/11/2026 (MAN-8): who among the people added by hand takes which file code. */
export function adoptionsFrom(
  rows: Iterable<ParsedPolicyRow>,
  existingPolicies: readonly Policy[],
  known: ReadonlySet<string>,
  codeOf: ReadonlyMap<string, string>,
): Map<string, string> {
  const adoptions = new Map<string, string>();
  const adopted = new Set<string>();
  for (const row of rows) {
    const policy = existingPolicies.find(
      (item) => item.policyNo === row.policyNo,
    );
    if (!policy) continue;
    for (const [role, code] of [
      ['PO', row.holderClientCode],
      ['LI', row.insuredClientCode],
    ] as const) {
      if (!code || known.has(code) || adoptions.has(code)) continue;
      const person = policy.clients.find(
        (link) =>
          link.role === role && link.source === 'POLICY' && !link.endedAt,
      );
      if (
        !person ||
        adopted.has(person.clientId) ||
        refId(codeOf.get(person.clientId) ?? '') !== person.clientId
      )
        continue;
      adoptions.set(code, person.clientId);
      adopted.add(person.clientId);
    }
  }
  return adoptions;
}

/**
 * Section 12.2 + IMP-18: only a row the plan accepts speaks for its policy, and of those only the
 * first. A row refused (out_of_scope, agent_not_found, split_total...) never gives anyone a code,
 * so an uploader cannot take over another agent's client.
 */
export function firstAcceptedRows(
  plan: SuccessPlan,
  policies: readonly { rowNo: number; data: ParsedPolicyRow }[],
): Iterable<ParsedPolicyRow> {
  const refused = new Set(
    (plan.sheets[SUCCESS_SHEETS.policies]?.issues ?? [])
      .filter((issue) => issue.severity === 'error')
      .map((issue) => issue.row),
  );
  const accepted = new Set(plan.policies.map((item) => item.state.policyNo));
  const firstRows = new Map<string, ParsedPolicyRow>();
  for (const row of policies)
    if (
      accepted.has(row.data.policyNo) &&
      !refused.has(row.rowNo) &&
      !firstRows.has(row.data.policyNo)
    )
      firstRows.set(row.data.policyNo, row.data);
  return firstRows.values();
}
