import type { Scope } from '../../../common/rbac.js';
import type { AiTier } from '../adapters/ai-providers.constants.js';
import type { Memory } from '../memory/ai-memory.rules.js';
import type { ModelRef } from '../settings/ai-settings.rules.js';
import type { AiUsage } from '../usage/ai-usage.rules.js';
import type { PseudonymMap } from '../privacy/pseudonymizer.rules.js';
import type { AiTask } from './ai-router.rules.js';

export interface ConversationRow {
  id: string;
  agentId: string;
  context: string;
  contextRef: string | null;
  title: string;
  pseudonyms: PseudonymMap;
  summary: string | null;
  /** As text, to the microsecond: a JS Date would cut it to the millisecond and re-read a message. */
  summaryUntil: string | null;
  updatedAt: Date;
}

export interface MessageRow {
  id: string;
  role: 'USER' | 'ASSISTANT';
  content: string;
  task: string | null;
  provider: string | null;
  model: string | null;
  /** Slice 7b-4: the user's 👍 / 👎 */
  feedback: 'UP' | 'DOWN' | null;
  feedbackReason: string | null;
  createdAt: Date;
}

export interface Preferences {
  suggestions: boolean;
  memory: boolean;
}

export interface AiStreamEvent {
  event: 'meta' | 'delta' | 'tool' | 'done' | 'suggestions' | 'error';
  data: Record<string, unknown>;
}

/** A question saved and checked, ready to stream its answer. */
export interface PreparedTurn {
  scope: Scope;
  conversation: ConversationRow;
  history: MessageRow[];
  /** Older messages the summary does not cover yet. */
  unsummarised: number;
  text: string;
  /** AI-10: a quick question names its task and skips the router. */
  task: AiTask | null;
  tiers: Record<AiTier, ModelRef>;
  router: ModelRef;
  /** Decided 30/11/2026: next-question suggestions, unless the user turned them off. */
  suggestions: boolean;
  /** Slice 7e: whether the assistant learns from this user, and what it remembers. */
  learning: boolean;
  memories: Pick<Memory, 'kind' | 'content'>[];
}

/** One model call, for its usage row (AI-38). */
export interface ModelCall {
  feature: 'CHAT' | 'ROUTER' | 'SUMMARY' | 'SUGGESTIONS';
  tier: AiTier;
  provider: string;
  model: string;
  usage: AiUsage;
  estimated: boolean;
}
