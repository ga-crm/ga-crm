import { Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import type { Actor } from '../../../common/rbac.js';
import { PlatformDb } from '../../../core/tenancy/platform-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { MfaSwitchService } from '../../auth/auth.api.js';
import type { PlatformSettingsDto } from './platform-settings.dto.js';
import {
  platformSettingsRow,
  writePlatformSettings,
} from './platform-settings.queries.js';

/** USER-16: what the Platform Admin decides for every GA at once. */
@Injectable()
export class PlatformSettingsService implements OnModuleInit {
  constructor(
    private readonly platformDb: PlatformDb,
    private readonly audit: AuditService,
    private readonly mfaSwitch: MfaSwitchService,
  ) {}

  /**
   * Auth rebuilds the actor on every request and reads the switch through its MfaSwitchService
   * (docs/kien-truc-backend.md, section 6.2); null when there is no row.
   */
  onModuleInit(): void {
    this.mfaSwitch.register(async (db) => {
      const row = (await platformSettingsRow(db)) as
        | { mfa_enforced: boolean }
        | undefined;
      return row?.mfa_enforced ?? null;
    });
  }

  /** USER-16: the platform-wide switches (docs/decisions.md, 20/11/2026). */
  async settings(): Promise<PlatformSettingsDto> {
    const row = await this.platformDb.run('platform-console', (db) =>
      platformSettingsRow(db),
    );
    return { mfaEnforced: row.mfa_enforced };
  }

  /**
   * USER-16: with `mfaEnforced` off nobody is held at MFA set-up, in any GA. It takes effect on the
   * next request of every session, because the actor is rebuilt from this row each time.
   */
  async updateSettings(actor: Actor, dto: PlatformSettingsDto): Promise<void> {
    await this.platformDb.run('platform-console', async (db) => {
      const before = await platformSettingsRow(db, true);
      if (before.mfa_enforced === dto.mfaEnforced) return;
      await writePlatformSettings(db, dto.mfaEnforced, actor.id);
      // AUD-3: in the platform's own chain, with the change
      await this.audit.record(
        {
          tenantId: null,
          userId: actor.id,
          action: AuditAction.SettingsChange,
          entity: 'platform_settings',
          meta: {
            before: { mfaEnforced: before.mfa_enforced },
            after: { mfaEnforced: dto.mfaEnforced },
          },
        },
        db,
      );
    });
  }
}
