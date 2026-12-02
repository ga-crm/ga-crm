import { Global, Module } from '@nestjs/common';
import { QueueService } from './queue.service.js';

/** Global, so any module's `.job.ts` can declare its processors and schedulers. */
@Global()
@Module({ providers: [QueueService], exports: [QueueService] })
export class QueueModule {}
