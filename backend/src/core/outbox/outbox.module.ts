import { Global, Module } from '@nestjs/common';
import { OutboxRelayJob } from './outbox-relay.job.js';
import { OutboxTopics } from './outbox-topics.service.js';

/**
 * Section 5.4: the outbox relay and the topic routes. Global, so any module's `.job.ts` can declare
 * the topics it handles. Writing a row is `enqueue` (core/persistence/outbox.ts), in the caller's
 * transaction.
 */
@Global()
@Module({
  providers: [OutboxTopics, OutboxRelayJob],
  exports: [OutboxTopics, OutboxRelayJob],
})
export class OutboxModule {}
