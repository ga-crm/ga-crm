import './config/load-env.side-effect.js';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { Env } from './config/env.validation.js';
import { startMetricsPush } from './core/metrics/metrics.js';
import { watchQueues } from './core/queue/queue-metrics.js';
import { QueueService } from './core/queue/queue.service.js';
import { QUEUES, servedQueues } from './core/queue/queues.js';
import {
  RealtimeService,
  RedisPublisher,
} from './modules/realtime/realtime.api.js';
import { WorkerModule } from './worker.module.js';

/**
 * The worker processes (docs/thiet-ke-he-thong.md sections 2.1 and 8): runs the BullMQ processors
 * and schedulers of the queues it serves, `--queues=a,b`, or by default every queue of the
 * `worker` process (in development every queue). worker-heavy is the same entry with
 * `--queues=imports`. No HTTP port. Events for browsers go through Redis to the sockets the API
 * holds.
 */
async function bootstrap(): Promise<void> {
  const log = new Logger('Worker');
  // Before booting, so a mistyped queue name stops the process at once
  const served = servedQueues(process.argv, process.env.NODE_ENV);
  const app = await NestFactory.createApplicationContext(WorkerModule);
  const config = app.get<ConfigService<Env, true>>(ConfigService);

  const redisUrl = config.get('REDIS_URL', { infer: true });
  const publisher = redisUrl ? new RedisPublisher(redisUrl) : undefined;
  if (publisher) app.get(RealtimeService).attach(publisher.server);
  else
    log.warn(
      'REDIS_URL is not set: what background jobs announce does not reach the browsers',
    );

  const queues = app.get(QueueService);
  await queues.start(served);

  // Decided 17/12/2026: the numbers of the monitoring page. worker-heavy serves only its own
  // queues; the worker that serves the others also reports how many jobs wait in every queue.
  const heavy = served.every((name) => QUEUES[name].process === 'worker-heavy');
  const metricsUrl = config.get('METRICS_URL', { infer: true });
  if (metricsUrl && !heavy) watchQueues(queues);
  const stopMetrics = startMetricsPush(
    metricsUrl,
    heavy ? 'worker-heavy' : 'worker',
  );

  // Section 8.2: on SIGTERM the running jobs finish first, then the connections close
  let stopping: Promise<void> | undefined;
  const stop = (signal: string) =>
    (stopping ??= (async () => {
      log.log(`${signal} received: waiting for running jobs`);
      stopMetrics();
      await queues.close();
      await app.close();
      await publisher?.close();
      log.log('Worker stopped');
    })());
  for (const signal of ['SIGTERM', 'SIGINT'] as const)
    process.once(signal, () => {
      stop(signal).then(
        () => process.exit(0),
        (error: unknown) => {
          log.error(`Worker did not stop cleanly: ${String(error)}`);
          process.exit(1);
        },
      );
    });
  log.log(`Worker started: queues ${served.join(', ')}`);
}
await bootstrap();
