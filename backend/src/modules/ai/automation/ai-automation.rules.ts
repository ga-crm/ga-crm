import {
  inQuietHours,
  minutesOfDay,
  vietnamMinutes,
} from '../../tenants/tenants.api.js';
import type { QuietHours } from '../../tenants/tenants.api.js';
import type { AiTask } from '../chat/ai-router.rules.js';

/** Decided 30/11/2026 (Q-M5): the four kinds of work the assistant does on its own. */
export const AUTOMATIONS = ['morning', 'newLead', 'care', 'weekly'] as const;
export type Automation = (typeof AUTOMATIONS)[number];

/** Friday from 17:00 Vietnam time: the week in review. */
const WEEKLY_FROM = 17 * 60;

/** 0 Sunday ... 6 Saturday, in Vietnam (DATA-2). */
export const vietnamWeekday = (at: Date): number =>
  new Date(at.getTime() + 7 * 3_600_000).getUTCDay();

/**
 * Which scheduled work is due now. Nothing runs inside the GA's quiet hours (NTF-3). The morning
 * brief and care wishes start once the quiet hours end, the brief on weekdays only; the week in
 * review on Friday from 17:00. Each runs once per day and person (the caller claims a key).
 */
export function dueAutomations(
  at: Date,
  quiet: QuietHours,
): Record<'morning' | 'care' | 'weekly', boolean> {
  if (inQuietHours(at, quiet))
    return { morning: false, care: false, weekly: false };
  const minutes = vietnamMinutes(at);
  const day = vietnamWeekday(at);
  const afterQuiet = minutes >= minutesOfDay(quiet.to)!;
  return {
    morning: afterQuiet && day >= 1 && day <= 5,
    care: afterQuiet,
    weekly: day === 5 && minutes >= WEEKLY_FROM,
  };
}

/** What the assistant is asked, in the user's language, with its task (AI-10: no router). */
export const AUTOMATION_QUESTIONS: Record<
  'morning' | 'newLead' | 'birthday' | 'anniversary' | 'weekly',
  { text: string; task: AiTask }
> = {
  morning: {
    text: 'Tóm tắt ngày làm việc hôm nay của tôi: việc quá hạn và việc hôm nay, lead cần gọi trước, khách cần chăm sóc. Gợi ý thứ tự làm.',
    task: 'PLANNING',
  },
  newLead: {
    text: 'Lead này vừa được giao cho tôi. Soạn tin nhắn Zalo chào hỏi đầu tiên và gợi ý thời điểm gọi phù hợp.',
    task: 'CREATIVE',
  },
  birthday: {
    text: 'Hôm nay là sinh nhật khách hàng này. Soạn lời chúc ngắn gọn, chân thành để tôi gửi qua Zalo và gợi ý một món quà nhỏ phù hợp.',
    task: 'CREATIVE',
  },
  anniversary: {
    text: 'Hôm nay là ngày kỷ niệm hợp đồng của khách hàng này. Soạn lời cảm ơn ngắn để tôi gửi qua Zalo và gợi ý điều nên hỏi thăm.',
    task: 'CREATIVE',
  },
  weekly: {
    text: 'Tổng kết tuần này của tôi: lead đã liên hệ, lead quá hạn, khách cần chăm sóc tuần tới. Gợi ý ba việc ưu tiên cho tuần sau.',
    task: 'ANALYSIS',
  },
};

/** A person's switches; all off by default (slice 7f). */
export interface Switches {
  morning: boolean;
  newLead: boolean;
  care: boolean;
  weekly: boolean;
}

export const OFF: Switches = {
  morning: false,
  newLead: false,
  care: false,
  weekly: false,
};
