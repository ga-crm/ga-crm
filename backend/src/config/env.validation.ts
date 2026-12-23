import { plainToInstance, Type } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

const POSTGRES_URL = /^postgres(ql)?:\/\//;

export class Env {
  /**
   * Required, with no default: every production safeguard (Secure cookies, no Swagger, no dev
   * secrets, Turnstile, the account switcher) hangs on it, so a server started without it must
   * not silently run as development.
   */
  @IsIn(['development', 'test', 'production'])
  NODE_ENV: 'development' | 'test' | 'production';

  /** The port the API (backend/) listens on. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  API_PORT: number = 4200;

  /**
   * The port the realtime process (realtime.ts, docs/thiet-ke-he-thong.md section 2.1) listens on:
   * Socket.IO only, no REST.
   */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  REALTIME_PORT: number = 4201;

  /**
   * Whether the API process also holds the browsers' sockets ("true") or leaves them to the
   * realtime process ("false"). Empty: "true" in development and tests, so `npm run dev:api` alone
   * has realtime; "false" in production, where the realtime process runs (socketsInApi).
   */
  @IsOptional()
  @IsIn(['true', 'false'])
  REALTIME_IN_API?: 'true' | 'false';

  @IsUrl({ require_tld: false })
  APP_URL: string;

  /** TEN-1: role crm_app, always under row-level security. */
  @Matches(POSTGRES_URL)
  DATABASE_URL: string;

  /** TEN-6: role crm_platform, for sign-in, invites and audited platform reads only. */
  @Matches(POSTGRES_URL)
  DATABASE_PLATFORM_URL: string;

  /** Owner role, used by migrations only; the running API never needs it. */
  @IsOptional()
  @Matches(POSTGRES_URL)
  DATABASE_OWNER_URL?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  DATABASE_POOL_SIZE: number = 10;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  TRUST_PROXY_HOPS: number = 0;

  /** Session lifetime, renewed while the user stays active (USER-9). */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  SESSION_TTL_DAYS: number = 7;

  /** Upper limit of a session, however active the user stays. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  SESSION_MAX_DAYS: number = 30;

  @IsEmail()
  PLATFORM_ADMIN_EMAIL: string;

  @IsString()
  @MinLength(8)
  PLATFORM_ADMIN_PASSWORD: string;

  @IsNotEmpty()
  PLATFORM_ADMIN_NAME: string;

  /**
   * AI-15: encrypts each GA's provider keys. Required in production; development and tests fall
   * back to a fixed value (see AiSettingsService). Changing it makes stored keys unreadable.
   */
  @IsOptional()
  @IsString()
  @MinLength(32)
  AI_KEYS_SECRET?: string;

  /** AI-15: platform keys, used when a GA has not entered its own. Empty = none. */
  @IsOptional()
  @IsString()
  AI_PLATFORM_KEY_GEMINI?: string;

  @IsOptional()
  @IsString()
  AI_PLATFORM_KEY_DEEPSEEK?: string;

  @IsOptional()
  @IsString()
  AI_PLATFORM_KEY_QWEN?: string;

  @IsOptional()
  @IsString()
  AI_PLATFORM_KEY_ANTHROPIC?: string;

  /** USER-16: encrypts each user's TOTP secret. Required in production. */
  @IsOptional()
  @IsString()
  @MinLength(32)
  MFA_KEYS_SECRET?: string;

  /** USER-16: "false" stops forcing MFA on privileged roles (local demos and tests only). */
  @IsOptional()
  @IsIn(['true', 'false'])
  MFA_ENFORCE?: 'true' | 'false';

  /**
   * "true" turns on the account switcher (GET /dev/accounts, POST /dev/switch) for testing roles
   * quickly. Development and test only: the API refuses to start with it on in production.
   */
  @IsOptional()
  @IsIn(['true', 'false'])
  DEV_ACCOUNT_SWITCHER?: 'true' | 'false';

  /** CMP-4: Cloudflare Turnstile. Without a secret, public forms are closed in production. */
  @IsOptional()
  @IsString()
  TURNSTILE_SITE_KEY?: string;

  @IsOptional()
  @IsString()
  TURNSTILE_SECRET_KEY?: string;

  /**
   * Decided 22/12/2026: the marketing hub, a project of its own (docs/ket-noi-hub.md). Where people
   * return after signing in with the CRM, and the secret its server shows. Empty: no hub.
   */
  @IsOptional()
  @IsUrl({ require_tld: false, require_protocol: true, protocols: ['http', 'https'] })
  HUB_CALLBACK_URL?: string;

  @IsOptional()
  @IsString()
  @MinLength(32)
  HUB_CLIENT_SECRET?: string;

  /**
   * Decided 23/12/2026: the JSON key of the Google service account that reads the GAs' lead sheets
   * (docs/ket-noi-google-sheet.md), as a path outside the project. Empty: no Google Sheet.
   */
  @IsOptional()
  @IsString()
  GOOGLE_SHEETS_KEY_FILE?: string;

  /**
   * Redis / Valkey: carries realtime events between the processes (Socket.IO adapter: API, realtime
   * process, workers). Empty keeps them inside one process, which is enough for a single API that
   * holds the sockets. Required in production.
   */
  @IsOptional()
  @Matches(/^rediss?:\/\//)
  REDIS_URL?: string;

  /**
   * Redis / Valkey for the BullMQ queues of the worker (docs/thiet-ke-he-thong.md sections 7, 8):
   * an instance of its own with maxmemory-policy noeviction and AOF. Empty: development and tests
   * use REDIS_URL. The worker refuses to start without it in production.
   */
  @IsOptional()
  @Matches(/^rediss?:\/\//)
  QUEUE_REDIS_URL?: string;

  /**
   * Decided 17/12/2026: VictoriaMetrics, which keeps the numbers of the Platform Admin's monitoring
   * page (docker-compose.yml, profile `monitoring`). The processes push to it and the API reads it.
   * Empty: nothing is pushed and the page says monitoring is off.
   */
  @IsOptional()
  @IsUrl({ require_tld: false, require_protocol: true })
  METRICS_URL?: string;

  /**
   * Object storage (S3 API) for chat files. A local S3-compatible server sets S3_ENDPOINT (path-style
   * addressing); real S3 leaves it empty. Without S3_BUCKET, uploads are refused. Required in production.
   */
  @IsOptional()
  @IsUrl({ require_tld: false, require_protocol: true })
  S3_ENDPOINT?: string;

  @IsOptional()
  @IsString()
  S3_REGION: string = 'us-east-1';

  @IsOptional()
  @Matches(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/)
  S3_BUCKET?: string;

  @IsOptional()
  @IsString()
  S3_ACCESS_KEY_ID?: string;

  @IsOptional()
  @IsString()
  S3_SECRET_ACCESS_KEY?: string;

  /**
   * Decided 17/12/2026: the disk that holds the files when the object storage runs on this machine
   * (MinIO). Uploads of note images stop while less than STORAGE_MIN_FREE_PERCENT of it is free, so
   * PostgreSQL on the same disk keeps room. Empty: `/` in production with a local S3_ENDPOINT, no
   * check otherwise (real S3, development).
   */
  @IsOptional()
  @IsString()
  STORAGE_DISK_PATH?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  STORAGE_MIN_FREE_PERCENT: number = 15;

  /**
   * Decided 17/12/2026: note images one API process takes in at once (each up to 5 MB in memory),
   * and how many of them it re-encodes at once (each up to about 160 MB while decoded). More are
   * refused with `upload_busy` before their bytes are read; the browser tries again.
   */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  NOTE_IMAGE_UPLOADS_AT_ONCE: number = 16;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(32)
  NOTE_IMAGE_WORK_AT_ONCE: number = 4;
}

export function validateEnv(config: Record<string, unknown>): Env {
  // An empty line in .env means "not set"
  const cleaned = Object.fromEntries(
    Object.entries(config).filter(
      ([key, value]) =>
        !(
          (key.startsWith('AI_') ||
            key.startsWith('DEV_') ||
            key.startsWith('MFA_') ||
            key.startsWith('TURNSTILE_') ||
            key.startsWith('HUB_') ||
            key.startsWith('REDIS_') ||
            key.startsWith('QUEUE_') ||
            key.startsWith('REALTIME_') ||
            key.startsWith('S3_') ||
            key.startsWith('METRICS_') ||
            key.startsWith('STORAGE_') ||
            key.startsWith('NOTE_IMAGE_')) &&
          value === ''
        ),
    ),
  );
  const env = plainToInstance(Env, cleaned);
  const errors = validateSync(env);
  if (env.NODE_ENV === 'production' && env.DEV_ACCOUNT_SWITCHER === 'true')
    throw new Error(
      'Invalid environment: DEV_ACCOUNT_SWITCHER must not be on in production.',
    );
  // USER-16: MFA of privileged roles is not optional in production
  if (env.NODE_ENV === 'production' && env.MFA_ENFORCE === 'false')
    throw new Error(
      'Invalid environment: MFA_ENFORCE=false is for local demos and tests, never production.',
    );
  if (env.NODE_ENV === 'production' && !env.AI_KEYS_SECRET)
    throw new Error(
      'Invalid environment: AI_KEYS_SECRET (32+ characters) is required in production.',
    );
  if (env.NODE_ENV === 'production' && !env.MFA_KEYS_SECRET)
    throw new Error(
      'Invalid environment: MFA_KEYS_SECRET (32+ characters) is required in production.',
    );
  if (env.NODE_ENV === 'production' && !env.S3_BUCKET)
    throw new Error(
      'Invalid environment: S3_BUCKET is required in production (chat files).',
    );
  if (env.NODE_ENV === 'production' && !env.REDIS_URL)
    throw new Error(
      'Invalid environment: REDIS_URL is required in production, so realtime events reach every instance.',
    );
  // The API's sockets live in another process only through Redis (section 9.1)
  if (env.REALTIME_IN_API === 'false' && !env.REDIS_URL)
    throw new Error(
      'Invalid environment: REALTIME_IN_API=false needs REDIS_URL, the way events reach the realtime process.',
    );
  if (errors.length > 0) {
    const details = errors
      .map(
        (error) =>
          `  - ${error.property}: ${Object.values(error.constraints ?? {}).join(', ')}`,
      )
      .join('\n');
    throw new Error(
      `Invalid environment. Copy the NODE_ENV, PG_* and DATABASE_* lines of .env.example into .env.\n${details}`,
    );
  }
  return env;
}

/**
 * Whether the API process serves the Socket.IO gateway itself. Production splits it off into the
 * realtime process (docs/thiet-ke-he-thong.md section 13.1, stage 4) unless REALTIME_IN_API=true
 * says otherwise; development and tests keep it in the API so one process is enough.
 */
export function socketsInApi(
  env: Pick<Env, 'NODE_ENV' | 'REALTIME_IN_API'>,
): boolean {
  if (env.REALTIME_IN_API) return env.REALTIME_IN_API === 'true';
  return env.NODE_ENV !== 'production';
}
