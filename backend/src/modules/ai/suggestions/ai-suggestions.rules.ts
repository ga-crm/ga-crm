import { z } from 'zod';
import { AI_TASKS } from '../chat/ai-router.rules.js';
import type { AiTask } from '../chat/ai-router.rules.js';

/** Decided 30/11/2026: up to 3 next questions after an answer. */
export const MAX_SUGGESTIONS = 3;

export interface Suggestion {
  /** The button text, at most 60 characters (AI-1's quick-question limit). */
  label: string;
  /** What is sent when pressed, with tokens such as [L1] kept. */
  text: string;
  /** Sent with the question, so the router is skipped (AI-10). */
  task: AiTask;
}

/**
 * The instruction for the fast model. It sees only the last question and answer, already
 * pseudonymised (AI-19), and answers with JSON in plain text so every provider can follow it.
 */
export const SUGGESTIONS_PROMPT = `You suggest what a Vietnamese insurance agent may ask their CRM assistant next.
Read the last question and answer, then reply with a JSON array of at most ${MAX_SUGGESTIONS} objects and nothing else:
[{"label": "...", "text": "...", "task": "..."}]
- label: the button text in Vietnamese, at most 60 characters.
- text: the full question in Vietnamese, as the agent would ask it, at most 200 characters.
- task: one of ${AI_TASKS.join(', ')}.
- Keep tokens such as [L1] or [K2] exactly as written; never write a real name, phone number or ID number.
- Suggest useful next steps only (follow-up actions, drafting a message, planning); no repeats of the question.`;

const SUGGESTION = z.object({
  label: z.string().trim().min(1).max(60),
  text: z.string().trim().min(1).max(200),
  task: z.enum(AI_TASKS),
});

/**
 * The suggestions in the model's reply, or none when it is not the JSON asked for. Long labels are
 * cut, unknown tasks dropped, duplicates of the question removed.
 */
export function parseSuggestions(reply: string, question: string): Suggestion[] {
  const json = /\[[\s\S]*\]/.exec(reply)?.[0];
  if (!json) return [];
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  const asked = question.trim().toLowerCase();
  const seen = new Set<string>();
  const out: Suggestion[] = [];
  for (const item of raw) {
    const candidate =
      item && typeof item === 'object'
        ? {
            ...(item as Record<string, unknown>),
            label:
              typeof (item as { label?: unknown }).label === 'string'
                ? ((item as { label: string }).label.trim().slice(0, 60))
                : undefined,
          }
        : item;
    const parsed = SUGGESTION.safeParse(candidate);
    if (!parsed.success) continue;
    const key = parsed.data.text.toLowerCase();
    if (key === asked || seen.has(key)) continue;
    seen.add(key);
    out.push(parsed.data);
    if (out.length === MAX_SUGGESTIONS) break;
  }
  return out;
}
