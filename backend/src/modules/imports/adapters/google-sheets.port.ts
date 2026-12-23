/** A tab of a spreadsheet, with the cells merged across columns (a group's header). */
export interface GoogleTab {
  id: number;
  name: string;
  hidden: boolean;
  /** 1-based row, first and last column as 0-based indexes. */
  merges: { r: number; s: number; e: number }[];
}

export interface GoogleSpreadsheet {
  title: string;
  /** The country its dates are typed for: vi_VN, en_US. */
  locale: string;
  tabs: GoogleTab[];
}

/** One column to read, from a 1-based row down. */
export interface GoogleColumn {
  index: number;
  fromRow: number;
  /** The stored value (a date is its serial number) instead of the text on screen. */
  raw: boolean;
}

export type GoogleCell = string | number | boolean | null;

/**
 * Google Sheets, read only, as a service account the sheet is shared with. A refusal is an
 * `ApiException` whose code says what to fix.
 */
export abstract class GoogleSheets {
  /** The address to share a sheet with; null when this server has no key. */
  abstract email(): Promise<string | null>;
  abstract open(spreadsheetId: string): Promise<GoogleSpreadsheet>;
  /** The first rows of a tab as shown on screen, blank rows kept. */
  abstract head(
    spreadsheetId: string,
    tab: string,
    rows: number,
  ): Promise<GoogleCell[][]>;
  /** Only the columns asked for, so the others (an ID card number) never leave Google. */
  abstract columns(
    spreadsheetId: string,
    tab: string,
    columns: readonly GoogleColumn[],
  ): Promise<GoogleCell[][]>;
}
