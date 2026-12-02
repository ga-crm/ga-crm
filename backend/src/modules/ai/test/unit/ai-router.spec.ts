import { describe, expect, it } from 'vitest';
import { parseTask, TASK_PLAN, taskByRules } from '../../chat/ai-router.rules.js';

describe('AI-9, AI-10: routing a question', () => {
  it('reads the router answer only when it is one of the tasks', () => {
    expect(parseTask('LOOKUP')).toBe('LOOKUP');
    expect(parseTask(' creative.\n')).toBe('CREATIVE');
    expect(parseTask('ROLEPLAY')).toBeNull();
    expect(parseTask('')).toBeNull();
  });

  it('falls back to Vietnamese keyword rules, with or without accents', () => {
    expect(taskByRules('Soạn tin Zalo chúc mừng sinh nhật')).toBe('CREATIVE');
    expect(taskByRules('soan tin zalo')).toBe('CREATIVE');
    expect(taskByRules('Hôm nay tôi nên làm gì?')).toBe('PLANNING');
    expect(taskByRules('Lead nào có khả năng chốt cao nhất?')).toBe('ANALYSIS');
    expect(taskByRules('Thời gian chờ của quyền lợi bệnh hiểm nghèo?')).toBe(
      'KNOWLEDGE',
    );
    expect(taskByRules('Tôi có bao nhiêu lead quá hạn?')).toBe('LOOKUP');
    expect(taskByRules('Cảm ơn bạn')).toBe('CHAT');
    expect(taskByRules('???')).toBe('PLANNING');
  });

  it('CHAT never calls tools; analysis goes to the deep tier', () => {
    expect(TASK_PLAN.CHAT).toEqual({ tier: 'FAST', tools: false });
    expect(TASK_PLAN.ANALYSIS.tier).toBe('DEEP');
  });
});
