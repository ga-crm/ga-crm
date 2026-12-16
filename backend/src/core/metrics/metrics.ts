import { hostname } from 'node:os';
import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { Gauge, Histogram, Registry, collectDefaultMetrics } from 'prom-client';

/**
 * Decided 17/12/2026 (owner): the numbers each process of the backend gives the monitoring page of
 * the Platform Admin (Quản trị nền tảng > Giám sát hệ thống). Every process pushes them to
 * VictoriaMetrics (METRICS_URL) instead of opening a /metrics route, so nothing about the servers
 * is reachable from the internet and nothing needs to reach into the processes. No personal data:
 * routes are recorded as their pattern (`/api/v1/leads/:id`), never with the ids in them.
 */
export type MetricsJob = 'api' | 'realtime' | 'worker' | 'worker-heavy';

/** How often a process pushes; the charts are no finer than 30 seconds. */
export const PUSH_EVERY_MS = 15_000;

const registry = new Registry();

const httpDuration = new Histogram({
  name: 'http_request_duration_seconds',
  help: 'Time to answer an API request, by route pattern and status class',
  labelNames: ['method', 'route', 'status'] as const,
  buckets: [0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [registry],
});

/** Times every API request; the route is the pattern Express matched, never the path itself. */
export function httpMetricsMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const end = httpDuration.startTimer();
  res.once('finish', () => {
    const pattern = (req.route as { path?: unknown } | undefined)?.path;
    end({
      method: req.method,
      route:
        typeof pattern === 'string' ? `${req.baseUrl}${pattern}` : 'unmatched',
      status: `${Math.floor(res.statusCode / 100)}xx`,
    });
  });
  next();
}

/** A number read when the process pushes, such as the jobs waiting in each queue. */
export function addGauge<Label extends string>(options: {
  name: string;
  help: string;
  labelNames: readonly Label[];
  collect: (gauge: Gauge<Label>) => Promise<void>;
}): void {
  new Gauge<Label>({
    name: options.name,
    help: options.help,
    labelNames: options.labelNames,
    registers: [registry],
    async collect() {
      await options.collect(this);
    },
  });
}

/** VictoriaMetrics' import route, with the process named on every series it receives. */
export function pushUrl(
  base: string,
  job: MetricsJob,
  instance: string,
): string {
  const url = new URL('/api/v1/import/prometheus', base);
  url.searchParams.append('extra_label', `job=${job}`);
  url.searchParams.append('extra_label', `instance=${instance}`);
  return url.toString();
}

/**
 * Starts pushing this process's numbers every PUSH_EVERY_MS, with Node's own (memory, CPU, event
 * loop). Without METRICS_URL it does nothing. A push that fails is logged once until one succeeds
 * again, and never stops the process. Returns the function that stops it.
 */
export function startMetricsPush(
  url: string | undefined,
  job: MetricsJob,
): () => void {
  if (!url) return () => undefined;
  const log = new Logger('Metrics');
  collectDefaultMetrics({ register: registry });
  const target = pushUrl(url, job, hostname());
  let failing = false;
  const push = async (): Promise<void> => {
    try {
      const response = await fetch(target, {
        method: 'POST',
        headers: { 'content-type': registry.contentType },
        body: await registry.metrics(),
        signal: AbortSignal.timeout(5_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      if (failing) log.log('Metrics reach VictoriaMetrics again');
      failing = false;
    } catch (error) {
      if (!failing)
        log.warn(`Cannot push metrics to ${url}: ${(error as Error).message}`);
      failing = true;
    }
  };
  void push();
  const timer = setInterval(() => void push(), PUSH_EVERY_MS);
  timer.unref();
  return () => clearInterval(timer);
}
