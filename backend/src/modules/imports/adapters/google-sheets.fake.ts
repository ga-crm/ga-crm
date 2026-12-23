import { HttpStatus } from '@nestjs/common';
import { ApiException } from '../../../common/errors.js';
import type { ErrorCode } from '../../../common/errors.js';
import { GoogleSheets } from './google-sheets.port.js';
import type {
  GoogleCell,
  GoogleColumn,
  GoogleSpreadsheet,
} from './google-sheets.port.js';

/** A Google Sheet in memory, for the tests: `rows` is the tab from row 1. */
export class FakeGoogleSheets extends GoogleSheets {
  title = 'Chia Lead GA';
  tab = 'Chia Lead';
  locale = 'vi_VN';
  rows: GoogleCell[][] = [];
  refuse: (typeof ErrorCode)[keyof typeof ErrorCode] | null = null;
  /** The column indexes read so far: a test checks what was never asked for. */
  readonly asked = new Set<number>();

  email(): Promise<string | null> {
    return Promise.resolve('crm@test.iam.gserviceaccount.com');
  }

  open(): Promise<GoogleSpreadsheet> {
    if (this.refuse)
      return Promise.reject(
        new ApiException(HttpStatus.CONFLICT, this.refuse),
      );
    return Promise.resolve({
      title: this.title,
      locale: this.locale,
      tabs: [{ id: 7, name: this.tab, hidden: false, merges: [] }],
    });
  }

  head(_id: string, _tab: string, rows: number): Promise<GoogleCell[][]> {
    return Promise.resolve(this.rows.slice(0, rows));
  }

  columns(
    _id: string,
    _tab: string,
    columns: readonly GoogleColumn[],
  ): Promise<GoogleCell[][]> {
    return Promise.resolve(
      columns.map(({ index, fromRow }) => {
        this.asked.add(index);
        return this.rows
          .slice(fromRow - 1)
          .map((row) => row[index] ?? null);
      }),
    );
  }
}
