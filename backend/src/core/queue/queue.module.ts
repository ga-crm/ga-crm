import { Global, Module } from '@nestjs/common';
import { JobRetryJob } from './job-retry.job.js';
import { QueueService } from './queue.service.js';

/**
 * Global, so any module's `.job.ts` can declare its processors and schedulers. Also runs the
 * retries asked for from the Platform Admin's console (`JobRetryJob`, section 8.2).
 */
@Global()
@Module({ providers: [QueueService, JobRetryJob], exports: [QueueService] })
export class QueueModule {}
