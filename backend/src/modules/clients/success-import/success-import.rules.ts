import { refId } from './success-plan.rules.js';
import type { SuccessPlan } from './success-plan.types.js';

/** Fields of a stored record that an import never sets. */
const NOT_IMPORTED = [
  'id',
  'tenantId',
  'createdAt',
  'origin',
  'createdBy',
  'clientIds',
];
const imported = (fields: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(fields).filter(([key]) => !NOT_IMPORTED.includes(key)),
  );

/** When and by which import a record was last written. */
export interface ImportStamp {
  lastImportId: string;
  lastSeenAt: Date;
  updatedAt: Date;
}

/**
 * Everyone a policy or application names is a client (an insured child included), so each gets an
 * id: their Success codes, with the name the file gives them when it gives one.
 */
export function namedPeople(plan: SuccessPlan): Map<string, string> {
  const named = new Map<string, string>();
  const name = (code: unknown, label?: unknown) => {
    if (typeof code !== 'string' || !code || refId(code)) return;
    if (!named.get(code) && typeof label === 'string') named.set(code, label);
    else if (!named.has(code)) named.set(code, '');
  };
  for (const { state } of plan.policies) {
    name(state.holderClientCode, state.holderName);
    name(state.insuredClientCode, state.insuredName);
    for (const link of state.clients) name(link.clientCode);
    for (const product of state.products) name(product.insuredCode);
  }
  for (const { set } of plan.applications) name(set.clientCode, set.holderName);
  return named;
}

/** Decided 25/11/2026: the plan names people by the file's codes; they are written as client ids. */
export function policyRows(
  plan: SuccessPlan,
  idFor: (code: unknown) => string | null,
  stamp: ImportStamp,
) {
  return plan.policies.map(({ isNew, state }) => {
    const { holderClientCode, insuredClientCode, clients, products, ...rest } =
      state;
    return {
      isNew,
      row: {
        ...imported(rest),
        holderClientId: idFor(holderClientCode),
        insuredClientId: idFor(insuredClientCode),
        clients: clients.map(({ clientCode, ...link }) => ({
          ...link,
          clientId: idFor(clientCode)!,
        })),
        products: products.map(({ insuredCode, ...line }) => {
          const id = idFor(insuredCode);
          return id ? { ...line, insuredClientId: id } : line;
        }),
        ...stamp,
      },
    };
  });
}

/** Decided 25/11/2026: an application names its client by id. */
export function applicationRows(
  plan: SuccessPlan,
  idFor: (code: unknown) => string | null,
  importId: string,
  now: Date,
) {
  return plan.applications.map(({ applicationNo, isNew, set }) => {
    const { clientCode, ...fields } = set;
    return {
      isNew,
      row: {
        ...fields,
        ...(clientCode !== undefined && { clientId: idFor(clientCode) }),
        applicationNo,
        lastImportId: importId,
        lastSeenAt: now,
      },
    };
  });
}
