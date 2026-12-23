import { Column, Entity, PrimaryColumn } from 'typeorm';
import type { Handover, WantedHandover } from '../../clients/clients.api.js';

/** IMP-2 */
export enum ImportStatus {
  Parsing = 'PARSING',
  Validated = 'VALIDATED',
  /** Open question I: a large file being written batch by batch in the background. */
  Committing = 'COMMITTING',
  Committed = 'COMMITTED',
  Failed = 'FAILED',
  /** Decided 11/12/2026: checked and sent by a staff member; waits for the GA director or Admin. */
  PendingReview = 'PENDING_REVIEW',
  /** Decided 11/12/2026: sent back with a note; nothing was written and the uploader sends it again. */
  Rejected = 'REJECTED',
  /** Decided 11/12/2026: written, then what it put in was deleted; the uploader sends it again. */
  Reverted = 'REVERTED',
}

/** Open question I: batches written so far, and the rows of batches that could not be saved. */
export interface ImportProgress {
  done: number;
  total: number;
  failedBatches: number;
  failedRows: number;
}

export const IMPORT_KINDS = ['SUCCESS', 'LEADS'] as const;
export type ImportKind = (typeof IMPORT_KINDS)[number];

/**
 * Decided 30/11/2026: the one kind of Success data an import takes, one per "Dữ liệu" screen.
 * CLIENTS is 02-05, AGENTS is 01, ACTIVITIES is 07. Lead files have none.
 */
export const IMPORT_SCOPES = ['CLIENTS', 'AGENTS', 'ACTIVITIES'] as const;
export type ImportScope = (typeof IMPORT_SCOPES)[number];

export type ImportSource = 'FILE' | 'GOOGLE_SHEET';

export type SheetStatus = 'READY' | 'BLOCKED' | 'LATER' | 'IGNORED';

/** One sheet of a file: its plan, then its counts. */
export interface ImportSheet {
  name: string;
  status: SheetStatus;
  reason?: string;
  /** The template fields sent for this sheet, and the file column each one was read from. */
  fields: string[];
  present: number[];
  missingRequired: string[];
  banned: string[];
  found: number;
  inserted: number;
  updated: number;
  rejected: number;
  skipped: number;
  warnings: number;
  managersCreated: number;
}

const id = () => PrimaryColumn({ type: 'uuid', default: () => 'uuidv7()' });
const text = () => Column({ type: 'text', nullable: true });

/** Section 18.6. No original file is kept until object storage exists. */
@Entity('imports')
export class Import {
  @id() id: string;
  @Column({ type: 'uuid' }) tenantId: string;
  @Column({ type: 'uuid' }) userId: string;
  @text() agentCode: string | null;
  @Column({ type: 'text' }) kind: ImportKind;
  /** Decided 30/11/2026: null for lead files and for imports made before scopes existed. */
  @Column({ type: 'text', nullable: true }) scope: ImportScope | null;
  /** Decided 03/12/2026: the agent whose contract list this is (IMP-16 as an agent's file). */
  @text() agentFile: string | null;
  @Column({ type: 'text' }) fileName: string;
  /** Decided 23/12/2026: a file someone uploaded, or the GA's linked Google Sheet. */
  @Column({ type: 'text', default: 'FILE' }) source: ImportSource;
  @Column({ type: 'date' }) snapshotDate: string;
  @Column({ type: 'text' }) status: ImportStatus;
  @Column({ type: 'jsonb', default: () => `'[]'` }) sheets: ImportSheet[];
  /** IMP-24 */
  @Column({ type: 'jsonb', default: () => `'[]'` }) agentMapping: {
    value: string;
    agentCode: string | null;
  }[];
  /**
   * Decided 24/12/2026 (owner): policies and clients a Google Sheet gives to other agents, those the
   * GA director confirmed and those still waiting. Null for files.
   */
  @Column({ type: 'jsonb', nullable: true }) handovers: {
    confirmed: Handover[];
    wanted: WantedHandover[];
  } | null;
  @Column({ type: 'timestamptz', nullable: true }) committedAt: Date | null;
  /** Open question I: how far a batched write got; null for files written in one go. */
  @Column({ type: 'jsonb', nullable: true }) progress: ImportProgress | null;
  /** Decided 11/12/2026: sent for review, and the review (approve or refuse, with its note). */
  @Column({ type: 'timestamptz', nullable: true }) submittedAt: Date | null;
  @Column({ type: 'uuid', nullable: true }) reviewedBy: string | null;
  @Column({ type: 'timestamptz', nullable: true }) reviewedAt: Date | null;
  @text() reviewNote: string | null;
  /** Decided 11/12/2026: what the written file put in was deleted, by whom, when and why. */
  @Column({ type: 'uuid', nullable: true }) revertedBy: string | null;
  @Column({ type: 'timestamptz', nullable: true }) revertedAt: Date | null;
  @text() revertNote: string | null;
  @Column({ type: 'timestamptz', default: () => 'now()' }) createdAt: Date;
  @Column({ type: 'timestamptz', default: () => 'now()' }) updatedAt: Date;
}

/** IMP-10. Row 1 means the problem is with the sheet or its header. */
@Entity('import_errors')
export class ImportError {
  @id() id: string;
  @Column({ type: 'uuid' }) tenantId: string;
  @Column({ type: 'uuid' }) importId: string;
  @Column({ type: 'text' }) sheet: string;
  @Column({ type: 'integer' }) row: number;
  @text() column: string | null;
  @Column({ type: 'text' }) code: string;
  @text() recordKey: string | null;
  @Column({ type: 'text' }) messageVi: string;
  @Column({ type: 'text' }) severity: 'error' | 'warning' | 'skipped';
  @Column({ type: 'boolean', default: false }) crossRow: boolean;
}

/** Section 18.6: staging. */
@Entity('import_rows')
export class ImportRow {
  @id() id: string;
  @Column({ type: 'uuid' }) tenantId: string;
  @Column({ type: 'uuid' }) importId: string;
  @Column({ type: 'text' }) sheet: string;
  @Column({ type: 'integer' }) rowNo: number;
  /** Null for a row refused at the cell stage, which planning and writing skip. */
  @Column({ type: 'text', nullable: true }) key: string | null;
  @Column({ type: 'jsonb', nullable: true }) data: Record<
    string,
    unknown
  > | null;
  /** Decided 11/12/2026: the cells it was read from, in the order of the sheet's fields. */
  @Column({ type: 'jsonb', nullable: true }) cells: unknown[] | null;
  @Column({ type: 'timestamptz', default: () => 'now()' }) createdAt: Date;
}
