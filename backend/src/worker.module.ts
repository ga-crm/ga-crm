import { Module } from '@nestjs/common';
import { FEATURE_MODULES, INFRASTRUCTURE_MODULES } from './app.features.js';

/**
 * The worker process (worker.ts, docs/thiet-ke-he-thong.md section 2.1): the same modules as the
 * API, because the `.job.ts` processors call their services, but booted as an application context
 * with no HTTP server, no socket gateway and no guards. Controllers are instantiated by Nest and
 * never served.
 */
@Module({ imports: [...INFRASTRUCTURE_MODULES, ...FEATURE_MODULES] })
export class WorkerModule {}
