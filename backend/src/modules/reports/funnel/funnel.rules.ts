import { campaignCosts } from '../../campaigns/campaigns.api.js';
import { addMetrics } from '../shared/report-tree.rules.js';
import type { Metrics, ReportRow } from '../shared/report-tree.rules.js';
import type { FunnelGroup } from './funnel.constants.js';

/** R3: one group of leads down the funnel, as read. */
export interface FunnelGroupRow {
  key: string | null;
  leads: number;
  contacted: number;
  opportunity: number;
  won: number;
  linked: number;
  issued: number;
  applicationNos: string[];
}

/** What the funnel rows are labelled and priced with. */
export interface FunnelContext {
  groupBy: FunnelGroup;
  /** The lead sources of the GA's catalogue, for their labels. */
  options: readonly { kind: string; code: string; label: string }[];
  campaignOf: ReadonlyMap<string, { name: string; budgetVnd: string | null }>;
  /** APE of each issued application. */
  apeOf: ReadonlyMap<string, number>;
  /** Campaign costs are for whoever sees every lead, as on the campaign page. */
  seesAll: boolean;
}

/** R3: the label of a row: the source's label, the campaign's name, or the value itself. */
function labelOf(id: string | null, context: FunnelContext): string | null {
  const { groupBy, options, campaignOf } = context;
  if (!id) return null;
  if (groupBy === 'source')
    return (
      options.find((option) => option.kind === 'source' && option.code === id)
        ?.label ?? id
    );
  if (groupBy === 'campaign') return campaignOf.get(id)?.name ?? id;
  return id;
}

/** R3: one row per group, largest first, with the campaign costs when they may be shown. */
export function funnelRows(
  groups: readonly FunnelGroupRow[],
  context: FunnelContext,
): ReportRow[] {
  const { groupBy, campaignOf, apeOf, seesAll } = context;
  return groups
    .map((group) => {
      const id = group.key;
      const values: Metrics = {
        leads: group.leads,
        contacted: group.contacted,
        opportunity: group.opportunity,
        won: group.won,
        linked: group.linked,
        issued: group.issued,
        issuedApeVnd: group.applicationNos.reduce(
          (sum, no) => sum + (apeOf.get(no) ?? 0),
          0,
        ),
      };
      const budget = id ? campaignOf.get(id)?.budgetVnd : null;
      if (seesAll && budget !== undefined && budget !== null) {
        values.budgetVnd = Number(budget);
        const costs = campaignCosts(
          values.budgetVnd,
          group.leads,
          group.issued,
        );
        if (costs.perLeadVnd !== null) values.perLeadVnd = costs.perLeadVnd;
        if (costs.perIssuedVnd !== null)
          values.perIssuedVnd = costs.perIssuedVnd;
      }
      return {
        key: `${groupBy}:${id ?? 'NONE'}`,
        kind: 'item' as const,
        agentCode: null,
        name: labelOf(id, context),
        groupKind: null,
        depth: 0,
        parentKey: null,
        values,
      };
    })
    .sort((a, b) => (b.values.leads ?? 0) - (a.values.leads ?? 0));
}

/** R3: the total of the rows; budgets and costs per lead do not add up. */
export function funnelTotal(rows: readonly ReportRow[]): Metrics {
  const total: Metrics = {};
  for (const row of rows) {
    const {
      budgetVnd: _budget,
      perLeadVnd: _lead,
      perIssuedVnd: _issued,
      ...additive
    } = row.values;
    addMetrics(total, additive);
  }
  return total;
}
