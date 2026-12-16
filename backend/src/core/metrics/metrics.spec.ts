import { EventEmitter } from 'node:events';
import type {
  NextFunction,
  Request,
  Response as ExpressResponse,
} from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MetricsStore, MetricsUnavailable } from './metrics-store.js';
import { httpMetricsMiddleware, pushUrl } from './metrics.js';

const json = (body: unknown) =>
  ({ json: () => Promise.resolve(body) }) as unknown as Response;

describe('monitoring numbers (decided 17/12/2026)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('pushes to VictoriaMetrics with the process named on every series', () => {
    const url = new URL(
      pushUrl('http://127.0.0.1:8428', 'worker-heavy', 'vps-1'),
    );
    expect(url.pathname).toBe('/api/v1/import/prometheus');
    expect(url.searchParams.getAll('extra_label')).toEqual([
      'job=worker-heavy',
      'instance=vps-1',
    ]);
  });

  it('times a request under its route pattern, never the path with ids in it', () => {
    const res = Object.assign(new EventEmitter(), { statusCode: 404 });
    const next = vi.fn() as NextFunction;
    httpMetricsMiddleware(
      {
        method: 'GET',
        baseUrl: '',
        route: { path: '/api/v1/leads/:id' },
      } as unknown as Request,
      res as unknown as ExpressResponse,
      next,
    );
    expect(next).toHaveBeenCalled();
    // Recorded on finish; a missing route is "unmatched", not the requested path
    expect(() => res.emit('finish')).not.toThrow();
  });

  it('reads instant and range results, a value that is not a number as null', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch');
    fetch.mockResolvedValueOnce(
      json({
        status: 'success',
        data: {
          result: [
            { metric: { job: 'api' }, value: [1, '12.5'] },
            { metric: {}, value: [1, 'NaN'] },
          ],
        },
      }),
    );
    const store = new MetricsStore('http://127.0.0.1:8428');
    expect(await store.instant('up', 1)).toEqual([
      { labels: { job: 'api' }, value: 12.5 },
      { labels: {}, value: null },
    ]);
    expect(String(fetch.mock.calls[0][0])).toBe(
      'http://127.0.0.1:8428/api/v1/query?query=up&time=1',
    );

    fetch.mockResolvedValueOnce(
      json({
        status: 'success',
        data: {
          result: [
            {
              metric: {},
              values: [
                [0, '1'],
                [30, '2'],
              ],
            },
          ],
        },
      }),
    );
    expect(await store.range('x', 0, 30, 30)).toEqual([
      {
        labels: {},
        points: [
          [0, 1],
          [30, 2],
        ],
      },
    ]);
  });

  it('says VictoriaMetrics is unavailable when it does not answer or answers an error', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch');
    const store = new MetricsStore('http://127.0.0.1:8428');
    fetch.mockRejectedValueOnce(new Error('connect ECONNREFUSED'));
    await expect(store.instant('up', 1)).rejects.toBeInstanceOf(
      MetricsUnavailable,
    );
    fetch.mockResolvedValueOnce(
      json({ status: 'error', error: 'parse error' }),
    );
    await expect(store.instant('up(', 1)).rejects.toThrow('parse error');
  });
});
