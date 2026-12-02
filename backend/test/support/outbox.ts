import type { INestApplicationContext } from '@nestjs/common';
import { OutboxRelayJob } from '../../src/core/outbox/outbox-relay.job.js';
import { OutboxTopics } from '../../src/core/outbox/outbox-topics.service.js';
import type { OutboxMessageData } from '../../src/core/outbox/outbox.queries.js';

/**
 * What the worker does after a request (docs/thiet-ke-he-thong.md sections 2.2 and 5.4), done
 * here and now: relays the waiting outbox rows with the real relay, then runs each topic's handler
 * in this process instead of adding a BullMQ job. A test calls it after a request whose background
 * effect (a notification) it checks. Repeats until nothing is left, since a handler may write
 * outbox rows of its own; returns how many messages ran.
 */
export async function drainOutbox(app: INestApplicationContext): Promise<number> {
  const relay = app.get(OutboxRelayJob);
  const topics = app.get(OutboxTopics);
  let handled = 0;
  for (let round = 0; round < 10; round++) {
    const messages: OutboxMessageData[] = [];
    await relay.relay(async (message) => {
      messages.push(message);
    });
    if (messages.length === 0) return handled;
    for (const message of messages) await topics.handleHere(message);
    handled += messages.length;
  }
  throw new Error('drainOutbox: the outbox was not empty after 10 rounds');
}
