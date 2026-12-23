/**
 * docs/kien-truc-backend.md section 11: the one module that may write each table. Another module
 * reads it through the owner's api. A table created by a migration must be added here, or
 * ownership.spec.ts fails.
 */
export const TABLE_OWNERS: Record<string, string | readonly string[]> = {
  tenants: 'tenants',
  tenant_settings: 'tenants',

  users: 'users',

  sessions: 'auth',
  login_attempts: 'auth',
  invitations: 'auth',
  password_resets: 'auth',
  hub_sign_in_codes: 'auth',

  audit_events: 'audit',
  audit_chains: 'audit',

  agents: 'agents',

  leads: 'leads',
  lead_options: 'leads',
  lead_history: 'leads',
  lead_supporters: 'leads',
  lead_note_images: 'leads',

  // Question C2 of the document: notes and comments serve leads and clients alike and have no
  // single owner yet. Until that is decided both may write them.
  interactions: ['leads', 'clients'],
  comments: ['leads', 'clients'],

  campaigns: 'campaigns',
  campaign_members: 'campaigns',
  form_hits: 'campaigns',

  clients: 'clients',
  policies: 'clients',
  applications: 'clients',
  family_links: 'clients',
  insurance_programs: 'clients',
  record_changes: 'clients',
  client_care_records: 'clients',
  client_referrals: 'clients',
  success_activities: 'clients',

  tasks: 'work',
  calendar_tokens: 'work',

  assignment_requests: 'assignments',

  notifications: 'notifications',
  notice_keys: 'notifications',

  imports: 'imports',
  import_rows: 'imports',
  import_errors: 'imports',
  import_checkpoints: 'imports',
  google_sheet_links: 'imports',

  conversations: 'chat',
  conversation_members: 'chat',
  messages: 'chat',
  chat_files: 'chat',

  feedback: 'feedback',

  quick_notes: 'notebook',

  ai_settings: 'ai',
  ai_provider_keys: 'ai',
  ai_conversations: 'ai',
  ai_messages: 'ai',
  ai_usage: 'ai',
  ai_preferences: 'ai',
  ai_memories: 'ai',
  ai_automations: 'ai',

  activity_days: 'presence',

  products: 'products',
  product_code_requests: 'products',

  provinces: 'geo',
  wards: 'geo',

  platform_settings: 'platform',

  // Owned by core/persistence: a module reaches them through its helpers, never by SQL of its own
  outbox: 'core',
  idempotency_keys: 'core',
  job_locks: 'core',
  // Section 8.2: the jobs whose last attempt failed, written by core/queue for every queue
  job_failures: 'core',
};

/**
 * Section 6.3, rule 3 (decided 02/12/2026): the columns of a few base-layer reference tables that
 * any module may read inside its own SQL, to filter, sort, page and show names. Read-only, and only
 * through a table alias (`JOIN users u ON u.id = x.user_id`, `u.name`); anything else of these
 * tables, and every other table, is read through the owner's api. Each list is what existing joins
 * use, nothing more. Never a secret or personal contact data: no password hash, MFA columns, email
 * or phone.
 */
export const PUBLISHED_COLUMNS: Record<string, readonly string[]> = {
  // users: who a row names and whether that account still works. archived_at orders the accounts
  // that held a departed agent code (leads, departed work).
  users: ['id', 'tenant_id', 'name', 'status', 'agent_code', 'archived_at'],
  // tenants: whether the GA is active, and its name and code for display
  tenants: ['id', 'status', 'name', 'ga_code'],
  // agents: the tree's names; status and end_date tell whether an agent still works
  agents: ['tenant_id', 'agent_code', 'name', 'status', 'end_date'],
};

/**
 * Section 6.3 rule 3: the places that read other modules' tables on purpose, read-only; each file
 * entry holds only the statement it names. ai/crm-context
 * reads as `crm_ai` with the asker's reach, except ai-candidates.queries.ts, which picks the
 * assistant's own work (ids and dates) on the GA's connection.
 */
export const CROSS_READERS = [
  'modules/reports/',
  'modules/ai/crm-context/',
  // The session-to-actor load runs on every request and socket, so it reads users, tenants,
  // tenant_settings and platform_settings in one statement. Read-only; nothing else may be added
  // to this file.
  'modules/auth/sign-in/actor.queries.ts',
  // Seminar member list (CMP-2): members joined to their leads. Split into members here and leads
  // through leads.api.ts it measured 4.3 ms -> 7.1 ms (3,000 members; 2.0 -> 5.8 ms for 200 agent
  // codes). Read-only; nothing else may be added to this file.
  'modules/campaigns/members/seminar-leads.queries.ts',
  // Lead-to-client suggestions (LEAD-32): the NOT EXISTS on leads that leaves out clients linked
  // to another lead. Asking leads.api.ts first measured 0.9 ms -> 2.3 ms at best (3.8 -> 8.3 ms in
  // one agent's scope). Read-only; nothing else may be added to this file.
  'modules/clients/lead-link/link-suggestions.queries.ts',
];

export function ownersOf(table: string): readonly string[] {
  const owner = TABLE_OWNERS[table];
  if (!owner) return [];
  return typeof owner === 'string' ? [owner] : owner;
}
