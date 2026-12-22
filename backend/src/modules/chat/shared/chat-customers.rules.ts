/** Decided 22/12/2026 (owner): the customers one message may tag; each brings a card. */
export const MAX_CUSTOMERS = 5;

export const CUSTOMER_KINDS = ['LEAD', 'CLIENT'] as const;
export type CustomerKind = (typeof CUSTOMER_KINDS)[number];

export interface CustomerRef {
  kind: CustomerKind;
  id: string;
}
/** What a message keeps of a tagged customer: never a phone (PDP-3), which each reader's own card brings. */
export interface TaggedCustomer extends CustomerRef {
  name: string;
}

export const sameCustomer = (a: CustomerRef, b: CustomerRef): boolean =>
  a.kind === b.kind && a.id === b.id;

/** Each customer once, in the order tagged. */
export function uniqueCustomers<T extends CustomerRef>(
  refs: readonly T[],
): T[] {
  return refs.filter(
    (ref, index) =>
      refs.findIndex((other) => sameCustomer(other, ref)) === index,
  );
}

/** The customers still named in the text: deleting `@Tên` takes the tag away, as for a person. */
export function stillNamed(
  body: string,
  customers: readonly TaggedCustomer[],
): TaggedCustomer[] {
  return customers.filter((customer) => body.includes(`@${customer.name}`));
}
