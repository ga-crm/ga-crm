/** FAM-2: the other side sees the relation the other way round. */
export const RELATIONS = [
  'SPOUSE',
  'CHILD',
  'PARENT',
  'SIBLING',
  'OTHER',
] as const;
export type Relation = (typeof RELATIONS)[number];
export const inverseRelation = (relation: Relation): Relation =>
  relation === 'CHILD' ? 'PARENT' : relation === 'PARENT' ? 'CHILD' : relation;

/** FAM-5: a name as Success writes it (often upper case), shown with capitals on each word. */
export const titleCase = (name: string): string =>
  name
    .toLocaleLowerCase('vi')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toLocaleUpperCase('vi') + word.slice(1))
    .join(' ');

/** FAM-7: one row of the family tab. */
export interface FamilyEntry {
  key: string;
  /** The stored relation when someone recorded one; null for a person only found on a policy. */
  linkId: string | null;
  relation: Relation | null;
  name: string;
  /** The person's client id, when they are a client. */
  clientId: string | null;
  /** Whether this person has a client record in the GA. */
  isClient: boolean;
  /** FAM-5: only a client in the person's scope has a page they can open. */
  canOpen: boolean;
  gender: string | null;
  dob: string | null;
  /** FAM-4: a relative who is not a client, with each part of the birth date optional. */
  birth: {
    day: number | null;
    month: number | null;
    year: number | null;
  } | null;
  note: string | null;
  leadId: string | null;
  /** FAM-7: the policies shared with the client, with this person's roles on them. */
  sharedPolicies: { policyNo: string; roles: string[] }[];
}
