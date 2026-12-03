import { describe, expect, it } from 'vitest';
import { parseSuggestions } from '../../suggestions/ai-suggestions.rules.js';

describe('decided 30/11/2026: next-question suggestions', () => {
  it('reads up to three suggestions from the JSON in the reply', () => {
    const reply = `Đây là gợi ý:
[
  {"label": "Soạn tin cho [L1]", "text": "Soạn tin Zalo hẹn gặp [L1] tuần này", "task": "CREATIVE"},
  {"label": "Kế hoạch ngày mai", "text": "Lên kế hoạch ngày mai cho tôi", "task": "PLANNING"},
  {"label": "Lead quá hạn", "text": "Tôi còn lead nào quá hạn?", "task": "LOOKUP"},
  {"label": "Thêm", "text": "Một câu nữa", "task": "CHAT"}
]`;
    expect(parseSuggestions(reply, 'Hôm nay tôi làm gì?')).toEqual([
      { label: 'Soạn tin cho [L1]', text: 'Soạn tin Zalo hẹn gặp [L1] tuần này', task: 'CREATIVE' },
      { label: 'Kế hoạch ngày mai', text: 'Lên kế hoạch ngày mai cho tôi', task: 'PLANNING' },
      { label: 'Lead quá hạn', text: 'Tôi còn lead nào quá hạn?', task: 'LOOKUP' },
    ]);
  });

  it('drops bad items, repeats of the question and duplicates; a reply without JSON gives none', () => {
    const reply = JSON.stringify([
      { label: 'x'.repeat(80), text: 'Câu dài nhãn', task: 'PLANNING' },
      { label: 'Sai loại', text: 'Câu hỏi', task: 'ROLEPLAY' },
      { label: 'Lặp', text: 'hôm nay tôi làm gì?', task: 'PLANNING' },
      { label: 'Trùng', text: 'Câu dài nhãn', task: 'PLANNING' },
    ]);
    expect(parseSuggestions(reply, 'Hôm nay tôi làm gì?')).toEqual([
      { label: 'x'.repeat(60), text: 'Câu dài nhãn', task: 'PLANNING' },
    ]);
    expect(parseSuggestions('Không có gợi ý.', 'x')).toEqual([]);
    expect(parseSuggestions('[{broken', 'x')).toEqual([]);
  });
});
