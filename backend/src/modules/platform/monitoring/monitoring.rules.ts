/**
 * Decided 17/12/2026 (owner): what the Platform Admin's monitoring page shows (Quản trị nền tảng >
 * Giám sát hệ thống) and the VictoriaMetrics queries behind it. The page picks a period only; every
 * query is written here, never taken from a request.
 */
export const MONITORING_RANGES = ['1h', '24h', '7d'] as const;
export type MonitoringRange = (typeof MONITORING_RANGES)[number];

/** The period, the distance between two points (about 120 to 340 points) and the rate window. */
const PERIOD: Record<
  MonitoringRange,
  { seconds: number; step: number; window: string }
> = {
  '1h': { seconds: 3_600, step: 30, window: '2m' },
  '24h': { seconds: 86_400, step: 300, window: '10m' },
  '7d': { seconds: 604_800, step: 1_800, window: '1h' },
};

/**
 * The charts' period, ending now. Not rounded to the step: the status tiles and the summary are
 * read at the same `end`, which must be now, or a 7-day view would read the state of up to half an
 * hour ago.
 */
export const periodOf = (range: MonitoringRange, now: number) => {
  const { seconds, step, window } = PERIOD[range];
  return { start: now - seconds, end: now, step, window };
};

/** The processes of the app, which push their own numbers (core/metrics). */
export const APP_JOBS = ['api', 'realtime', 'worker', 'worker-heavy'] as const;
const APP = `job=~"${APP_JOBS.join('|')}"`;
/** The disk of the server: `/`, or Docker's own disk where `/` is not a disk (Docker Desktop). */
const DISK = 'mountpoint=~"/|/var/lib/docker",fstype!="tmpfs"';
/** The network cards that reach outside, not Docker's bridges. */
const NET = 'device=~"eth.*|ens.*|enp.*|eno.*"';

export const SUMMARY_QUERIES = {
  cpuPercent: '100 * (1 - avg(rate(node_cpu_seconds_total{mode="idle"}[5m])))',
  cpuCount: 'count(node_cpu_seconds_total{mode="idle"})',
  load1: 'max(node_load1)',
  memoryPercent:
    '100 * (1 - max(node_memory_MemAvailable_bytes) / max(node_memory_MemTotal_bytes))',
  memoryTotalBytes: 'max(node_memory_MemTotal_bytes)',
  diskPercent: `max(100 * (1 - node_filesystem_avail_bytes{${DISK}} / node_filesystem_size_bytes{${DISK}}))`,
  diskFreeBytes: `min(node_filesystem_avail_bytes{${DISK}})`,
  diskTotalBytes: `max(node_filesystem_size_bytes{${DISK}})`,
  uptimeSeconds: 'time() - max(node_boot_time_seconds)',
  databaseBytes: 'sum(pg_database_size_bytes)',
  failedJobs: 'sum(queue_jobs{state="failed"})',
} as const;
export type SummaryKey = keyof typeof SUMMARY_QUERIES;

/** What tells whether each part of the system answers. */
export const SERVICE_QUERIES = {
  /** A process that pushed in the last 2 minutes, with the time it started. */
  app: `max by (job) (last_over_time(process_start_time_seconds{${APP}}[2m]))`,
  node: 'max(up{job="node"})',
  postgres: 'max(pg_up)',
  valkey: 'max by (instance) (redis_up)',
} as const;

export const SERVICE_KEYS = [
  ...APP_JOBS,
  'postgres',
  'valkey',
  'valkey-queue',
  'node',
] as const;
export type ServiceKey = (typeof SERVICE_KEYS)[number];

export type ChartUnit =
  'percent' | 'bytes' | 'bytesPerSecond' | 'perSecond' | 'seconds' | 'count';

interface ChartSpec {
  key: string;
  unit: ChartUnit;
  /**
   * One query per line; `by` names the line after that label of each series it returns. At most
   * three lines, as the theme has three series colours.
   */
  lines: { name?: string; by?: string; query: (window: string) => string }[];
}

export const CHARTS: readonly ChartSpec[] = [
  {
    key: 'cpu',
    unit: 'percent',
    lines: [
      {
        name: 'cpu',
        query: (w) =>
          `100 * (1 - avg(rate(node_cpu_seconds_total{mode="idle"}[${w}])))`,
      },
    ],
  },
  {
    key: 'memory',
    unit: 'percent',
    lines: [{ name: 'memory', query: () => SUMMARY_QUERIES.memoryPercent }],
  },
  {
    key: 'network',
    unit: 'bytesPerSecond',
    lines: [
      {
        name: 'in',
        query: (w) =>
          `sum(rate(node_network_receive_bytes_total{${NET}}[${w}]))`,
      },
      {
        name: 'out',
        query: (w) =>
          `sum(rate(node_network_transmit_bytes_total{${NET}}[${w}]))`,
      },
    ],
  },
  {
    key: 'requests',
    unit: 'perSecond',
    lines: [
      {
        name: 'all',
        query: (w) =>
          `sum(rate(http_request_duration_seconds_count{job="api"}[${w}])) or vector(0)`,
      },
      {
        name: 'errors',
        query: (w) =>
          `sum(rate(http_request_duration_seconds_count{job="api",status="5xx"}[${w}])) or vector(0)`,
      },
    ],
  },
  {
    key: 'latency',
    unit: 'seconds',
    lines: [
      {
        name: 'p95',
        query: (w) =>
          `histogram_quantile(0.95, sum by (le) (rate(http_request_duration_seconds_bucket{job="api"}[${w}])))`,
      },
    ],
  },
  // At most three lines a chart (the theme has three series colours): the two workers are one line
  {
    key: 'processMemory',
    unit: 'bytes',
    lines: [
      {
        name: 'api',
        query: () => 'max(process_resident_memory_bytes{job="api"})',
      },
      {
        name: 'realtime',
        query: () => 'max(process_resident_memory_bytes{job="realtime"})',
      },
      {
        name: 'workers',
        query: () =>
          'sum(process_resident_memory_bytes{job=~"worker|worker-heavy"})',
      },
    ],
  },
  {
    key: 'eventLoop',
    unit: 'seconds',
    lines: [
      {
        name: 'api',
        query: () => 'max(nodejs_eventloop_lag_p99_seconds{job="api"})',
      },
      {
        name: 'realtime',
        query: () => 'max(nodejs_eventloop_lag_p99_seconds{job="realtime"})',
      },
      {
        name: 'workers',
        query: () =>
          'max(nodejs_eventloop_lag_p99_seconds{job=~"worker|worker-heavy"})',
      },
    ],
  },
  {
    key: 'database',
    unit: 'count',
    lines: [
      { name: 'connections', query: () => 'sum(pg_stat_activity_count)' },
    ],
  },
  {
    key: 'valkey',
    unit: 'bytes',
    lines: [
      {
        by: 'instance',
        query: () => 'max by (instance) (redis_memory_used_bytes)',
      },
    ],
  },
  {
    key: 'queues',
    unit: 'count',
    lines: [
      {
        name: 'waiting',
        query: () => 'sum(queue_jobs{state=~"wait|delayed"})',
      },
      { name: 'active', query: () => 'sum(queue_jobs{state="active"})' },
    ],
  },
];

export interface ServiceStatus {
  key: ServiceKey;
  up: boolean;
  /** When an app process started, in unix seconds; null for the others. */
  startedAt: number | null;
}

/** Whether each part answers, from the service queries' results. */
export function serviceStatuses(results: {
  app: { labels: Record<string, string>; value: number | null }[];
  node: number | null;
  postgres: number | null;
  valkey: { labels: Record<string, string>; value: number | null }[];
}): ServiceStatus[] {
  const started = new Map(
    results.app.map((sample) => [sample.labels.job, sample.value]),
  );
  const valkey = new Map(
    results.valkey.map((sample) => [sample.labels.instance, sample.value]),
  );
  return SERVICE_KEYS.map((key) => {
    if ((APP_JOBS as readonly string[]).includes(key)) {
      const at = started.get(key) ?? null;
      return { key, up: at !== null, startedAt: at };
    }
    const value =
      key === 'node'
        ? results.node
        : key === 'postgres'
          ? results.postgres
          : (valkey.get(key) ?? null);
    return { key, up: value === 1, startedAt: null };
  });
}

/** Keeps three significant digits, which is all a chart or a tile shows. */
export const roundValue = (value: number | null): number | null =>
  value === null ? null : Number(value.toPrecision(3));
