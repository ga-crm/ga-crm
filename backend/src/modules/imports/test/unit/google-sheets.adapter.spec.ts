import { createVerify, generateKeyPairSync } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ConfigService } from '@nestjs/config';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../../../config/env.validation.js';
import { GoogleSheetsAdapter } from '../../adapters/google-sheets.adapter.js';

const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

describe('GoogleSheetsAdapter (decided 23/12/2026)', () => {
  let folder: string;
  let file: string;
  const adapter = (path?: string) =>
    new GoogleSheetsAdapter({ get: () => path } as unknown as ConfigService<
      Env,
      true
    >);
  /** Answers the token request, then each call in turn. */
  const google = (...answers: Response[]) => {
    const calls: { url: string; init?: RequestInit }[] = [];
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return Promise.resolve(
        url.includes('oauth2')
          ? Response.json({ access_token: 'short-lived', expires_in: 3600 })
          : answers.shift()!,
      );
    });
    return calls;
  };
  const codeOf = (work: Promise<unknown>) =>
    work.then(
      () => 'ok',
      (error: { getResponse(): { error: string } }) =>
        error.getResponse().error,
    );

  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'ga-crm-google-'));
    file = join(folder, 'key.json');
    await writeFile(
      file,
      JSON.stringify({
        client_email: 'crm@test.iam.gserviceaccount.com',
        private_key: privateKey,
        private_key_id: 'k1',
        token_uri: 'https://evil.example/token',
      }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());
  afterAll(() => rm(folder, { recursive: true }));

  it('signs in as the service account, read only, at Google whatever the key file says', async () => {
    const calls = google(
      Response.json({
        properties: { title: 'Lead GA' },
        sheets: [{ properties: { sheetId: 7, title: "Lead's" } }],
      }),
      Response.json({ values: [['A']] }),
    );
    const sheets = adapter(file);
    await expect(sheets.open('abc')).resolves.toMatchObject({
      title: 'Lead GA',
      tabs: [{ id: 7, name: "Lead's", hidden: false, merges: [] }],
    });
    expect(calls[0].url).toBe('https://oauth2.googleapis.com/token');
    const assertion = (calls[0].init!.body as URLSearchParams).get(
      'assertion',
    )!;
    const [head, claims, signature] = assertion.split('.');
    expect(
      createVerify('RSA-SHA256')
        .update(`${head}.${claims}`)
        .verify(publicKey, signature, 'base64url'),
    ).toBe(true);
    expect(
      JSON.parse(Buffer.from(claims, 'base64url').toString()),
    ).toMatchObject({
      iss: 'crm@test.iam.gserviceaccount.com',
      scope: 'https://www.googleapis.com/auth/spreadsheets.readonly',
    });
    // One token serves the next call; a quote in the tab's name is doubled
    await sheets.head('abc', "Lead's", 12);
    expect(calls).toHaveLength(3);
    expect(decodeURIComponent(calls[2].url)).toContain("'Lead''s'!A1:GR12");
  });

  it('asks only for the columns given, stored values apart from shown ones', async () => {
    const calls = google(
      Response.json({ valueRanges: [{ values: [[46376]] }] }),
      Response.json({ valueRanges: [{ values: [['An']] }, {}] }),
    );
    await expect(
      adapter(file).columns('abc', 'Lead', [
        { index: 0, fromRow: 2, raw: false },
        { index: 27, fromRow: 2, raw: true },
        { index: 3, fromRow: 2, raw: false },
      ]),
    ).resolves.toEqual([['An'], [46376], []]);
    const ranges = calls
      .slice(1)
      .map((call) => new URL(call.url).searchParams.getAll('ranges'));
    expect(ranges).toEqual([["'Lead'!AB2:AB"], ["'Lead'!A2:A", "'Lead'!D2:D"]]);
  });

  it('says what to fix when Google refuses', async () => {
    const answer = (status: number, error: object = {}) =>
      codeOf(
        (() => {
          google(Response.json({ error }, { status }));
          return adapter(file).open('abc');
        })(),
      );
    expect(await answer(403)).toBe('google_sheet_access');
    expect(await answer(404)).toBe('google_sheet_access');
    expect(
      await answer(403, { details: [{ reason: 'SERVICE_DISABLED' }] }),
    ).toBe('google_api_disabled');
    expect(await answer(400, { status: 'FAILED_PRECONDITION' })).toBe(
      'google_sheet_format',
    );
    expect(await answer(503)).toBe('google_unavailable');
    expect(await codeOf(adapter().open('abc'))).toBe('google_not_ready');
    expect(await codeOf(adapter(`${file}.none`).open('abc'))).toBe(
      'google_not_ready',
    );
  });
});
