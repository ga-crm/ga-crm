import { plainToInstance } from 'class-transformer';
import { IsOptional, validateSync } from 'class-validator';
import {
  IsCalendarDate,
  IsNotFutureDate,
  IsOnOrAfter,
  todayInVietnam,
} from './validators.js';

class Range {
  @IsOptional()
  @IsNotFutureDate()
  from?: string;

  @IsOptional()
  @IsNotFutureDate()
  @IsOnOrAfter('from')
  to?: string;
}

class AnyDay {
  @IsCalendarDate()
  day!: string;
}

const errors = (value: Record<string, unknown>) =>
  validateSync(plainToInstance(Range, value)).map((error) => error.property);
const shift = (days: number) => {
  const date = new Date(`${todayInVietnam()}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

describe('Date filters (decided 15/12/2026)', () => {
  it('DATA-2: only real days written YYYY-MM-DD', () => {
    for (const day of ['2026-02-30', '2026-13-01', '15/12/2026', '2026-1-5', '1899-12-31', ''])
      expect(validateSync(plainToInstance(AnyDay, { day }))).not.toHaveLength(0);
    expect(validateSync(plainToInstance(AnyDay, { day: '2024-02-29' }))).toHaveLength(0);
  });

  it('a filter over what happened ends today at the latest', () => {
    expect(errors({ from: shift(-7), to: todayInVietnam() })).toEqual([]);
    expect(errors({ to: shift(1) })).toEqual(['to']);
    expect(errors({ from: shift(1) })).toEqual(['from']);
  });

  it('the end is not before the start; one end alone is fine', () => {
    expect(errors({ from: shift(-1), to: shift(-2) })).toEqual(['to']);
    expect(errors({ from: shift(-2), to: shift(-2) })).toEqual([]);
    expect(errors({ from: shift(-2) })).toEqual([]);
    expect(errors({ to: shift(-2) })).toEqual([]);
    expect(errors({})).toEqual([]);
  });
});
