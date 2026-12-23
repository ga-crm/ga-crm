import type { Handover } from '../../clients/clients.api.js';
import type { KeptRow } from '../google-sheet-reading/google-sheet-rows.rules.js';

/** Decided 24/12/2026 (owner): a GA links one sheet of its leads and one of its clients. */
export type SheetKind = 'LEADS' | 'CLIENTS';

/** IDLE: never read. CHECKED: read on request, clean, nothing written. */
export type SheetLinkStatus = 'IDLE' | 'CHECKED' | 'OK' | 'BLOCKED' | 'FAILED';

/** A field and the sheet's column it is read from. */
export interface LinkedColumn {
  field: string;
  header: string;
  index: number;
}

export interface LinkedAgent {
  value: string;
  agentCode: string | null;
}

export interface GoogleSheetLink {
  id: string;
  kind: SheetKind;
  tenantId: string;
  spreadsheetId: string;
  title: string;
  tabId: number;
  tabName: string;
  headerRow: number;
  columns: LinkedColumn[];
  agents: LinkedAgent[];
  enabled: boolean;
  ownerId: string;
  status: SheetLinkStatus;
  errorCode: string | null;
  errorDetail: string | null;
  problemSince: Date | null;
  openImportId: string | null;
  writtenImportId: string | null;
  lastRunAt: Date | null;
  lastSuccessAt: Date | null;
  /** IMP-26: edited rows the CRM kept its own data for. */
  keptRows: KeptRow[];
  /** What the GA director confirmed and no run has written yet. */
  handovers: Handover[];
}

/** The link as its page reads it. */
export type ShownLink = GoogleSheetLink & {
  ownerName: string;
  running: boolean;
};

/** The link as a run takes it, with what it already took in. */
export type ClaimedLink = GoogleSheetLink & {
  rowHashes: string[];
  hashFields: string[];
};

/** How a run ended, as it is stored. */
export type RunOutcome = Pick<
  GoogleSheetLink,
  'status' | 'errorCode' | 'errorDetail' | 'openImportId'
> &
  Partial<
    Pick<
      ClaimedLink,
      'writtenImportId' | 'rowHashes' | 'hashFields' | 'keptRows'
    >
  >;

/** An error or warning of the sheet's import, as it is stored. */
export interface SheetProblem {
  sheet: string;
  row: number;
  column: string | null;
  code: string;
  recordKey: string | null;
  messageVi: string;
  severity: 'error' | 'warning';
}
