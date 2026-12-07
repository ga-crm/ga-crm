import { HIDDEN_FIELDS } from '../shared/client.constants.js';
import type { PolicyClient, PolicyProduct } from '../shared/client.entities.js';
import { fieldText } from '../shared/client.rules.js';
import type { Change, Fields } from '../shared/client.rules.js';

/** POL-2 + POL-3: what a policy entered by hand is made of, before it is written. */
export interface BuiltPolicy {
  fields: Fields;
  clients: PolicyClient[];
  products: PolicyProduct[];
  agentCode: string;
}

/** Personal data the change history notes without its value (decided 25/11/2026). */
export const hidden = (field: string, value: string | undefined) =>
  value !== undefined && HIDDEN_FIELDS.has(field) ? '***' : value;

/** A summary of product lines for the change history (IMP-21 style). */
export const productsText = (
  products: readonly {
    productCode?: string;
    productName?: string;
    insuredName?: string;
    sumAssuredVnd?: number;
  }[],
) =>
  products
    .map(
      (item) =>
        `${item.productCode ?? item.productName ?? ''}:${item.insuredName ?? ''}:${item.sumAssuredVnd ?? ''}`,
    )
    .join(';');

/**
 * POL-4: the PO and LI links are written again, in case the insured person changed; an insured
 * known only by name ends the old insured's link.
 */
export function rewriteLinks(
  current: readonly PolicyClient[],
  built: readonly PolicyClient[],
  now: Date,
): PolicyClient[] {
  const clients = current.map((link) => ({ ...link }));
  for (const role of ['PO', 'LI'] as const) {
    const wanted = built.find((link) => link.role === role);
    if (role === 'PO' && !wanted) continue;
    for (const link of clients)
      if (
        link.role === role &&
        link.source === 'POLICY' &&
        !link.endedAt &&
        link.clientId !== wanted?.clientId
      )
        link.endedAt = now;
    if (!wanted) continue;
    const same = clients.find(
      (link) =>
        link.clientId === wanted.clientId &&
        link.role === role &&
        link.source === 'POLICY',
    );
    if (same) delete same.endedAt;
    else clients.push(wanted);
  }
  return clients;
}

/**
 * POL-4 + IMP-21: the change history of an edited policy. `products` is left out when the lines
 * were not sent, since they stay as they are.
 */
export function policyChanges(
  policyNo: string,
  record: Fields,
  fields: Fields,
  products: {
    before: readonly PolicyProduct[];
    after: readonly PolicyProduct[];
  } | null,
): Change[] {
  const changes: Change[] = Object.keys(fields)
    .filter(
      (field) =>
        !field.endsWith('Norm') &&
        fieldText(record[field]) !== fieldText(fields[field]),
    )
    .map((field) => ({
      entity: 'policy',
      entityKey: policyNo,
      field,
      oldValue: hidden(field, fieldText(record[field])),
      newValue: hidden(field, fieldText(fields[field])),
    }));
  if (
    products &&
    productsText(products.before) !== productsText(products.after)
  )
    changes.push({
      entity: 'policy',
      entityKey: policyNo,
      field: 'products',
      oldValue: productsText(products.before),
      newValue: productsText(products.after),
    });
  return changes;
}
