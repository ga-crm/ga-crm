import type { AiTier } from '../adapters/ai-providers.constants.js';

/** AI-9: the kinds of question the assistant tells apart (ROLEPLAY and EVALUATION are COACH's). */
export const AI_TASKS = [
  'CHAT',
  'LOOKUP',
  'KNOWLEDGE',
  'ANALYSIS',
  'PLANNING',
  'CREATIVE',
] as const;
export type AiTask = (typeof AI_TASKS)[number];

/** AI-9: the default tier of each task, and whether it may call tools. */
export const TASK_PLAN: Record<AiTask, { tier: AiTier; tools: boolean }> = {
  CHAT: { tier: 'FAST', tools: false },
  LOOKUP: { tier: 'FAST', tools: true },
  KNOWLEDGE: { tier: 'BALANCED', tools: true },
  ANALYSIS: { tier: 'DEEP', tools: true },
  PLANNING: { tier: 'BALANCED', tools: true },
  CREATIVE: { tier: 'BALANCED', tools: true },
};

/** AI-10: the router's instruction. It answers with one word, so every provider can follow it. */
export const ROUTER_PROMPT = `Classify the user's message for a Vietnamese insurance-agency CRM assistant. Answer with exactly one word from this list and nothing else:
CHAT - greetings, thanks, short follow-ups
LOOKUP - facts already in the CRM (a lead, a client, a policy, tasks)
KNOWLEDGE - insurance terms, underwriting, procedures, claims
ANALYSIS - ranking, chance of closing, best product, coverage gaps, upsell
PLANNING - plan for the day or week, next steps
CREATIVE - messages, scripts, gifts, wishes`;

/** The router's answer, when it is one of the tasks. */
export function parseTask(answer: string): AiTask | null {
  const word = /[A-Z]+/.exec(answer.toUpperCase())?.[0];
  return (AI_TASKS as readonly string[]).includes(word ?? '')
    ? (word as AiTask)
    : null;
}

/** Accents and case dropped, so "soạn tin" and "soan tin" match the same rule. */
const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Mark}/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase();

/** AI-10: the keyword rules used when the router fails or answers outside the list. */
const RULES: [AiTask, RegExp][] = [
  [
    'CREATIVE',
    /soan|viet (tin|loi|thiep|kich ban)|tin nhan|zalo|sms|loi chuc|chuc mung|qua tang|kich ban|caption/,
  ],
  [
    'PLANNING',
    /ke hoach|lich (hom nay|tuan|ngay)|hom nay (toi|em|minh)? ?(nen|can|phai)|buoc tiep|uu tien|lam gi truoc|sap xep/,
  ],
  [
    'ANALYSIS',
    /xep hang|kha nang chot|phan tich|san pham (nao|phu hop)|phu hop nhat|lo hong|ban them|ban cheo|so sanh|danh gia/,
  ],
  [
    'KNOWLEDGE',
    /dieu khoan|tham dinh|quy trinh|boi thuong|thu tuc|ho so (yeu cau|boi thuong)|quyen loi|loai tru|thoi gian cho|bieu mau/,
  ],
  [
    'LOOKUP',
    /bao nhieu|danh sach|lead nao|khach nao|hop dong|(ngay|han) dong phi|qua han|sinh nhat|tim |xem /,
  ],
  [
    'CHAT',
    /^(xin chao|chao|hello|hi|cam on|thanks|ok|oke|vang|da)\b/,
  ],
];

/** AI-10: the task by keyword; a question that matches nothing is planning work, the commonest. */
export function taskByRules(question: string): AiTask {
  const text = fold(question.trim());
  return RULES.find(([, pattern]) => pattern.test(text))?.[0] ?? 'PLANNING';
}
