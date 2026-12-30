import type {
  CatalogueValue,
  LeadTrackingRow,
  TrackingColumn,
  TrackingPeriods,
  TrackingTally,
} from './lead-tracking.types.js';

const emptyRow = (agentCode: string | null): LeadTrackingRow => ({
  agentCode,
  name: null,
  rank: null,
  working: false,
  total: 0,
  newToday: 0,
  newThisWeek: 0,
  newThisMonth: 0,
  contacted: 0,
  lateContact: 0,
  nextMissed: 0,
  interests: {},
  careStatuses: {},
  sources: {},
  results: {},
  otherSource: 0,
});

const GROUPS = ['interests', 'careStatuses', 'sources', 'results'] as const;

/** Adds one agent's tally, or another row, into a row. */
function add(into: LeadTrackingRow, from: TrackingTally | LeadTrackingRow) {
  for (const key of [
    'total',
    'newToday',
    'newThisWeek',
    'newThisMonth',
    'contacted',
    'lateContact',
    'nextMissed',
  ] as const)
    into[key] += from[key];
  for (const group of GROUPS) {
    const values =
      from[group] instanceof Map
        ? from[group]
        : new Map(Object.entries(from[group]));
    for (const [code, n] of values)
      into[group][code] = (into[group][code] ?? 0) + n;
  }
}

/**
 * Decided 15/12/2026 (owner): the sheet counts the leads received today, this week and this month
 * (LEAD-5 lead date). `today` is Vietnam's date (YYYY-MM-DD); the week starts on Monday.
 */
export function trackingPeriods(today: string): TrackingPeriods {
  const [year, month, day] = today.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  // Days since Monday: getUTCDay() counts from Sunday
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return {
    today,
    weekStart: date.toISOString().slice(0, 10),
    monthStart: `${today.slice(0, 7)}-01`,
  };
}

/** The sheet's columns: the values of the GA's catalogue still in use, in its order. */
export function trackingColumns(catalogue: readonly CatalogueValue[]) {
  const of = (kind: CatalogueValue['kind']): TrackingColumn[] =>
    catalogue
      .filter((item) => item.kind === kind && item.active && !item.mergedInto)
      .map(({ code, label }) => ({ code, label }));
  return {
    interests: of('interest'),
    careStatuses: of('care_status'),
    sources: of('source'),
  };
}

/**
 * Decided 13/12/2026 (owner): "Theo dõi lead theo nhân viên" laid out as the GA's sheet: a row per
 * working agent (with no lead too), one for the leads nobody holds, and the GA's totals. `names`
 * names the agents who stopped but still hold leads, who are off the picker.
 */
export function trackingSheet(
  columns: ReturnType<typeof trackingColumns>,
  working: readonly { agentCode: string; name: string; rank: string | null }[],
  tallies: readonly TrackingTally[],
  names: ReadonlyMap<string, string>,
) {
  const rows = new Map<string | null, LeadTrackingRow>();
  const row = (code: string | null) => {
    const found = rows.get(code) ?? emptyRow(code);
    rows.set(code, found);
    return found;
  };
  for (const agent of working)
    Object.assign(row(agent.agentCode), {
      name: agent.name,
      rank: agent.rank,
      working: true,
    });
  for (const tally of tallies) add(row(tally.code), tally);
  for (const item of rows.values())
    if (item.agentCode && !item.name)
      item.name = names.get(item.agentCode) ?? null;

  const listed = new Set(columns.sources.map((item) => item.code));
  for (const item of rows.values())
    item.otherSource =
      item.total -
      Object.entries(item.sources)
        .filter(([code]) => listed.has(code))
        .reduce((sum, [, n]) => sum + n, 0);
  const total = emptyRow(null);
  for (const item of rows.values()) {
    add(total, item);
    total.otherSource += item.otherSource;
  }
  // Leads nobody holds first, then whoever holds the most
  const items = [...rows.values()]
    .filter((item) => item.agentCode !== null || item.total > 0)
    .sort(
      (a, b) =>
        Number(b.agentCode === null) - Number(a.agentCode === null) ||
        b.total - a.total ||
        (a.name ?? '').localeCompare(b.name ?? '', 'vi'),
    );
  return { columns, total, items };
}
