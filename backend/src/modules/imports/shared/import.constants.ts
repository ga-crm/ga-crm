/** IMP-13 names 20,000 rows as the largest supported file. */
export const MAX_ROWS_PER_IMPORT = 20_000;
export const FIRST_DATA_ROW = 2;

/** Open question I: from this many rows a file is written batch by batch; below it, all or nothing. */
export const BATCH_THRESHOLD = 2_000;
export const BATCH_SIZE = 500;
