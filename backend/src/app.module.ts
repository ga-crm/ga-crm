import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AllExceptionsFilter } from './common/errors.js';
import type { Env } from './config/env.validation.js';
import { FEATURE_MODULES, INFRASTRUCTURE_MODULES } from './app.features.js';
import { HealthController } from './core/health/health.controller.js';
import {
  AuthorizationGuard,
  CsrfOriginGuard,
  HttpThrottlerGuard,
  SessionAuthGuard,
  UserRateLimitGuard,
} from './modules/auth/shared/auth.guard.js';

/**
 * The API process (main.ts): every module behind the HTTP guards. Background jobs are declared
 * here too, but only the worker process (worker.ts) runs them.
 */
@Module({
  imports: [
    ...INFRASTRUCTURE_MODULES,
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        // Per IP, in memory until Redis arrives (phase 3). Higher than the per-user limit of
        // section 17.1 (UserRateLimitGuard) because a whole GA office can share one IP.
        throttlers: [{ name: 'default', ttl: 60_000, limit: 3000 }],
        skipIf: () => config.get('NODE_ENV', { infer: true }) === 'test',
      }),
    }),
    ...FEATURE_MODULES,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    // Order matters. Every route is protected unless marked @Public().
    { provide: APP_GUARD, useClass: HttpThrottlerGuard },
    { provide: APP_GUARD, useClass: CsrfOriginGuard },
    { provide: APP_GUARD, useClass: SessionAuthGuard },
    { provide: APP_GUARD, useClass: UserRateLimitGuard },
    { provide: APP_GUARD, useClass: AuthorizationGuard },
  ],
})
export class AppModule {}
