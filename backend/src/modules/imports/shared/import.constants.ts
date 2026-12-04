/** IMP-13 names 20,000 rows as the largest supported file. */
export const MAX_ROWS_PER_IMPORT = 20_000;
export const FIRST_DATA_ROW = 2;

/** Open question I: from this many rows a file is written batch by batch; below it, all or nothing. */
export const BATCH_THRESHOLD = 2_000;
export const BATCH_SIZE = 500;

/** Section 2.2: the outbox topic that sends a confirmed large file to the `imports` queue. */
export const IMPORT_COMMIT_REQUESTED = 'import.commit-requested';
/** The BullMQ job id of an import's batched write: one per import, so a sweep can ask about it. */
export const importJobId = (importId: string): string => `import-${importId}`;
