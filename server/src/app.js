import express from 'express';
import session from 'express-session';
import MongoStore from 'connect-mongo';
import mongoose from 'mongoose';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import pino from 'pino';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { screen } from '@flowlab/domain';
import { authRoutes } from './routes/auth.js';
import { resourceRoutes } from './routes/resources.js';
import { generationRoutes } from './routes/generation.js';
import { errorHandler, fail } from './middleware/errors.js';

/** Construct the HTTP app without listening; requires a real connected MongoDB session store. */
export function createApp(
  config,
  {
    executionDependencies,
    generationDependencies,
    ready,
    logger = pino({
      level: config.LOG_LEVEL,
      redact: ['password', 'passwordHash', 'inputs', 'cookie', 'csrfToken', 'sessionId'],
    }),
  } = {},
) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.TRUST_PROXY_HOPS);
  const store = MongoStore.create({
    mongoUrl: config.MONGODB_URI,
    collectionName: 'sessions',
    ttl: 8 * 60 * 60,
    autoRemove: 'native',
  });
  store.on('error', (err) => logger.error({ errorType: err.name }, 'Session store error'));
  app.locals.sessionStore = store;
  app.locals.closeSessionStore = async () => {
    try {
      await store.collectionP;
    } finally {
      await store.close();
    }
  };
  app.use((req, res, next) => {
    req.requestId = randomUUID();
    res.set('X-Request-Id', req.requestId);
    res.ok = (data) => res.json({ data, meta: { requestId: req.requestId } });
    const started = performance.now();
    res.on('finish', () =>
      logger.info(
        {
          requestId: req.requestId,
          method: req.method,
          status: res.statusCode,
          durationMs: Math.round(performance.now() - started),
        },
        'HTTP request',
      ),
    );
    next();
  });
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: { 'style-src': ["'self'", "'unsafe-inline'"], 'img-src': ["'self'", 'data:'] },
      },
    }),
  );
  app.get('/api/v1/health/live', (_req, res) => res.ok({ status: 'alive' }));
  app.get('/api/v1/health/ready', async (_req, res) => {
    try {
      if (mongoose.connection.readyState !== 1) throw new Error('Disconnected');
      if (ready) await ready();
      else {
        await mongoose.connection.db.command({ ping: 1 });
        const client = await store.clientP;
        await client.db().command({ ping: 1 });
      }
      res.ok({ status: 'ready' });
    } catch {
      res.status(503).ok({ status: 'unavailable' });
    }
  });
  app.use('/api', express.json({ limit: '1mb' }), (req, _res, next) => {
    screen(req.body);
    next();
  });
  const cookie = {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.NODE_ENV === 'production',
    path: '/',
    maxAge: 8 * 60 * 60 * 1000,
  };
  app.use(
    '/api',
    session({
      name: 'flowlab.sid',
      secret: config.SESSION_SECRET,
      store,
      resave: false,
      saveUninitialized: false,
      cookie,
    }),
  );
  app.use('/api', (req, _res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const token = req.get('X-CSRF-Token'),
        expected = req.session.csrfToken;
      if (
        req.get('Origin') !== new URL(config.APP_ORIGIN).origin ||
        !token ||
        !expected ||
        Buffer.byteLength(token) !== Buffer.byteLength(expected) ||
        !timingSafeEqual(Buffer.from(token), Buffer.from(expected))
      )
        fail(403, 'CSRF_INVALID', 'Request origin or CSRF token is invalid. Refresh and retry.');
    }
    next();
  });
  const limiter = (max, windowMs) =>
    rateLimit({
      windowMs,
      limit: max,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (req, res) =>
        res.status(429).json({
          error: { code: 'RATE_LIMITED', message: 'Too many requests. Try again shortly.' },
          meta: { requestId: req.requestId },
        }),
    });
  app.use(
    '/api/v1/auth',
    authRoutes(cookie, limiter(config.NODE_ENV === 'test' ? 1000 : 60, 15 * 60 * 1000)),
  );
  app.use(
    '/api/v1',
    resourceRoutes(
      config,
      limiter(config.NODE_ENV === 'test' ? 1000 : 60, 60 * 1000),
      executionDependencies,
    ),
  );
  app.use('/api/v1/workflow-generations', generationRoutes(config, generationDependencies));
  app.use('/api', () => fail(404, 'NOT_FOUND', 'API route unavailable.'));
  const staticPath = fileURLToPath(new URL('../../client/dist/', import.meta.url));
  if (existsSync(staticPath)) {
    app.use(express.static(staticPath));
    app.get('/{*path}', (req, res, next) => {
      if (!req.accepts('html')) return next();
      res.sendFile(`${staticPath}/index.html`);
    });
  }
  app.use(() => fail(404, 'NOT_FOUND', 'Resource unavailable.'));
  app.use(errorHandler(logger));
  return app;
}
