import { fileLine } from '../shared/product-line.view.js';
import { coverageGroup } from '../care/coverage.rules.js';
import type { Application, Client, Policy } from '../shared/client.entities.js';
import { isActiveStatus } from '../shared/client-links.rules.js';
import {
  enteredByHand,
  mainSumAssured,
  peopleOn,
  policyDeletable,
} from '../shared/client.rules.js';

/** TENANT-5: what the client page takes from the shared product catalogue. */
type CatalogueProduct = {
  productName: string;
  productRole: string;
  category: string | null;
};

/** CUS-15, first tab: the client, their policies and applications as the page shows them. */
export function clientDetailView(input: {
  client: Client;
  clientId: string;
  /** PDP-3 (03/12/2026): masked unless the viewer looks after the client or is the GA director (09/12/2026); the care note too (06/12/2026). */
  contact: Pick<
    Client,
    'phone' | 'email' | 'homePhone' | 'address' | 'careInfo'
  >;
  policies: readonly Policy[];
  applications: readonly Application[];
  agentNames: ReadonlyMap<string, string>;
  catalogue: ReadonlyMap<string, CatalogueProduct>;
  personById: ReadonlyMap<string, { id: string; name: string; seen: boolean }>;
  clientNames: Record<string, string>;
  /** CUS-6: owners and GA_HEAD may change the client. */
  canEdit: boolean;
  now: Date;
}) {
  const {
    client,
    clientId,
    policies,
    applications,
    agentNames,
    catalogue,
    personById,
    clientNames,
    canEdit,
    now,
  } = input;
  return {
    client: {
      id: client.id,
      name: client.name,
      // Decided 03/12/2026: "Mã Khách Hàng" shows to whoever sees the client
      successCode: client.successCode,
      // Decided 07/12/2026: the client file's "Tỉnh/ Thành Phố"
      province: client.province,
      ...input.contact,
      usesDconnect: client.usesDconnect,
      dconnectLastLoginAt: client.dconnectLastLoginAt,
      tier: client.tier,
      activePolicies: client.activePolicies,
      lapsedPolicies: client.lapsedPolicies,
      dob: client.dob,
      gender: client.gender,
      maritalStatus: client.maritalStatus,
      loyaltyPoints: client.loyaltyPoints,
      idUpdated: client.idUpdated,
      ekycRegistered: client.ekycRegistered,
      ekycRegisteredAt: client.ekycRegisteredAt,
      birthDayMonth: client.birthDayMonth,
      manual: enteredByHand(client),
      agents: client.ownerAgentCodes.map((code) => ({
        agentCode: code,
        name: agentNames.get(code) ?? null,
      })),
    },
    policies: policies.map((policy) =>
      detailPolicy(policy, {
        clientId,
        agentNames,
        catalogue,
        personById,
        clientNames,
        canEdit,
        now,
      }),
    ),
    applications: applications.map((application) => ({
      applicationNo: application.applicationNo,
      policyNo: application.policyNo,
      agentCode: application.agentCode,
      agentName: agentNames.get(application.agentCode) ?? null,
      createdDate: application.createdDate,
      receivedDate: application.receivedDate,
      issuedDate: application.issuedDate,
      status: application.status,
      productCode: application.productCode,
      productName: application.productCode
        ? (catalogue.get(application.productCode)?.productName ?? null)
        : null,
      apeVnd: application.apeVnd,
    })),
    clientNames,
    canEdit,
  };
}

/** CUS-8 + CUS-10: one policy on the client page, with everyone on it and its product lines. */
function detailPolicy(
  policy: Policy,
  input: {
    clientId: string;
    agentNames: ReadonlyMap<string, string>;
    catalogue: ReadonlyMap<string, CatalogueProduct>;
    personById: ReadonlyMap<
      string,
      { id: string; name: string; seen: boolean }
    >;
    clientNames: Record<string, string>;
    canEdit: boolean;
    now: Date;
  },
) {
  const {
    clientId,
    agentNames,
    catalogue,
    personById,
    clientNames,
    canEdit,
    now,
  } = input;
  return {
    policyNo: policy.policyNo,
    status: policy.status,
    active: isActiveStatus(policy.status),
    roles: [...(peopleOn(policy).get(clientId) ?? [])],
    // Everyone on the policy and their roles; only people the viewer sees can be opened
    people: [...peopleOn(policy)].map(([id, roles]) => ({
      clientId: personById.get(id)?.seen ? id : null,
      name: personById.get(id)?.name ?? '',
      roles: [...roles],
      self: id === clientId,
    })),
    holderClientId: policy.holderClientId,
    holderName: policy.holderName,
    insuredClientId: policy.insuredClientId,
    insuredName: policy.insuredName,
    effectiveDate: policy.effectiveDate,
    maturityDate: policy.maturityDate,
    premiumFrequency: policy.premiumFrequency,
    premiumDueDate: policy.premiumDueDate,
    plannedPremiumVnd: policy.plannedPremiumVnd,
    basePremiumVnd: policy.basePremiumVnd,
    unpaidPremiumVnd: policy.unpaidPremiumVnd,
    aplDebtVnd: policy.aplDebtVnd,
    hasBeneficiary: policy.hasBeneficiary,
    // Personal data: only whether there is one; the address itself needs the audited reveal
    hasContactAddress: !!policy.contactAddress,
    // The main product's sum assured, else the policy's own (decided 25/11/2026)
    mainSumAssuredVnd: mainSumAssured(policy, catalogue),
    sumAssuredVnd: policy.sumAssuredVnd,
    graceEndDate: policy.graceEndDate,
    assignmentType: policy.assignmentType,
    assignmentDate: policy.assignmentDate,
    advancePremiumVnd: policy.advancePremiumVnd,
    totalPaidPremiumVnd: policy.totalPaidPremiumVnd,
    basicPremiumVnd: policy.basicPremiumVnd,
    topUpPremiumVnd: policy.topUpPremiumVnd,
    servicingAgentCode: policy.servicingAgentCode,
    // CUS-8: every current agent and share, so a split policy reads the same for all of them
    agents: policy.agents
      .filter((agent) => !agent.endedAt)
      .map((agent) => ({
        agentCode: agent.agentCode,
        name: agentNames.get(agent.agentCode) ?? null,
        splitPercent: agent.splitPercent ?? null,
        isServicing: agent.isServicing,
      })),
    products: policy.products.map((product) =>
      detailProduct(policy, product, catalogue, clientNames),
    ),
    manual: enteredByHand(policy),
    // POL-7: shown only to someone who may edit the client
    canDelete: canEdit && policyDeletable(policy, now),
  };
}

/** PRD-1 to PRD-3 + COV-3: one product line of a policy on the client page. */
function detailProduct(
  policy: Policy,
  product: Policy['products'][number],
  catalogue: ReadonlyMap<string, CatalogueProduct>,
  clientNames: Record<string, string>,
) {
  const known = catalogue.get(product.productCode ?? '');
  return {
    productCode: product.productCode ?? null,
    productName: product.productName ?? null,
    productRole: product.productRole,
    // Decided 07/12/2026: the insurer's product file
    ...fileLine(policy, product),
    // COV-3, with the catalogue's category when the product is in it
    group: coverageGroup({
      ...product,
      category: known?.category,
    }),
    // TENANT-5: the catalogue's name, and whether the product page exists
    catalogueName: known?.productName ?? null,
    // PRD-3: none is the main insured; a GA-entered name wins when there is one
    insuredClientId: product.insuredClientId ?? null,
    insuredName:
      product.insuredName ??
      (product.insuredClientId
        ? (clientNames[product.insuredClientId] ?? null)
        : policy.insuredName),
    sumAssuredVnd: product.sumAssuredVnd ?? null,
    annualPremiumVnd: product.annualPremiumVnd ?? null,
    plan: product.plan ?? null,
    startDate: product.startDate ?? null,
    status: product.status ?? null,
    termYears: product.termYears ?? null,
  };
}
