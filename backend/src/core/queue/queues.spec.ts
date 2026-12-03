import { describe, expect, it } from 'vitest';
import { QUEUES, queueRedisUrl, servedQueues } from './queues.js';

describe('Queues (docs/thiet-ke-he-thong.md section 8)', () => {
  it('a worker serves every queue of the worker process unless --queues names some', () => {
    expect(servedQueues(['node', 'dist/worker.js'])).toEqual(
      Object.entries(QUEUES)
        .filter(([, spec]) => spec.process === 'worker')
        .map(([name]) => name),
    );
    expect(
      servedQueues(['node', 'worker.js', '--queues=reminders, ai']),
    ).toEqual(['reminders', 'ai']);
  });

  it('worker-heavy queues run only where named, except in development where one worker serves all', () => {
    expect(QUEUES.imports.process).toBe('worker-heavy');
    expect(servedQueues(['node', 'dist/worker.js'])).not.toContain('imports');
    expect(servedQueues(['dist/worker.js', '--queues=imports'])).toEqual([
      'imports',
    ]);
    expect(servedQueues(['dist/worker.js'], 'development')).toEqual(
      Object.keys(QUEUES),
    );
    expect(servedQueues(['dist/worker.js'], 'test')).not.toContain('imports');
  });

  it('an unknown or empty --queues stops the process instead of serving nothing', () => {
    expect(() => servedQueues(['--queues=remindrs'])).toThrow(/remindrs/);
    expect(() => servedQueues(['--queues='])).toThrow(/none named/);
  });

  it('section 7: production needs a queue Redis of its own; development borrows the cache', () => {
    expect(
      queueRedisUrl({
        NODE_ENV: 'development',
        REDIS_URL: 'redis://cache:6379',
      }),
    ).toBe('redis://cache:6379');
    expect(
      queueRedisUrl({
        NODE_ENV: 'production',
        REDIS_URL: 'redis://cache:6379',
        QUEUE_REDIS_URL: 'redis://queue:6379',
      }),
    ).toBe('redis://queue:6379');
    expect(() =>
      queueRedisUrl({
        NODE_ENV: 'production',
        REDIS_URL: 'redis://cache:6379',
      }),
    ).toThrow(/QUEUE_REDIS_URL/);
    expect(() => queueRedisUrl({ NODE_ENV: 'development' })).toThrow(
      /REDIS_URL/,
    );
  });
});
