import { describe, expect, it } from 'vitest';
import {
  hearsType,
  readerOf,
  typesFor,
  watchersHearComment,
} from '../../shared/notice-roles.rules.js';

const UPDATES = ['TEAM_CONTACT', 'TEAM_LEAD', 'TEAM_CLIENT'] as const;
const LATE = ['TEAM_OVERDUE', 'TEAM_CARE_DUE', 'TEAM_NEXT_MISSED'] as const;

describe('who hears what, by role (decided 23/12/2026)', () => {
  it('someone with several roles hears as the highest', () => {
    expect(readerOf(['FC'])).toBe('AGENT');
    expect(readerOf(['UM', 'FC'])).toBe('MANAGER');
    expect(readerOf(['BM'])).toBe('MANAGER');
    expect(readerOf(['ADMIN'])).toBe('WATCHER');
    expect(readerOf(['UM', 'GAD'])).toBe('WATCHER');
  });

  it('a FC hears reminders, what is handed over, comments and messages, nothing about others', () => {
    for (const type of [
      'LEAD_ASSIGNED',
      'CLIENT_ASSIGNED',
      'TASK_DUE',
      'TASKS_OVERDUE',
      'APPOINTMENT_SOON',
      'LEAD_DEADLINE_SOON',
      'LEAD_CARE_DUE',
      'LEAD_NEXT_MISSED',
      'LEAD_COMMENT',
      'CLIENT_COMMENT',
      'MENTION',
      'CHAT_UNREAD',
    ] as const)
      expect(hearsType(['FC'], type)).toBe(true);
    for (const type of [
      ...UPDATES,
      ...LATE,
      'TEAM_COMMENT',
      'CLIENT_SIGNALS',
      'FORM_REREGISTERED',
      'AI_AUTOMATION',
    ] as const)
      expect(hearsType(['FC'], type)).toBe(false);
  });

  it('a UM or BM hears everything about their line', () => {
    for (const type of [...UPDATES, ...LATE, 'TEAM_COMMENT', 'CLIENT_SIGNALS'] as const)
      expect(hearsType(['UM', 'FC'], type)).toBe(true);
  });

  it('the director and Admin hear comments and late leads, not each update', () => {
    for (const role of ['GAD', 'ADMIN']) {
      const heard = typesFor([role]);
      expect(heard).toEqual(expect.arrayContaining([...LATE, 'TEAM_COMMENT', 'ASSIGN_REQUESTED']));
      for (const type of UPDATES) expect(heard).not.toContain(type);
    }
  });

  it("a comment reaches them when a UM or BM writes it on someone else's customer", () => {
    expect(watchersHearComment(['UM', 'FC'], true)).toBe(true);
    expect(watchersHearComment(['BM'], true)).toBe(true);
    expect(watchersHearComment(['UM'], false)).toBe(false);
    expect(watchersHearComment(['FC'], true)).toBe(false);
  });
});
