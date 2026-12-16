import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { statfs } from 'node:fs/promises';
import type { Env } from '../../config/env.validation.js';

export interface DiskStatus {
  /** False when nothing is checked: files are in real S3, or this is not production. */
  checked: boolean;
  path: string | null;
  totalBytes: number | null;
  freeBytes: number | null;
  freePercent: number | null;
  minFreePercent: number;
  low: boolean;
}

/** How long one reading of the disk is reused: uploads must not each ask the kernel. */
const CACHE_MS = 30_000;

/**
 * Decided 17/12/2026: the room left on the disk that holds uploaded files when the object storage
 * runs on this machine (MinIO beside PostgreSQL). Uploads stop before the disk fills, and the
 * Platform Admin sees the reading.
 */
@Injectable()
export class DiskSpace {
  private readonly logger = new Logger(DiskSpace.name);
  private readonly path: string | null;
  private readonly minFreePercent: number;
  private last: { at: number; status: DiskStatus } | null = null;

  constructor(config: ConfigService<Env, true>) {
    const endpoint = config.get('S3_ENDPOINT', { infer: true });
    const local = !!endpoint && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(endpoint).hostname);
    const production = config.get('NODE_ENV', { infer: true }) === 'production';
    this.path = config.get('STORAGE_DISK_PATH', { infer: true }) ?? (production && local ? '/' : null);
    this.minFreePercent = config.get('STORAGE_MIN_FREE_PERCENT', { infer: true });
  }

  async status(now = Date.now()): Promise<DiskStatus> {
    if (this.last && now - this.last.at < CACHE_MS) return this.last.status;
    const status = await this.read();
    if (status.low && !this.last?.status.low)
      this.logger.error(`Disk ${status.path} has ${status.freePercent}% free; note image uploads are stopped`);
    this.last = { at: now, status };
    return status;
  }

  private async read(): Promise<DiskStatus> {
    const empty = { checked: false, path: this.path, totalBytes: null, freeBytes: null, freePercent: null, minFreePercent: this.minFreePercent, low: false };
    if (!this.path) return empty;
    try {
      const disk = await statfs(this.path);
      const totalBytes = disk.blocks * disk.bsize;
      const freeBytes = disk.bavail * disk.bsize;
      const freePercent = totalBytes > 0 ? Math.round((freeBytes / totalBytes) * 1000) / 10 : 0;
      return { ...empty, checked: true, totalBytes, freeBytes, freePercent, low: freePercent < this.minFreePercent };
    } catch (error) {
      // An unreadable path is a set-up mistake: say so, and do not stop uploads for it
      this.logger.warn(`Cannot read disk ${this.path}: ${String(error)}`);
      return empty;
    }
  }
}
