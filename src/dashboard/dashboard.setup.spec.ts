import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { setupDashboard } from './dashboard.setup.js';

const INDEX = '<!doctype html><title>NotifyHub</title>';

/** A fake dashboard build: index.html and one hashed asset. */
function fakeBuild(): string {
  const dir = mkdtempSync(join(tmpdir(), 'notifyhub-dashboard-'));
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'index.html'), INDEX);
  writeFileSync(join(dir, 'assets', 'index-abc123.js'), 'console.log(1)');
  writeFileSync(join(dir, 'favicon.svg'), '<svg/>');
  return dir;
}

async function createApp(distDir: string, enabled = true) {
  const values: Record<string, unknown> = {
    DASHBOARD_ENABLED: enabled,
    PORT: 3000,
  };
  const moduleRef = await Test.createTestingModule({
    providers: [
      {
        provide: ConfigService,
        useValue: { get: (key: string) => values[key] },
      },
    ],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({
    logger: false,
  });
  setupDashboard(app, distDir);
  await app.init();
  return app;
}

describe('setupDashboard', () => {
  let dir: string;
  let app: NestExpressApplication;

  beforeEach(() => {
    dir = fakeBuild();
  });
  afterEach(async () => {
    await app?.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('redirects / to the dashboard', async () => {
    app = await createApp(dir);
    await request(app.getHttpServer())
      .get('/')
      .expect(302)
      .expect('Location', '/dashboard/');
  });

  it.each(['/dashboard', '/dashboard/', '/dashboard/login', '/dashboard/a/b'])(
    'serves index.html for the page %s, never cached',
    async (path) => {
      app = await createApp(dir);
      const res = await request(app.getHttpServer()).get(path).expect(200);
      expect(res.text).toBe(INDEX);
      expect(res.headers['cache-control']).toBe('no-cache');
    },
  );

  it('serves hashed build files with a long cache', async () => {
    app = await createApp(dir);
    const res = await request(app.getHttpServer())
      .get('/dashboard/assets/index-abc123.js')
      .expect(200);
    expect(res.headers['cache-control']).toBe(
      'public, max-age=31536000, immutable',
    );
  });

  it('serves other build files without a long cache', async () => {
    app = await createApp(dir);
    const res = await request(app.getHttpServer())
      .get('/dashboard/favicon.svg')
      .expect(200);
    expect(res.headers['cache-control']).toBe('no-cache');
  });

  it.each(['/dashboard/assets/missing.js', '/dashboard/missing.png'])(
    'answers 404 for the missing file %s, not index.html',
    async (path) => {
      app = await createApp(dir);
      await request(app.getHttpServer()).get(path).expect(404);
    },
  );

  it('serves nothing when DASHBOARD_ENABLED=false', async () => {
    app = await createApp(dir, false);
    await request(app.getHttpServer()).get('/dashboard/').expect(404);
    await request(app.getHttpServer()).get('/').expect(404);
  });

  it('serves nothing when the dashboard was not built', async () => {
    app = await createApp(join(dir, 'does-not-exist'));
    await request(app.getHttpServer()).get('/dashboard/').expect(404);
  });
});
