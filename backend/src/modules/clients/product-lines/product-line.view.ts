import type { Policy } from '../shared/client.entities.js';
import { fileLine } from '../shared/product-line.view.js';

interface Lookups {
  personById: ReadonlyMap<string, { name: string; seen: boolean }>;
  catalogue: ReadonlyMap<string, { productName: string }>;
  phoneOf: (clientId: string | null) => string | null;
  codeOf: (clientId: string | null) => string | null;
  canEdit: (clientId: string) => boolean;
}

/** One policy of the products page: who holds it, and its lines at these places (from 1). */
export function productLinePolicy(
  policy: Policy,
  places: readonly number[],
  lookups: Lookups,
) {
  const holder = policy.holderClientId;
  const shown = !!holder && !!lookups.personById.get(holder)?.seen;
  return {
    policyNo: policy.policyNo,
    policyStatus: policy.status,
    // CUS-5: only someone the viewer may open is a link
    holderClientId: shown ? holder : null,
    canEdit: !!holder && shown && lookups.canEdit(holder),
    holderName: policy.holderName,
    holderCode: lookups.codeOf(holder),
    phone: lookups.phoneOf(holder),
    insuredName: policy.insuredName,
    lines: places.map((place) => {
      const line = policy.products[place - 1];
      const known = lookups.catalogue.get(line.productCode ?? '');
      return {
        ...fileLine(policy, line),
        productCode: line.productCode ?? null,
        productName: line.productName ?? known?.productName ?? null,
        // TENANT-5: its page exists when the catalogue has it
        inCatalogue: !!known,
        // PRD-3: none is the main insured
        insuredName:
          line.insuredName ??
          (line.insuredClientId
            ? (lookups.personById.get(line.insuredClientId)?.name ?? null)
            : policy.insuredName),
        sumAssuredVnd: line.sumAssuredVnd ?? null,
        status: line.status ?? null,
      };
    }),
  };
}
