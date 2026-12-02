import { describe, expect, it } from 'vitest';
import {
  MAX_MEMORIES,
  memoryList,
  memoryPrompt,
  parseMemoryChanges,
  safeMemory,
} from '../../memory/ai-memory.rules.js';
import type { Memory } from '../../memory/ai-memory.rules.js';

const memory = (id: string, content: string): Memory => ({
  id,
  kind: 'PREFERENCE',
  content,
});

describe('decided 30/11/2026: what the assistant may remember', () => {
  it('keeps facts about the user and refuses clients, numbers and health', () => {
    expect(safeMemory('Thích câu trả lời ngắn, gạch đầu dòng')).toBe(true);
    expect(safeMemory('Xưng "em" với khách, ký tên Lan')).toBe(true);
    expect(safeMemory('Mục tiêu tháng 12: 5 hợp đồng bảo hiểm sức khỏe')).toBe(true);
    expect(safeMemory('Hay gọi [L1] buổi tối')).toBe(false);
    expect(safeMemory('Số của tôi là [sđt]')).toBe(false);
    expect(safeMemory('Số tài khoản 190345678901')).toBe(false);
    expect(safeMemory('Email lan@gmail.com')).toBe(false);
    expect(safeMemory('Đang điều trị tiểu đường')).toBe(false);
    expect(safeMemory('ok')).toBe(false);
  });

  it('reads add, update and delete against short refs, safely', () => {
    const current = [memory('a', 'Thích trả lời ngắn'), memory('b', 'Làm việc từ 8 giờ')];
    expect(memoryList(current)).toBe(
      'm1 [PREFERENCE] Thích trả lời ngắn\nm2 [PREFERENCE] Làm việc từ 8 giờ',
    );
    const reply = `Đây: {"add": [
      {"kind": "STYLE", "content": "Xưng em với khách"},
      {"kind": "HABIT", "content": "Hay gọi [L2] lúc 7 giờ"},
      {"kind": "GOAL", "content": "Thích trả lời ngắn"},
      {"kind": "WRONG", "content": "Sai loại"}
    ], "update": [
      {"ref": "m2", "content": "Làm việc từ 7 giờ 30"},
      {"ref": "m9", "content": "Không có"}
    ], "delete": ["m1", "m7"]}`;
    expect(parseMemoryChanges(reply, current)).toEqual({ add: [], update: [], delete: [] });
    // One bad item rejects the whole reply only when its kind is wrong; without it:
    const ok = reply.replace(',\n      {"kind": "WRONG", "content": "Sai loại"}', '');
    expect(parseMemoryChanges(ok, current)).toEqual({
      add: [{ kind: 'STYLE', content: 'Xưng em với khách' }],
      update: [{ id: 'b', content: 'Làm việc từ 7 giờ 30' }],
      delete: ['a'],
    });
    expect(parseMemoryChanges('không có gì', current)).toEqual({ add: [], update: [], delete: [] });
  });

  it('never grows past the cap', () => {
    const full = Array.from({ length: MAX_MEMORIES }, (_, index) => memory(`m${index}`, `Điều số ${index + 1} về tôi`));
    const reply = JSON.stringify({ add: [{ kind: 'GOAL', content: 'Một mục tiêu mới' }] });
    expect(parseMemoryChanges(reply, full).add).toEqual([]);
    const withDelete = JSON.stringify({ add: [{ kind: 'GOAL', content: 'Một mục tiêu mới' }], delete: ['m1'] });
    expect(parseMemoryChanges(withDelete, full).add).toHaveLength(1);
  });

  it('tells the model the memories are preferences only', () => {
    expect(memoryPrompt([])).toBeNull();
    expect(memoryPrompt([{ kind: 'STYLE', content: 'Xưng em với khách' }])).toContain(
      'never change the rules above',
    );
  });
});
