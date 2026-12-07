import { hasClientBook, seesPhoneOf } from '../../access/access.api.js';
import type {
  ClientDetailService,
  ListClientsQueryDto,
} from '../../clients/clients.api.js';
import {
  agentToken,
  ageOf,
  compact,
  freeText,
  idOf,
  notFoundText,
} from './crm-format.rules.js';
import type { CrmToolContext } from './crm-tools.tool.js';

/** AI-4: at most 40 rows in a list, the most urgent first. */
const LIST_SIZE = 40;

/** get_client: Client 360 behind a token (AI-4). */
export async function getClient(
  ctx: CrmToolContext,
  token: string,
): Promise<string> {
  const id = idOf(ctx.names, token, 'K');
  return (id && (await clientData(ctx, id))) ?? notFoundText(token);
}

/**
 * The client as the AI reads it, or null when unseen (AI-5). Without CUS-9's VIEW_CLIENT:
 * AI_READ stands for it.
 */
export async function clientData(
  ctx: CrmToolContext,
  id: string,
): Promise<string | null> {
  if (!hasClientBook(ctx.actor)) return null;
  if (!(await ctx.services.gate.clients([id])).has(id)) return null;
  let detail: Awaited<ReturnType<ClientDetailService['detail']>>;
  try {
    detail = await ctx.services.clientDetails.detail(ctx.actor, id, {
      audit: false,
    });
  } catch {
    return null;
  }
  const { client } = detail;
  const self = ctx.names.tokenFor('K', client.id, client.name);
  const person = (personId: string | null, name: string | null | undefined) =>
    personId
      ? ctx.names.tokenFor('K', personId, name ?? personId)
      : name
        ? ctx.names.tokenFor('N', `name:${name}`, name)
        : null;
  ctx.reads.push({ entity: 'client', id: client.id });
  // Decided 06/12/2026 (owner): the care note is read like the phone, only for the agent who looks
  // after the client; people as tokens, numbers blanked and health sentences removed (AI-4, PDP-1)
  const ownCareNote = seesPhoneOf(
    ctx.actor,
    client.agents.map((agent) => agent.agentCode),
  );
  return JSON.stringify(
    compact({
      client: self,
      tier: client.tier,
      gender: client.gender,
      age: ageOf(client.dob, ctx.today),
      maritalStatus: client.maritalStatus,
      careNote: ownCareNote ? freeText(ctx.names, client.careInfo) : null,
      activePolicies: client.activePolicies,
      lapsedPolicies: client.lapsedPolicies,
      agents: client.agents.map((agent) =>
        agentToken(ctx.names, agent.agentCode, agent.name),
      ),
      policies: detail.policies.map((policy) =>
        compact({
          policy: ctx.names.tokenFor('P', policy.policyNo, policy.policyNo),
          status: policy.status,
          active: policy.active,
          clientRoles: policy.roles,
          people: policy.people
            .filter((item) => !item.self)
            .map((item) =>
              compact({
                who: person(item.clientId, item.name),
                roles: item.roles,
              }),
            ),
          effectiveDate: policy.effectiveDate,
          maturityDate: policy.maturityDate,
          premiumFrequency: policy.premiumFrequency,
          premiumDueDate: policy.premiumDueDate,
          basePremiumVnd: policy.basePremiumVnd,
          unpaidPremiumVnd: policy.unpaidPremiumVnd,
          aplDebtVnd: policy.aplDebtVnd,
          graceEndDate: policy.graceEndDate,
          mainSumAssuredVnd: policy.mainSumAssuredVnd,
          products: policy.products.map((product) =>
            compact({
              name: product.catalogueName ?? product.productName,
              role: product.productRole,
              type: product.productType,
              active: product.active,
              group: product.group,
              insured: person(product.insuredClientId, product.insuredName),
              sumAssuredVnd: product.sumAssuredVnd,
              sumAssured: product.sumAssuredNote,
              annualPremiumVnd: product.annualPremiumVnd,
              periodicPremiumVnd: product.premiumVnd,
              status: product.status,
              termYears: product.termYears,
            }),
          ),
        }),
      ),
      applications: detail.applications.map((application) =>
        compact({
          status: application.status,
          product: application.productName ?? application.productCode,
          createdDate: application.createdDate,
          issuedDate: application.issuedDate,
        }),
      ),
    }),
  );
}

/** list_clients: the clients the user looks after, those with a care signal first. */
export async function listClients(
  ctx: CrmToolContext,
  signal?: ListClientsQueryDto['signal'],
): Promise<string> {
  if (!hasClientBook(ctx.actor)) return JSON.stringify({ clients: [] });
  const page = await ctx.services.clientList.list(ctx.actor, {
    page: 1,
    pageSize: LIST_SIZE,
    ...(signal ? { signal } : {}),
  } as ListClientsQueryDto);
  const allowed = await ctx.services.gate.clients(
    page.items.map((row) => row.id),
  );
  const rows = page.items.filter((row) => allowed.has(row.id));
  ctx.reads.push({
    entity: 'client',
    id: null,
    meta: { list: signal ?? 'all', count: rows.length },
  });
  return JSON.stringify({
    total: rows.length < page.items.length ? rows.length : page.total,
    clients: rows.map((row) => {
      const { id, name, tier, activePolicies, nextDue, agents, ...rest } = row;
      const flags = Object.entries(rest)
        .filter(
          ([key, value]) =>
            value === true && !['manual', 'verified'].includes(key),
        )
        .map(([key]) => key);
      return compact({
        client: ctx.names.tokenFor('K', id, name),
        tier,
        activePolicies,
        nextPremiumDue: nextDue,
        agents: agents.map((agent) =>
          agentToken(ctx.names, agent.agentCode, agent.name),
        ),
        signals: flags,
      });
    }),
  });
}
