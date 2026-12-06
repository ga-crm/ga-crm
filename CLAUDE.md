# GA CRM v2 - Rules for AI agents

Start at `docs/HANDOFF.md`, and use the `ga-crm-*` skills in `.claude/skills/`. Read the relevant part of `requirement/` (spec v2.1, one file per topic) before changing behaviour; `docs/requirements/INDEX.md` maps it. Rule IDs (LEAD-12, USER-6...) are the business contract: cite them in code comments and test names. `docs/decisions.md` records where this repo deliberately differs from the spec; it wins over the spec on those points.

Non-negotiable:

1. Tenant isolation: every business table has `tenant_id` and a `FORCE` row-level security policy on `app_tenant()`, and code reaches it only through `TenantDb.run(scope, ...)`; cross-tenant paths use `PlatformDb.run(reason, ...)` with a named reason. Queries filter by the `Scope`; `CROSS_TENANT` is only for sign-in, invite lookup and audited platform reads. A record of another tenant returns 404. Tests must prove GA-1 cannot read GA-2.
2. Scope is derived on the server, never from client input.
3. A customer's contact data (phone, email, home phone, address; lead or client), and a client's care note (decided 06/12/2026), reaches only the agent who looks after that customer (`seesPhoneOf` in `modules/access/privacy/contact-privacy.rules.ts`); the API masks it for everyone else, the GA director and Admin included, in lists, files and history, and a number never finds a customer whose phone the searcher cannot see (decided 03/12/2026: everyone in the CRM sells, so nobody sees another seller's numbers). Line managers do not see the customers of their line (decided 27/11/2026).
4. Audit every create, update, assign, import, export, client view and AI read, in the same transaction as the change. `meta` never holds secrets.
5. PDP: never store ID card numbers, bank account numbers or health data from Success imports. AI never receives real identities.
6. Natural keys are strings: policy number, application number, agent code and the Success client code keep leading zeros. The client code ("Mã khách hàng", `clients.success_code`, 10 digits, unique in a GA) identifies a client's information: required for a policy holder added by hand, refused when another client of the GA has it, never removed once set, and imports match clients by it. The policy number ("Mã hợp đồng", unique in a GA) identifies a policy and the insurance products on it. Internally a client is still addressed by its id; the client code shows to whoever sees the client and never reaches the AI (`docs/decisions.md`, 07/12/2026).
7. All UI text lives in `frontend/src/i18n/vi.json`. Code, comments, skills, this file and commit messages are in English. Project records in `docs/` are in Vietnamese because the project owner reads them.
8. Errors leave the API as `{ error: <code>, issues?: [...] }`. Every code in `backend/src/common/errors.ts` needs a message in `vi.json`; a test enforces this.
9. Every route is private unless marked `@Public()`. Permissions are checked by the API even when the UI hides the action.
10. UI follows `requirement/desigin/desigin.md`: use the tokens in `frontend/src/index.css` and the components in `frontend/src/components/ui.tsx`, which are built on shadcn/ui (`frontend/src/components/shadcn`, Radix). Reach for a shadcn component before writing a widget by hand. Tables and buttons are the exception: every table is Ant Design's Table through `DataTable` (`frontend/src/components/DataTable.tsx`) and every button is Ant Design's Button through `Button` / `LinkButton` in `ui.tsx`, themed from the same tokens (decided 30/11/2026). Blue acts, bands separate sections, no shadows, no pills, no letter-spacing.

Way of working:

- Build vertical slices: schema, service, API, UI, tests. Do not start a new slice while tests fail.
- The structure of `backend/` is defined in `docs/kien-truc-backend.md`: a module holds one folder per business capability, a file is `<name>.<kind>.ts` with one responsibility, tests sit in the module's `test/`, and another module is reached only through its `<module>.api.ts`. `backend/test/architecture` enforces it with the unit tests and fails on any violation. Restructuring is its own pull request, never part of a feature.
- Ask the Product Owner when a business rule is unclear. Do not invent insurance rules.
- At the end of a session, update `docs/HANDOFF.md`, `docs/ROADMAP.md` and `docs/decisions.md`, then run `npm run docs:rules`.
- Code reaches `main` through a pull request from a branch; CI (`.github/workflows/ci.yml`) must be green. Run `npm run check` before pushing (the pre-push hook does it once `npm run hooks:install` has run). Never commit to `staging` or merge it into `main`: it is generated from `main` by "Promote to staging" (`deploy/README.md`).
- Commands: `npm run dev:api`, `npm run dev:worker` (background jobs and notifications), `npm run dev:web`, `npm test`, `npm --prefix backend run typecheck`, `npm --prefix backend run lint`, `npm --prefix frontend run lint`, `npm run db:migrate`. There is no seed command (removed 29/11/2026): demo data lives only in the Docker database. Never drop or empty that database without asking.
- `DEV_ACCOUNT_SWITCHER=true` in `.env` turns on the account switcher (header and sign-in page) for testing roles; the API refuses to start with it on in production and production builds never show it.
- The API is `backend` (NestJS, TypeORM 1.x, PostgreSQL 18; schema changes are hand-written SQL migrations, no Drizzle).
- The API is ESM: relative imports end in `.js`. Use `import type` for types in decorated signatures.
