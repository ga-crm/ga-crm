import type { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.validation.js';
import { DiskSpace } from './disk-space.js';

const configOf = (values: Partial<Env>) =>
  ({ get: (key: keyof Env) => values[key] }) as unknown as ConfigService<Env, true>;

describe('disk space of a local object storage (decided 17/12/2026)', () => {
  it('reads the disk in production when MinIO runs on this machine', async () => {
    const disk = new DiskSpace(configOf({ NODE_ENV: 'production', S3_ENDPOINT: 'http://127.0.0.1:9000', STORAGE_MIN_FREE_PERCENT: 15 }));
    const status = await disk.status();
    expect(status.checked).toBe(true);
    expect(status.path).toBe('/');
    expect(status.freePercent).toBeGreaterThanOrEqual(0);
  });

  it('is low below the floor, and reuses one reading for 30 seconds', async () => {
    const disk = new DiskSpace(configOf({ NODE_ENV: 'development', STORAGE_DISK_PATH: '/', STORAGE_MIN_FREE_PERCENT: 90 }));
    const first = await disk.status(1_000);
    expect(first.low).toBe((first.freePercent ?? 100) < 90);
    expect(await disk.status(20_000)).toBe(first);
    expect(await disk.status(40_000)).not.toBe(first);
  });

  it('checks nothing with real S3 or in development, and never stops uploads for a bad path', async () => {
    expect((await new DiskSpace(configOf({ NODE_ENV: 'production', S3_ENDPOINT: undefined, STORAGE_MIN_FREE_PERCENT: 15 })).status()).checked).toBe(false);
    expect((await new DiskSpace(configOf({ NODE_ENV: 'development', S3_ENDPOINT: 'http://localhost:9000', STORAGE_MIN_FREE_PERCENT: 15 })).status()).checked).toBe(false);
    const missing = await new DiskSpace(configOf({ NODE_ENV: 'production', STORAGE_DISK_PATH: '/no/such/disk', STORAGE_MIN_FREE_PERCENT: 15 })).status();
    expect(missing).toMatchObject({ checked: false, low: false });
  });
});
