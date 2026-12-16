import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';

/**
 * Decided 17/12/2026 (owner): Quản trị nền tảng > Giám sát hệ thống. The Platform Admin's alone;
 * the period is checked strictly (CLAUDE.md rule 11). The tests have no VictoriaMetrics
 * (METRICS_URL is empty in vitest.config.int.ts), so the page answers that monitoring is off.
 */
describe('Platform monitoring (e2e)', () => {
  let app: INestApplication;
  const signIn = async (email: string, password = PASSWORD) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email, password })
      .expect(200);
    return agent;
  };

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
  });

  afterAll(() => stopApp(app));

  it('only the Platform Admin reads it; a bad period is refused', async () => {
    const platform = await signIn(
      process.env.PLATFORM_ADMIN_EMAIL!,
      process.env.PLATFORM_ADMIN_PASSWORD!,
    );
    expect(
      (await platform.get(`${API}/platform/monitoring`).expect(200)).body,
    ).toEqual({
      state: 'off',
      range: '1h',
      step: 30,
      services: [],
      summary: null,
      charts: [],
    });
    expect(
      (
        await platform
          .get(`${API}/platform/monitoring`)
          .query({ range: '7d' })
          .expect(200)
      ).body.step,
    ).toBe(1_800);
    expect(
      (
        await platform
          .get(`${API}/platform/monitoring`)
          .query({ range: '2d' })
          .expect(400)
      ).body.error,
    ).toBe('invalid_input');

    for (const key of ['head', 'admin']) {
      const user = await signIn(demoEmail(1, key));
      await user.get(`${API}/platform/monitoring`).expect(403);
    }
    await request(app.getHttpServer())
      .get(`${API}/platform/monitoring`)
      .expect(401);
  });
});
