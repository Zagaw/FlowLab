import { it, expect } from 'vitest';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { testUri, cleanDatabase } from './helpers.js';
import { createIndexes } from '../src/models/index.js';
import { createApp } from '../src/app.js';
import pino from 'pino';
import request from 'supertest';
import { purchase, purchaseScenarios } from '@flowlab/domain/fixtures';
it('persists sessions and historical runs across a real API process restart and serves nested SPA URLs', async () => {
  const uri = testUri(),
    origin = 'http://localhost:5018';
  let child,
    cookie = '',
    token;
  const boot = async () => {
    child = spawn(process.execPath, ['server/src/server.js'], {
      env: {
        ...process.env,
        NODE_ENV: 'test',
        MONGODB_URI: uri,
        PORT: '5018',
        APP_ORIGIN: origin,
        SESSION_SECRET: 'restart-test-secret-with-at-least-32-characters',
        LOG_LEVEL: 'silent',
        TRUST_PROXY_HOPS: '0',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let output = '';
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Server did not start: ${output}`)), 15000);
      child.stdout.on('data', (b) => {
        output += b;
        if (output.includes('listening')) {
          clearTimeout(timer);
          resolve();
        }
      });
      child.stderr.on('data', (b) => {
        output += b;
      });
      child.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Server exited ${code}: ${output}`));
      });
    });
  };
  const stop = async () => {
    if (child && child.exitCode === null) {
      const done = once(child, 'exit');
      child.kill();
      await done;
    }
  };
  const call = async (path, method = 'GET', body, key) => {
    const r = await fetch(`${origin}/api/v1${path}`, {
      method,
      headers: {
        Cookie: cookie,
        Origin: origin,
        'Content-Type': 'application/json',
        ...(token ? { 'X-CSRF-Token': token } : {}),
        ...(key ? { 'Idempotency-Key': key } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const next = r.headers.getSetCookie();
    if (next.length) cookie = next.map((c) => c.split(';')[0]).join('; ');
    const payload = await r.json();
    expect(r.status, JSON.stringify(payload)).toBeLessThan(400);
    if (payload.data?.csrfToken) token = payload.data.csrfToken;
    return payload.data;
  };
  await mongoose.connect(uri, { autoIndex: false });
  await cleanDatabase();
  await createIndexes();
  try {
    await boot();
    await call('/auth/csrf');
    await call('/auth/register', 'POST', {
      name: 'Restart check',
      email: 'restart@example.com',
      password: 'restart-test-password',
    });
    const w = await call('/workflows', 'POST', { definition: purchase });
    const v = await call(`/workflows/${w._id}/versions`, 'POST', { expectedRevision: 1 });
    const s = await call(`/workflows/${w._id}/scenarios`, 'POST', purchaseScenarios[2]);
    const run = await call(
      `/workflows/${w._id}/runs`,
      'POST',
      { versionId: v._id, scenarioId: s._id },
      randomUUID(),
    );
    await call(`/workflows/${w._id}/archive`, 'PATCH', { archived: true, expectedRevision: 1 });
    await stop();
    await boot();
    expect((await call('/auth/me')).email).toBe('restart@example.com');
    const reopened = await call(`/workflows/${w._id}/runs/${run._id}`);
    expect(reopened.events).toEqual(run.events);
    expect(reopened.businessOutcome).toBe('rejected');
    const nested = await fetch(`${origin}/workflows/${w._id}/runs/${run._id}`, {
      headers: { Accept: 'text/html' },
    });
    expect(nested.status).toBe(200);
    expect(await nested.text()).toContain('<div id="root">');
    const unknown = await fetch(`${origin}/api/unknown`);
    expect(unknown.status).toBe(404);
    expect(unknown.headers.get('content-type')).toContain('application/json');
    const secure = createApp(
      {
        MONGODB_URI: uri,
        NODE_ENV: 'production',
        SESSION_SECRET: 'production-cookie-test-secret-with-32-characters',
        APP_ORIGIN: 'https://flowlab.example',
        TRUST_PROXY_HOPS: 1,
        LOG_LEVEL: 'silent',
        SIMULATION_MAX_STEPS: 500,
      },
      { logger: pino({ level: 'silent' }) },
    );
    try {
      const response = await request(secure)
        .get('/api/v1/auth/csrf')
        .set('X-Forwarded-Proto', 'https');
      const setCookie = response.headers['set-cookie'].join(';');
      expect(setCookie).toContain('Secure');
      expect(setCookie).toContain('HttpOnly');
      expect(setCookie).toContain('SameSite=Lax');
      expect(setCookie).not.toContain('Domain=');
    } finally {
      await secure.locals.closeSessionStore();
    }
  } finally {
    await stop();
    await cleanDatabase();
    await mongoose.disconnect();
  }
}, 60000);
