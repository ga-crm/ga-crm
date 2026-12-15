/**
 * The vocabulary of roles and permissions that every layer shares: the roles, the permissions, the
 * shape of the signed-in user. The rules that decide (default grants, reach, who sees a phone)
 * live in modules/access (docs/kien-truc-backend.md, N9).
 */

/** Section 4.1. Marketing was dropped on 26/11/2026: Admin does its work (docs/decisions.md). */
export enum Role {
  FC = 'FC',
  UM = 'UM',
  BM = 'BM',
  /** The GA director. Since 27/11/2026 also the former GA head (GA_HEAD): every permission. */
  GAD = 'GAD',
  Admin = 'ADMIN',
  PlatformAdmin = 'PLATFORM_ADMIN',
}

/** ROLE-3: PLATFORM_ADMIN can never be granted from inside a GA. */
export const TENANT_ROLES = [
  Role.GAD,
  Role.Admin,
  Role.BM,
  Role.UM,
  Role.FC,
] as const;

/**
 * ROLE-2, widened 29/11/2026: every role of a GA must carry an agent code. The code is the
 * person's business code: clients and leads belong to the code, not to the account, so they stay
 * when the person leaves. Accounts made before keep working until they are edited.
 */
export const AGENT_ROLES: readonly Role[] = TENANT_ROLES;

/**
 * PERM-1: roles editable in the permission matrix. The GA director is fixed and holds everything;
 * since 04/12/2026 Admin is fixed too and holds everything but the director's own setups.
 */
const CONFIGURABLE_ROLES = [
  Role.BM,
  Role.UM,
  Role.FC,
] as const;
export type ConfigurableRole = (typeof CONFIGURABLE_ROLES)[number];

/** Section 4.2 */
export enum Permission {
  UsersManage = 'users.manage',
  AgentsViewAll = 'agents.view_all',
  AgentsEditTree = 'agents.edit_tree',
  ImportsUpload = 'imports.upload',
  ImportsAgentTree = 'imports.agent_tree',
  ImportsTenantWide = 'imports.tenant_wide',
  ImportsViewAll = 'imports.view_all',
  LeadsManage = 'leads.manage',
  LeadsImport = 'leads.import',
  /**
   * Open question 4 (decided 14/11/2026): line managers reassign leads among the agents of their own
   * line. Decided 04/12/2026: no longer granted by default; the director and Admin assign leads.
   */
  LeadsAssignLine = 'leads.assign_line',
  CampaignsManage = 'campaigns.manage',
  ReportsViewAll = 'reports.view_all',
  ExportsData = 'exports.data',
  AuditView = 'audit.view',
  AiUse = 'ai.use',
  AiManage = 'ai.manage',
  /** Section 4.2: the GA's insurance programme catalogue (PRG-3). */
  CatalogManage = 'catalog.manage',
  /** Section 4.2 + ASG-1: assign clients; granted to nobody by default. */
  ClientsAssign = 'clients.assign',
  /**
   * Decided 10/12/2026: decide the product codes a client file named that the shared catalogue
   * lacks (add, merge, skip). The GA director and Admin hold it; it is granted to no other role.
   */
  ProductsReview = 'products.review',
  /**
   * Decided 11/12/2026 (owner): approve or refuse the lead and client files staff send, and delete
   * what a written file put in. The GA director and Admin hold it; it is granted to no other role.
   */
  ImportsReview = 'imports.review',
}

export type Grants = Record<ConfigurableRole, Permission[]>;

/** SCOPE-1: how far a person sees through the agent tree (modules/access decides it). */
export type Reach = 'TENANT' | 'DOWNLINE' | 'OWN' | 'NONE';

/** Per-user colour personalisation. Shape (radius, borders, layout) is not configurable. */
export const UI_THEMES = [
  'light',
  'dark',
  'midnight',
  'soft',
  'contrast',
  'system',
] as const;
export type UiTheme = (typeof UI_THEMES)[number];

/**
 * Decided 16/12/2026 (owner): the sidebar's look, a choice in Settings. `navy` is layout B (the
 * navy band), `light` is layout A (the theme's own surface, each group's hue on a pale tile).
 */
export const UI_SIDEBARS = ['navy', 'light'] as const;
export type UiSidebar = (typeof UI_SIDEBARS)[number];

export interface Appearance {
  theme: UiTheme;
  accent: string;
  sidebar: UiSidebar;
}

export const DEFAULT_APPEARANCE: Appearance = {
  theme: 'light',
  accent: '#0057d2',
  sidebar: 'navy',
};

/** The authenticated user, reloaded from the database on every request (section 2.5, step 2). */
export interface Actor {
  /** USER-16: whether MFA is on, and whether the person's roles or GA require it. */
  mfa?: { enabled: boolean; required: boolean };
  id: string;
  email: string;
  name: string;
  tenantId: string | null;
  roles: Role[];
  agentCode?: string;
  /** The user's bit in the GA's presence and activity bitmaps (users.member_no); none for platform staff. */
  memberNo?: number;
  permissions: Permission[];
  reach: Reach;
  appearance: Appearance;
}

/** TEN-2 + SCOPE-2: defined with the database access that enforces it. */
export type { Scope } from '../core/tenancy/scope.js';
