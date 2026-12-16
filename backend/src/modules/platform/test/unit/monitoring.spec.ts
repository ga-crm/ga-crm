import type { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../../../config/env.validation.js';
import {
  CHARTS,
  periodOf,
  roundValue,
  serviceStatuses,
} from '../../monitoring/monitoring.rules.js';
import { MonitoringService } from '../../monitoring/monitoring.service.js';

const config = (url?: string) =>
  ({ get: () => url }) as unknown as ConfigService<Env, true>;

describe('Platform monitoring (decided 17/12/2026)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reads each period up to now, with fewer points the longer it is', () => {
    expect(periodOf('1h', 10_000)).toEqual({
      start: 6_400,
      end: 10_000,
      step: 30,
      window: '2m',
    });
    expect(periodOf('24h', 100_000).step).toBe(300);
    expect(periodOf('7d', 700_000)).toMatchObject({
      end: 700_000,
      step: 1_800,
      window: '1h',
    });
  });

  it('draws at most three lines a chart, one per series colour of the theme', () => {
    for (const chart of CHARTS)
      expect(chart.lines.length).toBeLessThanOrEqual(3);
    const cpu = CHARTS.find((chart) => chart.key === 'cpu')!;
    expect(cpu.lines[0].query('10m')).toContain('[10m]');
  });

  it('a process is up when it pushed lately, a scraped service when it answers 1', () => {
    const statuses = serviceStatuses({
      app: [{ labels: { job: 'api' }, value: 1_765_900_000 }],
      node: 1,
      postgres: 0,
      valkey: [{ labels: { instance: 'valkey' }, value: 1 }],
    });
    expect(
      Object.fromEntries(statuses.map((item) => [item.key, item.up])),
    ).toEqual({
      api: true,
      realtime: false,
      worker: false,
      'worker-heavy': false,
      postgres: false,
      valkey: true,
      'valkey-queue': false,
      node: true,
    });
    expect(statuses[0].startedAt).toBe(1_765_900_000);
  });

  it('keeps three significant digits', () => {
    expect(roundValue(12.3456)).toBe(12.3);
    expect(roundValue(8_321_429_504)).toBe(8_320_000_000);
    expect(roundValue(null)).toBeNull();
  });

  it('says monitoring is off without METRICS_URL, and unreachable when it does not answer', async () => {
    expect((await new MonitoringService(config()).overview('1h')).state).toBe(
      'off',
    );
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(
      new Error('connect ECONNREFUSED'),
    );
    const unreachable = await new MonitoringService(
      config('http://127.0.0.1:8428'),
    ).overview('24h');
    expect(unreachable).toMatchObject({
      state: 'unreachable',
      range: '24h',
      step: 300,
      charts: [],
    });
  });

  it('gives every status, figure and chart when VictoriaMetrics answers', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = new URL(String(input));
      const result = url.pathname.endsWith('query_range')
        ? [{ metric: { job: 'api' }, values: [[1, '0.5']] }]
        : [{ metric: { job: 'api', instance: 'valkey' }, value: [1, '1'] }];
      return Promise.resolve({
        json: () => Promise.resolve({ status: 'success', data: { result } }),
      } as Response);
    });
    const data = await new MonitoringService(
      config('http://127.0.0.1:8428'),
    ).overview('1h', 3_600_000);
    expect(data.state).toBe('ok');
    expect(data.summary?.cpuPercent).toBe(1);
    expect(data.services.find((item) => item.key === 'api')?.up).toBe(true);
    expect(data.charts.map((chart) => chart.key)).toEqual(
      CHARTS.map((chart) => chart.key),
    );
    expect(data.charts[0].series[0]).toEqual({
      name: 'cpu',
      points: [[1, 0.5]],
    });
  });
});
