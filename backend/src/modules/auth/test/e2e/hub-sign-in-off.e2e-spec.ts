import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';

/** A file of its own: the settings are read once per file. */
describe('Without a marketing hub on this server (e2e)', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await startApp();
  });
  afterAll(async () => {
    await stopApp(app);
  });
  it('says so', async () => {
    const { body } = await request(app.getHttpServer())
      .post(`/api/v1/auth/hub/token`)
      .send({ code: 'a'.repeat(43), codeVerifier: 'b'.repeat(43) })
      .expect(503);
    expect(body.error).toBe('hub_not_ready');
  });
});
