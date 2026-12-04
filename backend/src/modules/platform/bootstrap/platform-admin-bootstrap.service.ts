import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '../../../common/rbac.js';
import type { Env } from '../../../config/env.validation.js';
import { PlatformDb } from '../../../core/tenancy/platform-db.js';
import {
  UserLifecycleService,
  platformAdminExists,
} from '../../users/users.api.js';

/** Creates the first Platform Admin from the environment when none exists. */
@Injectable()
export class PlatformAdminBootstrap implements OnApplicationBootstrap {
  private readonly logger = new Logger(PlatformAdminBootstrap.name);

  constructor(
    private readonly platformDb: PlatformDb,
    private readonly userLifecycle: UserLifecycleService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (await this.hasPlatformAdmin()) return;

    const email = this.config
      .get('PLATFORM_ADMIN_EMAIL', { infer: true })
      .toLowerCase();
    try {
      await this.userLifecycle.createActive(null, {
        email,
        name: this.config.get('PLATFORM_ADMIN_NAME', { infer: true }),
        roles: [Role.PlatformAdmin],
        password: this.config.get('PLATFORM_ADMIN_PASSWORD', { infer: true }),
      });
    } catch (error) {
      // Several instances starting on an empty database race for this; losing is not a failure
      if (await this.hasPlatformAdmin()) return;
      throw error;
    }
    this.logger.log(`Created Platform Admin ${email}`);
  }

  private hasPlatformAdmin(): Promise<boolean> {
    return this.platformDb.run('platform-console', (db) =>
      platformAdminExists(db),
    );
  }
}
