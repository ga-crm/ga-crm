import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

/** Section 5.2, USER-9: the accounts of the GA that take a seat of the plan. */
export type SeatCounter = (db: EntityManager, tenantId: string) => Promise<number>;

/**
 * Seats are counted on `users`, which the users module owns, and users asks this module about the
 * plan. So this module declares what it needs and users registers it at start-up instead of being
 * imported (docs/kien-truc-backend.md, section 6.2).
 */
@Injectable()
export class SeatCountService {
  private counter?: SeatCounter;

  register(counter: SeatCounter): void {
    this.counter = counter;
  }

  count(db: EntityManager, tenantId: string): Promise<number> {
    if (!this.counter)
      throw new Error('Nothing has registered the seat count (users module)');
    return this.counter(db, tenantId);
  }
}
