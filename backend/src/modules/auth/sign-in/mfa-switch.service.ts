import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

/**
 * USER-16: whether the platform still forces MFA set-up (decisions.md, 20/11/2026); null when the
 * switch has no row.
 */
export type MfaSwitch = (db: EntityManager) => Promise<boolean | null>;

/**
 * The switch lives in `platform_settings`, a table of the platform module, which sits above this
 * one and imports it. So this module declares what it reads and platform registers it at start-up
 * (docs/kien-truc-backend.md, section 6.2).
 */
@Injectable()
export class MfaSwitchService {
  private reader?: MfaSwitch;

  register(reader: MfaSwitch): void {
    this.reader = reader;
  }

  /** Null, as for a missing row, until the platform module has registered. */
  enforced(db: EntityManager): Promise<boolean | null> {
    return this.reader ? this.reader(db) : Promise.resolve(null);
  }
}
