import { Injectable } from '@nestjs/common';
import { QueueService } from '../queue/queue.service.js';
import type { QueueName } from '../queue/queues.js';
import type { OutboxMessageData } from './outbox.queries.js';

/** Handles one relayed message; must be idempotent, since a job may run twice (section 5.5). */
export type OutboxHandler = (message: OutboxMessageData) => Promise<unknown>;

/**
 * Which queue each outbox topic goes to, and who handles it. Core knows no module, so each module
 * declares its topics when it starts (`consume` in the `onModuleInit` of its `.job.ts`), as it
 * declares its queue processors. The relay only takes rows of topics declared here.
 */
@Injectable()
export class OutboxTopics {
  private readonly routes = new Map<
    string,
    { queue: QueueName; handler: OutboxHandler }
  >();

  constructor(private readonly queues: QueueService) {}

  /** Sends the topic's rows to `queue`, where `handler` runs them as jobs named after the topic. */
  consume(topic: string, queue: QueueName, handler: OutboxHandler): void {
    if (this.routes.has(topic))
      throw new Error(`Outbox topic ${topic} is declared twice`);
    this.routes.set(topic, { queue, handler });
    this.queues.process(queue, topic, (job) =>
      handler(job.data as OutboxMessageData),
    );
  }

  topics(): string[] {
    return [...this.routes.keys()];
  }

  queueOf(topic: string): QueueName {
    const route = this.routes.get(topic);
    if (!route) throw new Error(`Outbox topic ${topic} is not declared`);
    return route.queue;
  }

  /**
   * Runs a message's handler in this process, without the queue. For tests, which drain the outbox
   * where they stand (backend/test/support/outbox.ts) instead of waiting for a worker.
   */
  handleHere(message: OutboxMessageData): Promise<unknown> {
    const route = this.routes.get(message.topic);
    if (!route)
      throw new Error(`Outbox topic ${message.topic} is not declared`);
    return route.handler(message);
  }
}
