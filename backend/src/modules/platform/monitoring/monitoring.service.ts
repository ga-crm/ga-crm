import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../config/env.validation.js';
import {
  MetricsStore,
  MetricsUnavailable,
} from '../../../core/metrics/metrics-store.js';
import type {
  ChartDto,
  MonitoringDto,
  MonitoringSummaryDto,
} from './monitoring.dto.js';
import {
  CHARTS,
  SERVICE_QUERIES,
  SUMMARY_QUERIES,
  periodOf,
  roundValue,
  serviceStatuses,
  type MonitoringRange,
  type SummaryKey,
} from './monitoring.rules.js';

/**
 * Decided 17/12/2026 (owner): the numbers of Quản trị nền tảng > Giám sát hệ thống, read from
 * VictoriaMetrics. They hold no data of any GA or customer, so there is nothing to audit.
 */
@Injectable()
export class MonitoringService {
  private readonly log = new Logger(MonitoringService.name);

  constructor(private readonly config: ConfigService<Env, true>) {}

  async overview(
    range: MonitoringRange,
    now = Date.now(),
  ): Promise<MonitoringDto> {
    const period = periodOf(range, Math.floor(now / 1000));
    const empty = {
      range,
      step: period.step,
      services: [],
      summary: null,
      charts: [],
    };
    const url = this.config.get('METRICS_URL', { infer: true });
    if (!url) return { state: 'off', ...empty };
    const store = new MetricsStore(url);
    try {
      const [summary, services, charts] = await Promise.all([
        this.summary(store, period.end),
        this.services(store, period.end),
        this.charts(store, period),
      ]);
      return {
        state: 'ok',
        range,
        step: period.step,
        services,
        summary,
        charts,
      };
    } catch (error) {
      if (!(error instanceof MetricsUnavailable)) throw error;
      this.log.warn(`VictoriaMetrics did not answer: ${error.message}`);
      return { state: 'unreachable', ...empty };
    }
  }

  private async summary(
    store: MetricsStore,
    at: number,
  ): Promise<MonitoringSummaryDto> {
    const keys = Object.keys(SUMMARY_QUERIES) as SummaryKey[];
    const values = await Promise.all(
      keys.map(async (key) => {
        const [sample] = await store.instant(SUMMARY_QUERIES[key], at);
        return [key, roundValue(sample?.value ?? null)] as const;
      }),
    );
    return Object.fromEntries(values) as Record<SummaryKey, number | null>;
  }

  private async services(store: MetricsStore, at: number) {
    const [app, node, postgres, valkey] = await Promise.all([
      store.instant(SERVICE_QUERIES.app, at),
      store.instant(SERVICE_QUERIES.node, at),
      store.instant(SERVICE_QUERIES.postgres, at),
      store.instant(SERVICE_QUERIES.valkey, at),
    ]);
    return serviceStatuses({
      app,
      node: node[0]?.value ?? null,
      postgres: postgres[0]?.value ?? null,
      valkey,
    });
  }

  private charts(
    store: MetricsStore,
    period: { start: number; end: number; step: number; window: string },
  ): Promise<ChartDto[]> {
    return Promise.all(
      CHARTS.map(async (chart) => {
        const lines = await Promise.all(
          chart.lines.map(async (line) => {
            const result = await store.range(
              line.query(period.window),
              period.start,
              period.end,
              period.step,
            );
            return result.map((series) => ({
              name: line.by
                ? (series.labels[line.by] ?? '?')
                : (line.name ?? chart.key),
              points: series.points.map(
                ([time, value]) =>
                  [time, roundValue(value)] as [number, number | null],
              ),
            }));
          }),
        );
        return { key: chart.key, unit: chart.unit, series: lines.flat() };
      }),
    );
  }
}
