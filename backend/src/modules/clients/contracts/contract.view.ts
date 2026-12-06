import type { Client, Policy } from '../shared/client.entities.js';

/** What a row needs beyond the policy and its owner. */
export interface ContractLookups {
  /** PDP-3: the owner's contact data as this person may see it. */
  /** PDP-3: contact data and the care note, masked unless the viewer looks after the client. */
  contactOf: (
    client: Client,
  ) => Pick<Client, 'phone' | 'email' | 'homePhone' | 'address' | 'careInfo'>;
  /** Whose share "Tỉ lệ chia" gives; the servicing agent's when null or not on the policy. */
  shareOf: string | null;
}

/**
 * "Tỉ lệ chia" (A6, 03/12/2026): the share of the file's FC as written, or of the servicing agent
 * when the list is not one FC's.
 */
export function shareOf(
  policy: Policy,
  agentCode: string | null,
): number | null {
  const current = policy.agents.filter((agent) => !agent.endedAt);
  const agent =
    (agentCode && current.find((item) => item.agentCode === agentCode)) ||
    current.find((item) => item.isServicing) ||
    current[0];
  return agent?.splitPercent ?? null;
}

/** The policy's own columns of a row (decided 07/12/2026: the client file's 24 columns). */
export function contractPolicy(policy: Policy, lookups: ContractLookups) {
  return {
    policyNo: policy.policyNo,
    insuredName: policy.insuredName,
    status: policy.status,
    effectiveDate: policy.effectiveDate,
    maturityDate: policy.maturityDate,
    splitPercent: shareOf(policy, lookups.shareOf),
    premiumFrequency: policy.premiumFrequency,
    plannedPremiumVnd: policy.plannedPremiumVnd,
    basePremiumVnd: policy.basePremiumVnd,
    // Decided 07/12/2026: the client file's columns 14 and 15
    unpaidPremiumVnd: policy.unpaidPremiumVnd,
    aplDebtVnd: policy.aplDebtVnd,
    hasBeneficiary: policy.hasBeneficiary,
  };
}

/** The owner's columns of a row; the list also shows those the file no longer carries. */
export function contractHolder(holder: Client, lookups: ContractLookups) {
  return {
    successCode: holder.successCode,
    province: holder.province,
    ...lookups.contactOf(holder),
    tier: holder.tier,
    activePolicies: holder.activePolicies,
    lapsedPolicies: holder.lapsedPolicies,
    dob: holder.dob,
    gender: holder.gender,
    maritalStatus: holder.maritalStatus,
    usesDconnect: holder.usesDconnect,
    dconnectLastLoginAt: holder.dconnectLastLoginAt,
    ekycRegistered: holder.ekycRegistered,
    ekycRegisteredAt: holder.ekycRegisteredAt,
  };
}

/** One row of the client file: a policy with its owner's details (the download). */
export function contractRow(
  policy: Policy,
  holder: Client | undefined,
  lookups: ContractLookups,
) {
  const { policyNo, ...rest } = contractPolicy(policy, lookups);
  return {
    policyNo,
    holderClientId: holder ? policy.holderClientId : null,
    holderName: policy.holderName ?? holder?.name ?? null,
    ...rest,
    holder: holder ? contractHolder(holder, lookups) : null,
  };
}

export type ContractRow = ReturnType<typeof contractRow>;

/**
 * Decided 04/12/2026 (owner): one row of the list screen per policy owner (bên mua), by name, with
 * their details once and how many of the listed policies they own; the policies open under it.
 */
export function contractGroup(
  key: string,
  policies: readonly Policy[],
  holder: Client | undefined,
  lookups: ContractLookups,
) {
  const first = policies[0];
  return {
    key,
    holderClientId: holder?.id ?? null,
    holderName: holder?.name ?? first?.holderName ?? null,
    policyCount: policies.length,
    holder: holder ? contractHolder(holder, lookups) : null,
    policies: policies.map((policy) => contractPolicy(policy, lookups)),
  };
}

export type ContractGroup = ReturnType<typeof contractGroup>;
