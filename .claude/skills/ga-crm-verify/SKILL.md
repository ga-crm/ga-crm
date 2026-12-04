---
name: ga-crm-verify
description: How to run, test and verify the GA CRM app, including Docker PostgreSQL, migrations, Swagger, demo accounts and browser checks. Use whenever you need to start the app, run tests, reset data, confirm a change works, or debug why the server, database or sign-in fails in this repo (chạy app, chạy test, kiểm tra, lỗi cổng, lỗi đăng nhập, Swagger).
---

# GA CRM: run and verify

The API is `backend` (NestJS + TypeORM + PostgreSQL 18).

## Start

Database: `npm run db:up` from the repo root (PostgreSQL on port 5433, Valkey (the Redis fork) cache on 6380, the queue Valkey for BullMQ (`valkey-queue`, noeviction) on 6381 and MinIO (S3 API, chat files) on 9100; waits for the healthy state). Tables: `npm run db:migrate`; `npm run seed` also migrates first. Servers: use `preview_start` with `api` then `frontend` from `.claude/launch.json`; the user runs `npm run dev:api` and `npm run dev:web` in two terminals.

Background jobs run only in the worker process (`src/worker.ts`, BullMQ, docs/thiet-ke-he-thong.md section 13.1): the reminder round, unread-chat notices, AI automation, the stalled-import sweep, and the outbox relay. Since G7 stage 2 the notifications a request causes (lead or client assigned, comments, mentions, assignment requests and answers, supporters, invite accepted, departed work, form re-registration, import) are written to the `outbox` table in the request and made by the worker about a second later. The API never runs them, so with no worker running nothing happens in the background and no new notification reaches the bell (the rows wait in `outbox` and go out when a worker starts). Since G7 stage 3 an import file of 2,000 rows or more is written by the worker too (queue `imports`): after the confirm it stays COMMITTING until a worker serving `imports` runs. In development `npm run dev:worker` serves every queue, `imports` included; production splits it into `worker` and `worker-heavy` (`dist/worker.js --queues=imports`). To see them, run `npm run dev:worker` in a third terminal (watch mode, compiles into `backend/dist-worker` so it never clears the API's `dist`); it has no port, so `preview_start` does not apply, and Ctrl+C stops it after the running jobs finish. It uses `QUEUE_REDIS_URL` (the queue Valkey); left empty it falls back to `REDIS_URL` and BullMQ prints `Eviction policy is allkeys-lru` warnings, which are harmless in development. Events it pushes reach the browser through Redis and the sockets (held by the API or the realtime process), so `REDIS_URL` must be set for them. Browser sockets (G7 stage 4): `REALTIME_IN_API` empty means the API holds the sockets in development and tests, so `npm run dev:api` alone has realtime; production runs them in the realtime process (`src/realtime.ts`, `dist/realtime.js`, port `REALTIME_PORT` 4201, Socket.IO and `GET /health` only, no REST) and the API publishes through Redis. To try the split locally set `REALTIME_IN_API=false` in `.env` (needs `REDIS_URL`), restart `npm run dev:api` and `npm run dev:web` (the Vite proxy reads that variable from the root `.env` and sends `/socket.io` to 4201; `REALTIME_TARGET` overrides it), and run `npm run dev:realtime` in another terminal (watch mode, compiles into `backend/dist-realtime`). With the split on and no realtime process, the bell falls back to polling and `/socket.io` fails. Tests never need the realtime process except `backend/test/realtime-process.e2e-spec.ts`, which boots it next to the API. Background-job tests never need the worker either: they call the job's round directly (`RemindersJob.tick(now)`, `ChatNoticesJob.tick(now)`, `AiAutomationJob.tick(now)`, `StalledImportsJob.closeStalled(now)`), and a test that checks a notification caused by a request, or confirms an import of 2,000 rows or more, calls `await drainOutbox(app)` (`backend/test/support/outbox.ts`) after the request: it relays the outbox and runs the handlers (the notification, the whole batched import write) in the test's process. Never add a sleep instead.

Wait for the API instead of restarting it:

```bash
curl -s -m 80 --retry 25 --retry-connrefused --retry-delay 3 http://localhost:4200/api/v1/health
```

Addresses: API `http://localhost:4200/api/v1`, Swagger `/docs`, app `http://localhost:5173` (Vite proxies `/api` to 4200; `API_TARGET` overrides it). Port 3000 belongs to another project (`aiwany`) and 5432 to the user's own PostgreSQL, so leave both alone. If Docker Desktop stopped, tests fail with `ECONNREFUSED`: `open -a Docker`, wait for `docker info`, then `npm run db:up`.

## Checks to run before calling work done

Use absolute paths or `cd` in the same command, because the shell's working directory can drift between calls.

```bash
cd /Users/ray/Desktop/GA-CRM && npm test
cd /Users/ray/Desktop/GA-CRM/backend && npm run typecheck && npm run lint
cd /Users/ray/Desktop/GA-CRM/frontend && npx tsc -b --force && npm run lint && npx vite build
cd /Users/ray/Desktop/GA-CRM && npm run docs:rules
```

`npm test` runs the API's unit tests, its integration / e2e suites and the frontend tests. The integration suites drop and recreate their test database from the migrations (`test/support/database.ts` refuses any name not ending in `_test`), so they never touch dev data. Spec files run in parallel on 4 workers (`INT_WORKERS` overrides): worker N gets database `ga_crm_wN_test`, Redis database `16 - N` and bucket `ga-crm-test-wN` (`test/support/load-env.ts`), and the Socket.IO adapter prefixes its channels by Redis database because pub/sub ignores it. Passwords hash at a low scrypt cost there (`PASSWORD_HASH_FAST`, only under `NODE_ENV=test`). They check stored rows through `test/support/collections.ts`, a small Mongo-like shim over SQL: a new table a suite reads needs a line in its `TABLES` map. The per-IP and per-user throttlers are off under `NODE_ENV=test`; sign-in counters and locks stay on. Use `--force` for the frontend type-check because incremental caches have hidden errors before (`requirement/25`), and delete any stray `*.tsbuildinfo` afterwards, except `backend/tsconfig.build.tsbuildinfo` while a watch runs.

A transaction is one connection: never run queries of one `TenantDb.run` in parallel with `Promise.all`; `pg` warns now and will refuse in version 9.

## Browser checks

Tests do not prove the UI works, so for any visible change look at it in the built-in browser at 1280 px and 375 px (`resize_window`), and reset the viewport afterwards.

- Use the throwaway pair `api-check` (port 4201, database `ga_crm_check`) and `web-api-check` (port 5174, `http://127.0.0.1:5174`), so the user's session and dev data stay untouched (`localhost` cookies are shared across ports). There is no seed command, so create it empty and fill what the check needs through the app or the API:

  ```bash
  docker exec ga-crm-postgres psql -U crm_owner -d postgres -c 'CREATE DATABASE ga_crm_check' && PG_DB=ga_crm_check npm run db:migrate
  ```

  `api-check` writes chat files to its own bucket `ga-crm-check`, never `ga-crm`. Afterwards stop both previews and drop it: `docker exec ga-crm-postgres psql -U crm_owner -d postgres -c 'DROP DATABASE ga_crm_check WITH (FORCE)'`.
- Never run two `backend` watchers at once on the same build output; stop one preview before starting another API.
- With `DEV_ACCOUNT_SWITCHER=true` in `.env` (restart the API after changing it), the header and the sign-in page offer "Đổi tài khoản": pick any account of any GA, no password. Use it to move between roles instead of signing in again; tests force it off unless a suite sets it.
- Accounts: demo data lives only in the Docker database (the seed code was removed on 29/11/2026). The dev database has the GA `GA-TEST`: its director `giamdoc@gatest.gacrm.local` (agent code `00900001`) and `<role>@gatest.gacrm.local` (`admin`, `bm`, `um`, `fc`, `fc2`, `fc3`, `fc4`, `um2`), all with password `Demo@2026`, plus `platform@gacrm.local`. Integration tests build their own GAs from `test/support/demo-data.ts` (`<role>@gaN.gacrm.local`, GA 1 against GA 2 for TEN-7).
- The user also tries the app and may have changed dev data; demo accounts can be disabled or have extra roles. Check before assuming a bug, and do not revert their changes.
- After a layout change, measure rather than eyeball: `document.documentElement.scrollHeight - innerHeight` must be 0 from 768 px up, and a modal's `getBoundingClientRect().height` must match before and after submitting an empty form.
- After a UI change on a list, reload it with filters and a dialog open, and confirm the state returns.
- Sign-in is limited to 60 per minute per IP. Wrong passwords count 5 per minute per account and 50 per 15 minutes per IP, and 10 in a row from one IP lock that account and IP for 15-60 minutes. Read `Retry-After`; in dev, delete the rows of `login_attempts` to clear it. Switch accounts with an in-page `fetch` to save attempts.
- Buttons that call outside services (AI key test, AI model list after a key is saved) send data to real providers: test those paths through the API with fakes, not by clicking.
- The session cookie is shared across ports on `localhost`, so signing in on Swagger replaces the app's session.
- In Swagger, set the request body with `form_input`; select-all and typing merges into the old text and produces a 400 `invalid_input` without `issues`.
- Realtime: the API logs `Socket for user <id>` at debug level for each admitted socket. To see an event cross Redis, run `docker exec ga-crm-valkey valkey-cli monitor` and look for `publish "socket.io#/#user:<id>#"`. Integration tests use a bucket and a Redis database per worker (`ga-crm-test-w1` and 15 for the first) for presence (so Valkey must be up; the presence suite flushes that database) and the in-process Socket.IO adapter; `backend/src/modules/realtime/test/e2e/gateway.e2e-spec.ts` connects with `socket.io-client` after `app.listen(0)`. `backend/test/realtime-process.e2e-spec.ts` boots the API with `useApiSockets(app, false)` and the realtime process (`RealtimeAppModule` + `configureRealtime`) on the Redis adapter; the realtime process logs `Realtime process: ws://localhost:<port>/socket.io (no REST)` and the API `sockets: realtime process (REALTIME_IN_API=false)`.
- Expected console noise: 401 from `/me` while signed out, connection refused while the API is still starting.

## Reset dev data

There is no seed command: the demo data in the dev database `ga_crm` is all there is, so never drop or empty it without the user's yes. Never use `docker compose down -v`: it deletes the Postgres and MinIO volumes, that is every piece of dev data and every uploaded file. Clean up after any test that changes dev data, and report what was left behind.
