import type { ImportError } from './import.entities.js';

/** An import error before it is stored. */
export type NewError = Omit<
  ImportError,
  'id' | 'crossRow' | 'column' | 'recordKey'
> & {
  column?: string | null;
  recordKey?: string | null;
  crossRow?: boolean;
};
