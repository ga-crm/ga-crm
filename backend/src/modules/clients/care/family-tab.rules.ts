import { inverseRelation, titleCase } from '../family/family.rules.js';
import type { FamilyEntry } from '../family/family.rules.js';
import type { Client, FamilyLink, Policy } from '../shared/client.entities.js';
import { insuredOf, personKey } from './coverage.rules.js';

/** FAM-1 (a): the people on the client's policies, named as the policy writes them (FAM-5) */
export function peopleOnPolicies(
  mine: readonly Policy[],
  clientId: string,
): Map<string, string> {
  const fromPolicy = new Map<string, string>();
  for (const policy of mine) {
    for (const link of policy.clients) {
      if (link.endedAt || link.clientId === clientId) continue;
      const name =
        link.role === 'PO'
          ? policy.holderName
          : link.role === 'LI'
            ? policy.insuredName
            : '';
      if (!fromPolicy.get(link.clientId))
        fromPolicy.set(link.clientId, titleCase(name ?? ''));
    }
    for (const product of policy.products) {
      const person = insuredOf(policy, product);
      if (person.key !== clientId && !fromPolicy.get(person.key))
        fromPolicy.set(person.key, titleCase(person.name));
    }
  }
  return fromPolicy;
}

/**
 * FAM-1 (b) and (c): the relations recorded, seen from this client's side (FAM-2), then the people
 * found only on the policies.
 */
export function familyEntries(
  links: readonly FamilyLink[],
  clientId: string,
  canOpen: ReadonlySet<string>,
  fromPolicy: ReadonlyMap<string, string>,
): Map<string, FamilyEntry> {
  const entries = new Map<string, FamilyEntry>();
  const blank = {
    isClient: false,
    canOpen: false,
    gender: null,
    dob: null,
    birth: null,
    note: null,
    leadId: null,
  };
  for (const link of links) {
    const ownSide = link.clientId === clientId;
    const code = ownSide ? link.relatedClientId : link.clientId;
    // FAM-3: a related client out of this person's scope and off the shared policies stays hidden
    if (code && !canOpen.has(code) && !fromPolicy.has(code)) continue;
    const key = code ?? personKey(null, link.fullName ?? undefined);
    if (entries.has(key)) continue;
    entries.set(key, {
      ...blank,
      key,
      linkId: link.id,
      relation: ownSide ? link.relation : inverseRelation(link.relation),
      name: link.fullName ?? '',
      clientId: code,
      gender: link.gender,
      birth: code
        ? null
        : {
            day: link.birthDay,
            month: link.birthMonth,
            year: link.birthYear,
          },
      note: link.note,
      leadId: link.leadId,
      sharedPolicies: [],
    });
  }
  for (const [key, name] of fromPolicy) {
    if (entries.has(key)) continue;
    entries.set(key, {
      ...blank,
      key,
      linkId: null,
      relation: null,
      name,
      clientId: key.startsWith('name:') ? null : key,
      sharedPolicies: [],
    });
  }
  return entries;
}

/**
 * FAM-5 + FAM-7: each entry's client record (personal details only for a client the person may
 * open) and the policies it shares with the client.
 */
export function completeEntries(
  entries: ReadonlyMap<string, FamilyEntry>,
  recordOf: ReadonlyMap<string, Client>,
  canOpen: ReadonlySet<string>,
  fromPolicy: ReadonlyMap<string, string>,
  mine: readonly Policy[],
): void {
  for (const entry of entries.values()) {
    const record = entry.clientId ? recordOf.get(entry.clientId) : undefined;
    if (record) {
      entry.isClient = true;
      entry.canOpen = canOpen.has(record.id);
      entry.name = record.name;
      // Personal details only for a client the person may open
      if (entry.canOpen) {
        entry.gender = record.gender;
        entry.dob = record.dob;
      }
    }
    if (!entry.name) entry.name = fromPolicy.get(entry.key) || '';
    for (const policy of mine) {
      const roles = new Set<string>();
      if (entry.clientId)
        for (const link of policy.clients)
          if (link.clientId === entry.clientId && !link.endedAt)
            roles.add(link.role);
      if (
        policy.products.some(
          (product) => insuredOf(policy, product).key === entry.key,
        )
      )
        roles.add('LI');
      if (roles.size > 0)
        entry.sharedPolicies.push({
          policyNo: policy.policyNo,
          roles: [...roles],
        });
    }
  }
}
