import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import pino from 'pino';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { readConfig } from '../src/config/index.js';
import { createIndexes, Run, Version, Scenario } from '../src/models/index.js';
import { testUri, cleanDatabase } from './helpers.js';
import {
  purchase,
  missingRejection,
  diagnosticScenario,
  purchaseScenarios,
} from '@flowlab/domain/fixtures';
const origin = 'http://localhost:5173';
const config = {
  NODE_ENV: 'test',
  SESSION_SECRET: 'test-session-secret-at-least-thirty-two-characters',
  APP_ORIGIN: origin,
  TRUST_PROXY_HOPS: 0,
  LOG_LEVEL: 'silent',
  SIMULATION_MAX_STEPS: 500,
};
let app, a, b, csrfA, csrfB, w, v, s;
const get = (agent, url) => agent.get(`/api/v1${url}`);
function mutate(agent, method, url, data, token = csrfA, key) {
  const r = agent[method](`/api/v1${url}`).set('Origin', origin).set('X-CSRF-Token', token);
  if (key) r.set('Idempotency-Key', key);
  return r.send(data);
}
beforeAll(async () => {
  config.MONGODB_URI = testUri();
  mongoose.set('bufferCommands', false);
  await mongoose.connect(testUri(), { autoIndex: false, serverSelectionTimeoutMS: 5000 });
  await cleanDatabase();
  await createIndexes();
  app = createApp(config, { logger: pino({ level: 'silent' }) });
  a = request.agent(app);
  b = request.agent(app);
}, 20000);
afterAll(async () => {
  if (app) await app.locals.closeSessionStore();
  if (mongoose.connection.readyState) {
    await cleanDatabase();
    await mongoose.disconnect();
  }
});
describe.sequential('real MongoDB API acceptance', () => {
  it('separates health, requires production config and rejects unsafe cleanup', async () => {
    expect((await get(a, '/health/live')).status).toBe(200);
    expect((await get(a, '/health/ready')).status).toBe(200);
    expect(() => readConfig({ NODE_ENV: 'production' })).toThrow('Invalid server environment');
    expect(() => testUri('mongodb://127.0.0.1:27017/flowlab')).toThrow('Refusing destructive');
    const unavailable = createApp(config, {
      logger: pino({ level: 'silent' }),
      ready: async () => {
        throw new Error('database secret');
      },
    });
    expect((await request(unavailable).get('/api/v1/health/ready')).status).toBe(503);
    await unavailable.locals.closeSessionStore();
  });
  it('registers two users, rotates tokens, and protects all unsafe methods', async () => {
    csrfA = (await get(a, '/auth/csrf')).body.data.csrfToken;
    const old = csrfA;
    const r = await mutate(a, 'post', '/auth/register', {
      name: 'Alice',
      email: 'alice@example.com',
      password: 'a-long-test-password',
    });
    expect(r.status).toBe(201);
    expect(r.body.data.user.passwordHash).toBeUndefined();
    csrfA = r.body.data.csrfToken;
    expect(csrfA).not.toBe(old);
    expect((await mutate(a, 'post', '/workflows', {}, old)).status).toBe(403);
    csrfB = (await get(b, '/auth/csrf')).body.data.csrfToken;
    const rb = await mutate(
      b,
      'post',
      '/auth/register',
      { name: 'Bob', email: 'bob@example.com', password: 'b-long-test-password' },
      csrfB,
    );
    csrfB = rb.body.data.csrfToken;
    expect((await get(a, '/auth/me')).body.data.name).toBe('Alice');
    expect((await a.post('/api/v1/workflows').send({})).status).toBe(403);
    expect(
      (
        await a
          .post('/api/v1/workflows')
          .set('Origin', 'https://evil.example')
          .set('X-CSRF-Token', csrfA)
          .send({})
      ).status,
    ).toBe(403);
  });
  it('persists owner workflows and atomically guards concurrent revisions', async () => {
    w = (await mutate(a, 'post', '/workflows', { definition: purchase })).body.data;
    expect(w.draftRevision).toBe(1);
    const saves = await Promise.all(
      [1, 2].map(() =>
        mutate(a, 'put', `/workflows/${w._id}/draft`, {
          definition: purchase,
          expectedRevision: 1,
        }),
      ),
    );
    expect(saves.map((r) => r.status).sort()).toEqual([200, 409]);
    w = (await get(a, `/workflows/${w._id}`)).body.data;
    expect(w.draftRevision).toBe(2);
    expect((await get(b, `/workflows/${w._id}`)).status).toBe(404);
    expect((await get(b, '/workflows')).body.data.items).toEqual([]);
    expect(
      (
        await mutate(
          b,
          'patch',
          `/workflows/${w._id}/archive`,
          { archived: true, expectedRevision: 2 },
          csrfB,
        )
      ).status,
    ).toBe(404);
  });
  it('snapshots concurrent requests once and rejects stale revisions', async () => {
    const results = await Promise.all(
      [1, 2].map(() => mutate(a, 'post', `/workflows/${w._id}/versions`, { expectedRevision: 2 })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 201]);
    v = results[0].body.data;
    expect(await Version.countDocuments({ workflowId: w._id })).toBe(1);
    expect(
      (await mutate(a, 'post', `/workflows/${w._id}/versions`, { expectedRevision: 1 })).status,
    ).toBe(409);
    s = (await mutate(a, 'post', `/workflows/${w._id}/scenarios`, purchaseScenarios[2])).body.data;
  });
  it('persists deterministic rejection and reuses intent after scenario edits', async () => {
    const key = randomUUID(),
      body = { versionId: v._id, scenarioId: s._id, options: {} };
    const rs = await Promise.all(
      [1, 2].map(() => mutate(a, 'post', `/workflows/${w._id}/runs`, body, csrfA, key)),
    );
    expect(rs.map((r) => r.status).sort()).toEqual([200, 201]);
    const original = rs[0].body.data;
    expect(original.status).toBe('completed');
    expect(original.businessOutcome).toBe('rejected');
    expect(original.expectationResult).toBe('passed');
    expect(await Run.countDocuments()).toBe(1);
    const edit = await mutate(a, 'put', `/workflows/${w._id}/scenarios/${s._id}`, {
      expectedRevision: 1,
      scenario: purchaseScenarios[1],
    });
    expect(edit.status).toBe(200);
    const retry = await mutate(a, 'post', `/workflows/${w._id}/runs`, body, csrfA, key);
    expect(retry.status).toBe(200);
    expect(retry.body.data._id).toBe(original._id);
    expect(retry.body.data.scenarioSnapshot.taskOutcomes.manager).toEqual(['rejected']);
    expect(
      (
        await mutate(
          a,
          'post',
          `/workflows/${w._id}/runs`,
          { ...body, options: { mode: 'diagnostic' } },
          csrfA,
          key,
        )
      ).status,
    ).toBe(409);
  });
  it('isolates every nested resource and guessed parent relationship', async () => {
    const run = await Run.findOne().lean();
    for (const suffix of ['/versions', '/scenarios', '/runs'])
      expect((await get(b, `/workflows/${w._id}${suffix}`)).status).toBe(404);
    for (const [method, suffix, body] of [
      ['put', '/draft', { expectedRevision: 2, definition: purchase }],
      ['post', '/validate', {}],
      ['post', '/duplicate', {}],
      ['post', '/versions', { expectedRevision: 2 }],
      ['post', '/scenarios', purchaseScenarios[0]],
      ['put', `/scenarios/${s._id}`, { expectedRevision: 2, scenario: purchaseScenarios[0] }],
      ['delete', `/scenarios/${s._id}`, undefined],
      ['post', '/run-suite', { versionId: v._id, scenarioIds: [s._id] }],
    ])
      expect(
        (await mutate(b, method, `/workflows/${w._id}${suffix}`, body, csrfB, randomUUID())).status,
      ).toBe(404);
    for (const path of [
      `/versions/${v._id}`,
      `/versions/${v._id}/export`,
      `/scenarios/${s._id}`,
      `/runs/${run._id}`,
      `/runs/${run._id}/export`,
    ])
      expect((await get(b, `/workflows/${w._id}${path}`)).status).toBe(404);
    expect(
      (
        await mutate(
          b,
          'post',
          `/workflows/${w._id}/runs`,
          { versionId: v._id, scenarioId: s._id },
          csrfB,
          randomUUID(),
        )
      ).status,
    ).toBe(404);
    const other = (await mutate(a, 'post', '/workflows', { definition: purchase })).body.data;
    expect((await get(a, `/workflows/${other._id}/versions/${v._id}`)).status).toBe(404);
    expect(
      (
        await mutate(
          a,
          'post',
          `/workflows/${other._id}/runs`,
          { versionId: v._id, scenarioId: s._id },
          csrfA,
          randomUUID(),
        )
      ).status,
    ).toBe(404);
  });
  it('keeps historical snapshots after edits and preserves strict/diagnostic HTTP behavior', async () => {
    const saved = await mutate(a, 'put', `/workflows/${w._id}/draft`, {
      expectedRevision: 2,
      definition: missingRejection,
    });
    expect(saved.status).toBe(200);
    const snap = (await mutate(a, 'post', `/workflows/${w._id}/versions`, { expectedRevision: 3 }))
      .body.data;
    expect((await get(a, `/workflows/${w._id}/versions/${v._id}`)).body.data.definition).toEqual(
      purchase,
    );
    const scenario = (await mutate(a, 'post', `/workflows/${w._id}/scenarios`, diagnosticScenario))
      .body.data;
    const body = { versionId: snap._id, scenarioId: scenario._id };
    expect(
      (await mutate(a, 'post', `/workflows/${w._id}/runs`, body, csrfA, randomUUID())).status,
    ).toBe(422);
    const r = await mutate(
      a,
      'post',
      `/workflows/${w._id}/runs`,
      { ...body, options: { mode: 'diagnostic' } },
      csrfA,
      randomUUID(),
    );
    expect(r.status).toBe(201);
    expect(r.body.data.termination.code).toBe('MISSING_OUTCOME_ROUTE');
    expect(r.body.data.expectationResult).toBe('passed');
  });
  it('returns partial suites and coverage without fabricating failed results', async () => {
    const bad = (
      await mutate(a, 'post', `/workflows/${w._id}/scenarios`, {
        ...purchaseScenarios[0],
        inputs: { typo: 1 },
      })
    ).body.data;
    const r = await mutate(
      a,
      'post',
      `/workflows/${w._id}/run-suite`,
      { versionId: v._id, scenarioIds: [s._id, bad._id] },
      csrfA,
      randomUUID(),
    );
    expect(r.status).toBe(200);
    expect(r.body.data.items.map((i) => i.status)).toEqual(['saved', 'error']);
    expect(r.body.data.partial).toBe(true);
    expect(r.body.data.coverage.nodes.total).toBe(6);
    expect(r.body.data.coverage.nodes.unvisited).toContain('rejected');
  });
  it('fails when persistence fails and records explicit deadline items', async () => {
    const failed = createApp(config, {
      logger: pino({ level: 'silent' }),
      executionDependencies: {
        persist: async () => {
          throw new Error('write unavailable');
        },
      },
    });
    const agent = request.agent(failed);
    let token = (await get(agent, '/auth/csrf')).body.data.csrfToken;
    token = (
      await mutate(
        agent,
        'post',
        '/auth/login',
        { email: 'alice@example.com', password: 'a-long-test-password' },
        token,
      )
    ).body.data.csrfToken;
    const count = await Run.countDocuments();
    expect(
      (
        await mutate(
          agent,
          'post',
          `/workflows/${w._id}/runs`,
          { versionId: v._id, scenarioId: s._id },
          token,
          randomUUID(),
        )
      ).status,
    ).toBe(500);
    expect(await Run.countDocuments()).toBe(count);
    await failed.locals.closeSessionStore();
    const { ExecutionService } = await import('../src/services/execution.js');
    const { repository } = await import('../src/repositories/index.js');
    let t = 0;
    const suite = await new ExecutionService(repository(w.ownerId), config, {
      now: () => t++ * 3000,
    }).suite(w._id, { versionId: v._id, scenarioIds: [s._id] }, randomUUID());
    expect(suite.items[0].status).toBe('not_started');
  });
  it('exports/imports identity safely and rejects malformed contracts', async () => {
    const envelope = (await get(a, `/workflows/${w._id}/versions/${v._id}/export`)).body.data;
    expect(envelope.ownerId).toBeUndefined();
    const imported = await mutate(a, 'post', '/workflows/import', envelope);
    expect(imported.status).toBe(201);
    expect(imported.body.data._id).not.toBe(w._id);
    expect(imported.body.data.definition).toEqual(purchase);
    expect((await get(a, '/workflows/nope')).status).toBe(400);
    expect((await get(a, '/workflows?cursor=bad')).status).toBe(400);
    expect(
      (await mutate(a, 'post', '/workflows', { definition: { ...purchase, formatVersion: 2 } }))
        .status,
    ).toBe(400);
    expect(
      (
        await a
          .post('/api/v1/workflows')
          .set('Origin', origin)
          .set('X-CSRF-Token', csrfA)
          .send({ large: 'x'.repeat(1024 * 1024) })
      ).status,
    ).toBe(413);
    expect((await get(a, '/unknown')).status).toBe(404);
  });
  it('archives mutations, retains history, restores with revisions and preserves deleted scenario runs', async () => {
    expect(
      (
        await mutate(a, 'patch', `/workflows/${w._id}/archive`, {
          archived: true,
          expectedRevision: 3,
        })
      ).status,
    ).toBe(200);
    expect((await get(a, `/workflows/${w._id}/runs`)).status).toBe(200);
    expect(
      (await mutate(a, 'post', `/workflows/${w._id}/versions`, { expectedRevision: 4 })).status,
    ).toBe(409);
    expect(
      (await mutate(a, 'post', `/workflows/${w._id}/scenarios`, purchaseScenarios[0])).status,
    ).toBe(409);
    expect(
      (
        await mutate(a, 'patch', `/workflows/${w._id}/archive`, {
          archived: false,
          expectedRevision: 4,
        })
      ).status,
    ).toBe(200);
    expect((await mutate(a, 'delete', `/workflows/${w._id}/scenarios/${s._id}`)).status).toBe(200);
    expect(await Scenario.findById(s._id)).toBeNull();
    expect((await Run.findOne({ scenarioId: s._id })).scenarioSnapshot).toBeTruthy();
  });
  it('logs out, invalidates old cookies and requires a new CSRF session on login', async () => {
    const cookie = (await get(a, '/auth/csrf')).headers['set-cookie'];
    expect((await mutate(a, 'post', '/auth/logout', {})).status).toBe(200);
    expect((await get(a, '/auth/me')).status).toBe(401);
    if (cookie)
      expect((await request(app).get('/api/v1/workflows').set('Cookie', cookie)).status).toBe(401);
    let token = (await get(a, '/auth/csrf')).body.data.csrfToken;
    expect(
      (
        await mutate(
          a,
          'post',
          '/auth/login',
          { email: 'alice@example.com', password: 'wrong-password-value' },
          token,
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await mutate(
          a,
          'post',
          '/auth/login',
          { email: 'alice@example.com', password: 'a-long-test-password' },
          token,
        )
      ).status,
    ).toBe(200);
  });
});
