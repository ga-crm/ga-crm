import { describe, expect, it } from 'vitest';
import { oneRowPerClient } from '../../planning/client-rows.rules.js';

/** Decided 24/12/2026 (owner): the rows of one client in a Google Sheet, one per policy. */
describe('one client over several rows', () => {
  const row = (rowNo: number, data: object) => ({
    rowNo,
    data: { clientCode: '0000000001', name: 'Lê An', ...data },
  });

  it('puts together what the rows say, each filling the blanks of the others', () => {
    const { clients, issues } = oneRowPerClient([
      row(2, { gender: 'Nam' }),
      row(3, { name: 'LÊ  AN', loyaltyPoints: 0 }),
      row(4, { clientCode: '0000000002' }),
    ]);
    expect(issues).toEqual([]);
    expect(clients).toEqual([
      row(2, { gender: 'Nam', loyaltyPoints: 0 }),
      row(4, { clientCode: '0000000002' }),
    ]);
  });

  it('says which cell differs, and from which row', () => {
    const { issues } = oneRowPerClient([
      row(2, { gender: 'Nam' }),
      row(3, { gender: 'Nữ', name: 'Le An' }),
    ]);
    expect(issues).toEqual([
      expect.objectContaining({
        row: 3,
        column: 'Bên Mua BH',
        code: 'client_rows_differ',
        value: '2',
      }),
      expect.objectContaining({ row: 3, column: 'Giới Tính', value: '2' }),
    ]);
  });
});
