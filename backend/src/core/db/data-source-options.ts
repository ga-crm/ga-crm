import type { DataSourceOptions, EntitySchema } from 'typeorm';
import { MIGRATIONS } from '../../migrations/index.js';
import { SnakeNamingStrategy } from './snake-naming.strategy.js';

/** Named connections. `app` is the default one, which Nest injects without a name. */
export const PLATFORM_CONNECTION = 'platform';

/** The entity classes TypeORM maps. Given by the app (src/app.entities.ts), never imported here. */
export type EntityList = readonly (Function | EntitySchema)[];

export function dataSourceOptions(
  url: string,
  options: {
    poolSize?: number;
    applicationName?: string;
    entities?: EntityList;
  } = {},
): DataSourceOptions {
  return {
    type: 'postgres',
    url,
    // Migrations are plain SQL and need none, so the migration runner passes nothing
    entities: [...(options.entities ?? [])],
    migrations: MIGRATIONS,
    namingStrategy: new SnakeNamingStrategy(),
    // Schema changes go through reviewed migrations only
    synchronize: false,
    migrationsRun: false,
    poolSize: options.poolSize ?? 10,
    applicationName: options.applicationName ?? 'ga-crm-api',
    extra: {
      // Fail fast rather than let requests pile up when the database is slow or away
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 30_000,
      statement_timeout: 30_000,
    },
  };
}
