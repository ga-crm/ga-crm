import { addGauge } from '../metrics/metrics.js';
import type { QueueService } from './queue.service.js';

/**
 * Decided 17/12/2026: the jobs in each queue by state (wait, active, delayed, failed), read each
 * time the process pushes its numbers, for the monitoring page of the Platform Admin.
 */
export function watchQueues(queues: QueueService): void {
  addGauge({
    name: 'queue_jobs',
    help: 'Jobs in each background queue, by state',
    labelNames: ['queue', 'state'] as const,
    async collect(gauge) {
      gauge.reset();
      for (const { queue, counts } of await queues.jobCounts())
        for (const [state, count] of Object.entries(counts))
          gauge.set({ queue, state }, count);
    },
  });
}
