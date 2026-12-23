import { createSign } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import type { Env } from '../../../config/env.validation.js';
import { GoogleSheets } from './google-sheets.port.js';
import type {
  GoogleCell,
  GoogleColumn,
  GoogleSpreadsheet,
} from './google-sheets.port.js';

const API = 'https://sheets.googleapis.com/v4/spreadsheets';
/** Fixed here, never read from the key file. */
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';
const TIMEOUT_MS = 30_000;
/** The most columns looked at for headers, as a file's (MAX_COLUMNS of the browser). */
const LAST_COLUMN = 'GR';

interface ServiceKey {
  client_email: string;
  private_key: string;
  private_key_id?: string;
}

/** A 0-based column as its letters: 0 is A, 26 is AA. */
const letters = (index: number): string =>
  (index >= 26 ? letters(Math.floor(index / 26) - 1) : '') +
  String.fromCharCode(65 + (index % 26));
const quoted = (tab: string) => `'${tab.replace(/'/g, "''")}'`;
const base64 = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');
const refused = (code: (typeof ErrorCode)[keyof typeof ErrorCode]) =>
  new ApiException(HttpStatus.CONFLICT, code);

/** The Sheets API over HTTPS with a service account's key (GOOGLE_SHEETS_KEY_FILE). */
@Injectable()
export class GoogleSheetsAdapter extends GoogleSheets {
  private readonly logger = new Logger(GoogleSheetsAdapter.name);
  private key: ServiceKey | null = null;
  private token: { value: string; until: number } | null = null;

  constructor(private readonly config: ConfigService<Env, true>) {
    super();
  }

  async email(): Promise<string | null> {
    return (await this.serviceKey())?.client_email ?? null;
  }

  async open(spreadsheetId: string): Promise<GoogleSpreadsheet> {
    const body = await this.get<{
      properties: { title: string; locale?: string };
      sheets?: {
        properties: { sheetId: number; title: string; hidden?: boolean };
        merges?: {
          startRowIndex: number;
          startColumnIndex: number;
          endColumnIndex: number;
        }[];
      }[];
    }>(
      `${spreadsheetId}?fields=properties(title,locale),sheets(properties(sheetId,title,hidden),merges)`,
    );
    return {
      title: body.properties.title,
      locale: body.properties.locale ?? '',
      tabs: (body.sheets ?? []).map(({ properties, merges }) => ({
        id: properties.sheetId,
        name: properties.title,
        hidden: !!properties.hidden,
        merges: (merges ?? [])
          .filter((item) => item.endColumnIndex - item.startColumnIndex > 1)
          .map((item) => ({
            r: item.startRowIndex + 1,
            s: item.startColumnIndex,
            e: item.endColumnIndex - 1,
          })),
      })),
    };
  }

  async head(
    spreadsheetId: string,
    tab: string,
    rows: number,
  ): Promise<GoogleCell[][]> {
    const range = encodeURIComponent(`${quoted(tab)}!A1:${LAST_COLUMN}${rows}`);
    const body = await this.get<{ values?: GoogleCell[][] }>(
      `${spreadsheetId}/values/${range}?valueRenderOption=FORMATTED_VALUE`,
    );
    return body.values ?? [];
  }

  async columns(
    spreadsheetId: string,
    tab: string,
    columns: readonly GoogleColumn[],
  ): Promise<GoogleCell[][]> {
    const read = new Map<GoogleColumn, GoogleCell[]>();
    for (const raw of [true, false]) {
      const wanted = columns.filter((column) => column.raw === raw);
      if (wanted.length === 0) continue;
      const query = new URLSearchParams({
        majorDimension: 'COLUMNS',
        valueRenderOption: raw ? 'UNFORMATTED_VALUE' : 'FORMATTED_VALUE',
        dateTimeRenderOption: 'SERIAL_NUMBER',
      });
      for (const { index, fromRow } of wanted)
        query.append(
          'ranges',
          `${quoted(tab)}!${letters(index)}${fromRow}:${letters(index)}`,
        );
      const body = await this.get<{
        valueRanges?: { values?: GoogleCell[][] }[];
      }>(`${spreadsheetId}/values:batchGet?${query.toString()}`);
      wanted.forEach((column, at) =>
        read.set(column, body.valueRanges?.[at]?.values?.[0] ?? []),
      );
    }
    return columns.map((column) => read.get(column) ?? []);
  }

  private async get<T>(path: string): Promise<T> {
    const authorization = `Bearer ${await this.accessToken()}`;
    const response = await this.fetch(`${API}/${path}`, {
      headers: { authorization },
    });
    if (response.ok) return (await response.json()) as T;
    const body = (await response.json().catch(() => null)) as {
      error?: {
        status?: string;
        message?: string;
        details?: { reason?: string }[];
      };
    } | null;
    const error = body?.error;
    // Never the message's text in the log: Google quotes the range, which names the tab
    this.logger.warn(
      `Google Sheets answered ${response.status} ${error?.status ?? ''}`,
    );
    if (error?.details?.some((item) => item.reason === 'SERVICE_DISABLED'))
      throw refused(ErrorCode.GoogleApiDisabled);
    if (response.status === 403 || response.status === 404)
      throw refused(ErrorCode.GoogleSheetAccess);
    // An .xlsx opened in Google Sheets is not a Google Sheet, and the API does not read it
    if (error?.status === 'FAILED_PRECONDITION')
      throw refused(ErrorCode.GoogleSheetFormat);
    if (response.status === 400) throw refused(ErrorCode.GoogleSheetTab);
    if (response.status === 401) this.token = null;
    throw refused(ErrorCode.GoogleUnavailable);
  }

  /** RFC 7523: a signed claim is traded for a token good for an hour. */
  private async accessToken(): Promise<string> {
    const now = Date.now();
    if (this.token && this.token.until > now) return this.token.value;
    const key = await this.serviceKey();
    if (!key) throw refused(ErrorCode.GoogleNotReady);
    const issued = Math.floor(now / 1000);
    const claim = `${base64({ alg: 'RS256', typ: 'JWT', kid: key.private_key_id })}.${base64(
      {
        iss: key.client_email,
        scope: SCOPE,
        aud: TOKEN_URL,
        iat: issued,
        exp: issued + 3600,
      },
    )}`;
    let signature: string;
    try {
      signature = createSign('RSA-SHA256')
        .update(claim)
        .sign(key.private_key, 'base64url');
    } catch {
      throw refused(ErrorCode.GoogleNotReady);
    }
    const response = await this.fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${claim}.${signature}`,
      }),
    });
    if (!response.ok) {
      this.logger.warn(`Google refused the service key: ${response.status}`);
      // 4xx: the key was deleted or its account disabled
      throw refused(
        response.status < 500
          ? ErrorCode.GoogleNotReady
          : ErrorCode.GoogleUnavailable,
      );
    }
    const { access_token: value, expires_in: seconds } =
      (await response.json()) as { access_token: string; expires_in: number };
    this.token = { value, until: now + (seconds - 60) * 1000 };
    return value;
  }

  private async fetch(url: string, init: RequestInit): Promise<Response> {
    try {
      return await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw refused(ErrorCode.GoogleUnavailable);
    }
  }

  private async serviceKey(): Promise<ServiceKey | null> {
    if (this.key) return this.key;
    const path = this.config.get('GOOGLE_SHEETS_KEY_FILE', { infer: true });
    if (!path) return null;
    try {
      const key = JSON.parse(await readFile(path, 'utf8')) as ServiceKey;
      if (key.client_email && key.private_key) return (this.key = key);
      this.logger.error('GOOGLE_SHEETS_KEY_FILE is not a service account key');
    } catch {
      // The path only: a parse error would quote the key
      this.logger.error('GOOGLE_SHEETS_KEY_FILE cannot be read');
    }
    return null;
  }
}
