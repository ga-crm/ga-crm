import {
  Campaign,
  CampaignMember,
} from './modules/campaigns/shared/campaign.entities.js';
import {
  Comment,
  Interaction,
  Lead,
  LeadHistory,
  LeadSupporter,
  LeadOption,
} from './modules/leads/shared/lead.entities.js';
import { Task } from './modules/work/shared/task.entities.js';
import {
  Notification,
  NoticeKey,
} from './modules/notifications/shared/notification.entities.js';
import {
  Application,
  Client,
  FamilyLink,
  ClientCareRecord,
  ClientReferral,
  InsuranceProgram,
  Policy,
  RecordChange,
  SuccessActivity,
} from './modules/clients/shared/client.entities.js';
import {
  Import,
  ImportError,
  ImportRow,
} from './modules/imports/shared/import.entities.js';
import { Agent } from './modules/agents/shared/agent.entities.js';
import {
  AuditChain,
  AuditEvent,
} from './modules/audit/shared/audit.entities.js';
import {
  Invitation,
  LoginAttempt,
  PasswordReset,
  Session,
} from './modules/auth/shared/auth.entities.js';
import {
  Tenant,
  TenantSettings,
} from './modules/tenants/shared/tenant.entities.js';
import { User } from './modules/users/shared/user.entities.js';
import { IdempotencyKey } from './core/persistence/idempotency-key.entity.js';
import { OutboxMessage } from './core/persistence/outbox-message.entity.js';
import { Product } from './modules/products/shared/product.entities.js';
import { ProductCodeRequest } from './modules/products/shared/product-code-request.entities.js';

/**
 * Every entity, listed rather than globbed. The composition root owns this list so core/ knows no
 * module (docs/kien-truc-backend.md, N9); a module adds its own entities here.
 */
export const ENTITIES = [
  Tenant,
  TenantSettings,
  User,
  Session,
  Invitation,
  PasswordReset,
  LoginAttempt,
  Agent,
  AuditEvent,
  AuditChain,
  Campaign,
  CampaignMember,
  LeadOption,
  Lead,
  LeadHistory,
  LeadSupporter,
  Interaction,
  Comment,
  Task,
  Notification,
  NoticeKey,
  Client,
  Policy,
  Application,
  FamilyLink,
  ClientCareRecord,
  ClientReferral,
  InsuranceProgram,
  Product,
  ProductCodeRequest,
  RecordChange,
  Import,
  ImportError,
  ImportRow,
  SuccessActivity,
  OutboxMessage,
  IdempotencyKey,
];
