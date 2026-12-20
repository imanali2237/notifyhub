import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { corsOrigin } from './common/http/cors.js';
import { setupSwagger } from './common/swagger/swagger.setup.js';
import type { Env } from './config/env.js';
import { setupDashboard } from './dashboard/dashboard.setup.js';
import { RedisIoAdapter } from './inbox/redis-io.adapter.js';
import { setupBullBoard } from './queues/bull-board.setup.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get<ConfigService<Env, true>>(ConfigService);

  // Validates every @Body() against its DTO class (class-validator decorators).
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // strip properties that aren't in the DTO
      forbidNonWhitelisted: true, // ...and reject the request if any were sent
      transform: true, // turn the JSON into a real DTO instance (runs @Transform)
    }),
  );

  // Security headers (CSP, nosniff, frame blocking, HSTS, no X-Powered-By).
  // The default CSP allows everything the API docs and queue dashboard load.
  // upgrade-insecure-requests is left out: it would break those pages on a
  // server reached over plain http (local, or an internal network).
  app.use(
    helmet({
      contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } },
    }),
  );

  // Behind ONE reverse proxy (Caddy, nginx), take the client's IP from the
  // X-Forwarded-For header it adds. Used by the per-IP rate limits.
  if (config.get('TRUST_PROXY')) app.set('trust proxy', 1);

  // Browsers may call the API from these websites (the in-app inbox UI).
  // Auth is by header (API key / Bearer token), never cookies.
  app.enableCors({ origin: corsOrigin(config.get('CORS_ORIGINS')) });

  // WebSockets (in-app inbox) through Redis, so the worker can push messages.
  app.useWebSocketAdapter(new RedisIoAdapter(app));

  // Lets onModuleDestroy / onApplicationShutdown run on Ctrl+C / SIGTERM.
  app.enableShutdownHooks();

  const port = config.get('PORT');
  if (config.get('SWAGGER_ENABLED')) {
    const path = config.get('SWAGGER_PATH');
    setupSwagger(app, path);
    Logger.log(`API docs: http://localhost:${port}/${path}`, 'Swagger');
  }

  // Queue dashboard (Bull Board) — see BULL_BOARD_* in .env.
  setupBullBoard(app);

  // Web dashboard at /dashboard (built from dashboard/) — see DASHBOARD_ENABLED.
  setupDashboard(app);

  await app.listen(port);
}
await bootstrap();
