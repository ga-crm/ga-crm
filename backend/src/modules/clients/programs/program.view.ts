import type { InsuranceProgram } from '../shared/client.entities.js';

/** PRG-3: a programme as the catalogue screen shows it. */
export const programView = (program: InsuranceProgram) => ({
  id: program.id as string,
  code: program.code,
  label: program.label,
  productRole: program.productRole,
  productCode: program.productCode ?? null,
  active: program.active,
  sortOrder: program.sortOrder,
});
