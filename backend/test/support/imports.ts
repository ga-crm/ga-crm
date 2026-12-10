import { expect } from 'vitest';
import type request from 'supertest';

type TestAgent = ReturnType<typeof request.agent>;

const API = '/api/v1';

/**
 * Confirms a checked import. Decided 11/12/2026: a staff member's lead or client file is not
 * written by its uploader; it is sent for review and the GA director (or Admin) approves it, which
 * writes it as the uploader. Returns the last response, whose body is the import.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a response body, as supertest types it
export async function confirmImport(
  by: TestAgent,
  id: string,
  reviewer: TestAgent,
): Promise<{ body: any }> {
  const res = await by.post(`${API}/imports/${id}/commit`);
  if (res.status === 409 && res.body.error === 'import_review_required') {
    await by.post(`${API}/imports/${id}/submit`).expect(200);
    return reviewer.post(`${API}/imports/${id}/approve`).expect(200);
  }
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res;
}
