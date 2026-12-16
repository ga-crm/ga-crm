/**
 * Reads VictoriaMetrics (METRICS_URL) through its Prometheus query API, for the monitoring page.
 * Queries come from code only, never from a request.
 */
export interface MetricSample {
  labels: Record<string, string>;
  value: number | null;
}

export interface MetricSeries {
  labels: Record<string, string>;
  /** [unix seconds, value]; a value that is not a number is null. */
  points: [number, number | null][];
}

/** VictoriaMetrics did not answer, or answered with an error. */
export class MetricsUnavailable extends Error {}

interface PromResponse<T> {
  status: string;
  data?: { result: T[] };
  error?: string;
}

const number = (value: string): number | null => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

export class MetricsStore {
  constructor(
    private readonly base: string,
    private readonly timeoutMs = 5_000,
  ) {}

  async instant(query: string, at: number): Promise<MetricSample[]> {
    const result = await this.get<{
      metric: Record<string, string>;
      value: [number, string];
    }>('/api/v1/query', { query, time: String(at) });
    return result.map(({ metric, value }) => ({
      labels: metric,
      value: number(value[1]),
    }));
  }

  async range(
    query: string,
    start: number,
    end: number,
    step: number,
  ): Promise<MetricSeries[]> {
    const result = await this.get<{
      metric: Record<string, string>;
      values: [number, string][];
    }>('/api/v1/query_range', {
      query,
      start: String(start),
      end: String(end),
      step: String(step),
    });
    return result.map(({ metric, values }) => ({
      labels: metric,
      points: values.map(([time, value]) => [time, number(value)]),
    }));
  }

  private async get<T>(
    path: string,
    params: Record<string, string>,
  ): Promise<T[]> {
    const url = new URL(path, this.base);
    for (const [key, value] of Object.entries(params))
      url.searchParams.set(key, value);
    let body: PromResponse<T>;
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      body = (await response.json()) as PromResponse<T>;
    } catch (error) {
      throw new MetricsUnavailable((error as Error).message);
    }
    if (body.status !== 'success' || !body.data)
      throw new MetricsUnavailable(body.error ?? 'query failed');
    return body.data.result;
  }
}
