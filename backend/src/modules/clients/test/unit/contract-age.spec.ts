import { ageOn } from '../../contracts/contract-export.util.js';

/** Decided 07/12/2026: "Tuổi" of the client file follows the birth date, in whole years. */
describe('contract file age', () => {
  it('counts whole years on the day of the file; no birth date leaves it blank', () => {
    expect(ageOn('1985-05-12', '2026-05-11')).toBe(40);
    expect(ageOn('1985-05-12', '2026-05-12')).toBe(41);
    expect(ageOn(null, '2026-05-12')).toBeNull();
  });
});
