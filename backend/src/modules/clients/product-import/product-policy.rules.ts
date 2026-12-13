import { writesFor } from '../success-import/success-plan-context.rules.js';
import type { PlanContext } from '../success-import/success-plan-context.rules.js';
import type { PolicyState } from '../success-import/success-plan.types.js';

/** IMP-19: the insured person of a product is an LI of the policy. */
export function insureOnPolicy(
  ctx: PlanContext,
  state: PolicyState,
  insuredCode: string,
): void {
  if (
    insuredCode &&
    !state.clients.some(
      (link) =>
        link.clientCode === insuredCode && link.role === 'LI' && !link.endedAt,
    )
  ) {
    state.clients.push({
      clientCode: insuredCode,
      role: 'LI',
      source: 'PRODUCT',
    });
  }
  if (insuredCode) ctx.touched.add(insuredCode);
}

/**
 * The policy a product line belongs to, or undefined when it may not be written. A stored policy
 * the file does not list joins the plan here.
 */
export function policyOfProduct(
  ctx: PlanContext,
  policyNo: string,
): PolicyState | undefined {
  const { input } = ctx;
  const { uploader } = input;
  let state = ctx.states.get(policyNo);
  if (!state) {
    const existing = input.existingPolicies.get(policyNo);
    // Section 12.2: the policy is in this file, or already stored and the uploader's own. Decided
    // 13/12/2026: not a policy of their line, which is the downline agent's alone (CUS-7)
    if (
      !existing ||
      !(
        uploader.tenantWide ||
        existing.currentAgentCodes.some((code) => writesFor(uploader, code))
      )
    ) {
      return undefined;
    }
    state = {
      ...existing,
      products: existing.products.map((product) => ({ ...product })),
      clients: existing.clients.map((link) => ({ ...link })),
      agents: existing.agents.map((agent) => ({ ...agent })),
    };
    ctx.states.set(policyNo, state);
    ctx.plan.policies.push({ isNew: false, state });
  }
  return state;
}
