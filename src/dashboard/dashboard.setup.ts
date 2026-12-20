import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import type { Env } from '../config/env.js';
import { DASHBOARD_PATH } from './dashboard.constants.js';

const logger = new Logger('Dashboard');

/**
 * The built dashboard (dashboard/ → npm run build → dashboard/dist). Same place
 * relative to this file in the repo (dist/dashboard/) and in the Docker image.
 */
export const DASHBOARD_DIST = resolve(
  import.meta.dirname,
  '../../dashboard/dist',
);

/**
 * Serves the web dashboard at /dashboard and sends / there.
 *
 *  - /dashboard/assets/*  hashed JS/CSS from the build, cached for a year
 *  - any other GET        index.html, so the dashboard's own routes
 *                         (/dashboard/login...) work on reload
 *
 * The dashboard calls the API on the same origin with a Bearer token, so it
 * needs no CORS setting. DASHBOARD_ENABLED=false turns it off.
 */
export function setupDashboard(
  app: NestExpressApplication,
  distDir = DASHBOARD_DIST,
): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  if (!config.get('DASHBOARD_ENABLED')) return;

  const indexHtml = join(distDir, 'index.html');
  if (!existsSync(indexHtml)) {
    logger.warn(
      `Dashboard not built, so it is not served: run \`npm run dashboard:build\` (looked in ${distDir})`,
    );
    return;
  }

  app.use(redirectRootToDashboard);
  app.useStaticAssets(distDir, {
    prefix: DASHBOARD_PATH,
    index: false,
    redirect: false,
    setHeaders: (res, path) => {
      res.setHeader(
        'Cache-Control',
        path.startsWith(join(distDir, 'assets'))
          ? 'public, max-age=31536000, immutable'
          : 'no-cache',
      );
    },
  });
  app.use(DASHBOARD_PATH, spaFallback(indexHtml));

  logger.log(
    `Dashboard: http://localhost:${config.get('PORT')}${DASHBOARD_PATH}`,
  );
}

function redirectRootToDashboard(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (req.method === 'GET' && req.path === '/') {
    res.redirect(302, `${DASHBOARD_PATH}/`);
    return;
  }
  next();
}

/** Every page of the dashboard is index.html; missing build files stay 404. */
export function spaFallback(indexHtml: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const isPage =
      (req.method === 'GET' || req.method === 'HEAD') &&
      !req.path.startsWith('/assets/') &&
      !/\.[a-z0-9]+$/i.test(req.path);
    if (!isPage) {
      next();
      return;
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(indexHtml);
  };
}
