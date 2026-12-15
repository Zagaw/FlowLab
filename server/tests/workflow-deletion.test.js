import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import pino from 'pino';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { Workflow, Version, Scenario, Run, createIndexes } from '../src/models/index.js';
import { testUri, cleanDatabase } from './helpers.js';
import { purchase, purchaseScenarios } from '@flowlab/domain/fixtures';

const origin = 'http://localhost:5173';
let app, a, b, tokenA, tokenB, config;
const get = (agent, path) => agent.get(`/api/v1${path}`);
const mutate = (agent, token, method, path, body, key) => {
  const r = agent[method](`/api/v1${path}`).set('Origin', origin).set('X-CSRF-Token', token);
  if (key) r.set('Idempotency-Key', key);
  return r.send(body);
};
async function signIn(agent, email, register = false) {
  const token = (await get(agent, '/auth/csrf')).body.data.csrfToken;
  const body = {
    email,
    password: 'deletion-test-password',
    ...(register ? { name: email.split('@')[0] } : {}),
  };
  const response = await mutate(
    agent,
    token,
    'post',
    `/auth/${register ? 'register' : 'login'}`,
    body,
  );
  expect(response.status).toBe(register ? 201 : 200);
  return response.body.data.csrfToken;
}
async function history(agent = a, token = tokenA) {
  const created = await mutate(agent, token, 'post', '/templates/purchase/instantiate', {});
  expect(created.status).toBe(201);
  const w = created.body.data;
  const version = await mutate(agent, token, 'post', `/workflows/${w._id}/versions`, {
    expectedRevision: 1,
  });
  expect(version.status).toBe(201);
  const scenarios = (await get(agent, `/workflows/${w._id}/scenarios`)).body.data.items;
  const s = scenarios.find((s) => s.name === 'Small purchase');
  const run = await mutate(
    agent,
    token,
    'post',
    `/workflows/${w._id}/runs`,
    { versionId: version.body.data._id, scenarioId: s._id },
    randomUUID(),
  );
  expect(run.status).toBe(201);
  return { w, v: version.body.data, s, r: run.body.data };
}
async function expectRemoved(w) {
  expect(await Workflow.countDocuments({ _id: w._id })).toBe(0);
  for (const Model of [Version, Scenario, Run])
    expect(await Model.countDocuments({ workflowId: w._id })).toBe(0);
}
beforeAll(async () => {
  const uri = testUri();
  await mongoose.connect(uri, { autoIndex: false, serverSelectionTimeoutMS: 5000 });
  await cleanDatabase();
  await createIndexes();
  config = {
    NODE_ENV: 'test',
    MONGODB_URI: uri,
    SESSION_SECRET: 'permanent-deletion-test-secret-at-least-32-characters',
    APP_ORIGIN: origin,
    TRUST_PROXY_HOPS: 0,
    LOG_LEVEL: 'silent',
    SIMULATION_MAX_STEPS: 500,
  };
  app = createApp(config, { logger: pino({ level: 'silent' }) });
  a = request.agent(app);
  b = request.agent(app);
  tokenA = await signIn(a, 'delete-a@example.com', true);
  tokenB = await signIn(b, 'delete-b@example.com', true);
}, 20000);
afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  await app?.locals.closeSessionStore();
  if (mongoose.connection.readyState) {
    await cleanDatabase();
    await mongoose.disconnect();
  }
});

describe.sequential('permanent workflow deletion on real MongoDB', () => {
  it('requires CSRF, ownership and the current revision, then removes only the selected workflow', async () => {
    const target = await history(),
      other = await history(),
      foreign = await history(b, tokenB),
      id = target.w._id;
    expect((await a.delete(`/api/v1/workflows/${id}`).send({ expectedRevision: 1 })).status).toBe(
      403,
    );
    const anonymous = request.agent(app),
      anonymousToken = (await get(anonymous, '/auth/csrf')).body.data.csrfToken;
    expect(
      (
        await mutate(anonymous, anonymousToken, 'delete', `/workflows/${id}`, {
          expectedRevision: 1,
        })
      ).status,
    ).toBe(401);
    expect(
      (await mutate(b, tokenB, 'delete', `/workflows/${id}`, { expectedRevision: 1 })).status,
    ).toBe(404);
    expect(
      (await mutate(a, tokenA, 'delete', `/workflows/${id}`, { expectedRevision: 2 })).status,
    ).toBe(409);
    expect((await mutate(a, tokenA, 'delete', `/workflows/${id}`, {})).status).toBe(400);
    expect(
      (await mutate(a, tokenA, 'delete', '/workflows/not-an-id', { expectedRevision: 1 })).status,
    ).toBe(400);
    expect((await Workflow.findById(id)).deletingAt).toBeNull();
    const removed = await mutate(a, tokenA, 'delete', `/workflows/${id}`, { expectedRevision: 1 });
    expect(removed.status).toBe(200);
    expect(removed.body.data.deleted).toBe(true);
    await expectRemoved(target.w);
    for (const suffix of [
      '',
      `/versions/${target.v._id}`,
      `/scenarios/${target.s._id}`,
      `/runs/${target.r._id}`,
    ])
      expect((await get(a, `/workflows/${id}${suffix}`)).status).toBe(404);
    for (const keep of [other, foreign]) {
      expect(await Workflow.findById(keep.w._id)).not.toBeNull();
      expect(await Version.countDocuments({ workflowId: keep.w._id })).toBe(1);
      expect(await Scenario.countDocuments({ workflowId: keep.w._id })).toBe(4);
      expect(await Run.countDocuments({ workflowId: keep.w._id })).toBe(1);
    }
    expect(
      (await mutate(a, tokenA, 'post', `/workflows/${id}/scenarios`, purchaseScenarios[0])).status,
    ).toBe(404);
  });
  it('also permanently removes archived workflows and their complete history', async () => {
    const { w } = await history();
    expect(
      (
        await mutate(a, tokenA, 'patch', `/workflows/${w._id}/archive`, {
          archived: true,
          expectedRevision: 1,
        })
      ).status,
    ).toBe(200);
    expect(
      (await mutate(a, tokenA, 'delete', `/workflows/${w._id}`, { expectedRevision: 2 })).status,
    ).toBe(200);
    await expectRemoved(w);
    expect(
      (await get(a, '/workflows?archived=true')).body.data.items.some((item) => item._id === w._id),
    ).toBe(false);
  });
  it('keeps failed cleanup retryable and blocks writes until deletion finishes', async () => {
    const { w, v, s } = await history(),
      path = `/workflows/${w._id}`;
    vi.spyOn(Scenario, 'deleteMany').mockRejectedValueOnce(
      new Error('Simulated database interruption'),
    );
    const failed = await mutate(a, tokenA, 'delete', path, { expectedRevision: 1 });
    expect(failed.status).toBe(500);
    expect(failed.body.data).toBeUndefined();
    expect((await Workflow.findById(w._id)).deletingAt).toBeInstanceOf(Date);
    expect(await Run.countDocuments({ workflowId: w._id })).toBe(0);
    expect(await Scenario.countDocuments({ workflowId: w._id })).toBe(4);
    expect(
      (await get(a, '/workflows')).body.data.items.find((item) => item._id === w._id).deletingAt,
    ).toBeTruthy();
    expect((await get(a, path)).body.error.code).toBe('WORKFLOW_DELETING');
    for (const [method, suffix, body] of [
      ['put', '/draft', { expectedRevision: 1, definition: purchase }],
      ['patch', '/archive', { archived: true, expectedRevision: 1 }],
      ['post', '/scenarios', purchaseScenarios[0]],
      ['post', '/versions', { expectedRevision: 1 }],
      ['post', '/runs', { versionId: v._id, scenarioId: s._id }],
    ])
      expect((await mutate(a, tokenA, method, `${path}${suffix}`, body, randomUUID())).status).toBe(
        409,
      );
    // A fresh app instance still sees the persistent marker and can finish cleanup.
    const restarted = createApp(config, { logger: pino({ level: 'silent' }) });
    try {
      const agent = request.agent(restarted),
        token = await signIn(agent, 'delete-a@example.com');
      expect((await mutate(agent, token, 'delete', path, { expectedRevision: 1 })).status).toBe(
        200,
      );
      await expectRemoved(w);
    } finally {
      await restarted.locals.closeSessionStore();
    }
  });
  it('waits for an in-flight run before deleting, including differently cased ObjectIds', async () => {
    const { w, v, s } = await history();
    let release, entered;
    const gate = new Promise((resolve) => {
        release = resolve;
      }),
      running = new Promise((resolve) => {
        entered = resolve;
      });
    const slow = createApp(config, {
      logger: pino({ level: 'silent' }),
      executionDependencies: {
        persist: async (payload) => {
          entered();
          await gate;
          return Run.create(payload);
        },
      },
    });
    let runPromise, deletion;
    try {
      const agent = request.agent(slow),
        token = await signIn(agent, 'delete-a@example.com');
      runPromise = mutate(
        agent,
        token,
        'post',
        `/workflows/${w._id}/runs`,
        { versionId: v._id, scenarioId: s._id },
        randomUUID(),
      ).then((r) => r);
      await running;
      deletion = mutate(a, tokenA, 'delete', `/workflows/${w._id.toUpperCase()}`, {
        expectedRevision: 1,
      }).then((r) => r);
      const state = await Promise.race([
        deletion.then(() => 'finished'),
        new Promise((resolve) => setTimeout(() => resolve('waiting'), 100)),
      ]);
      expect(state).toBe('waiting');
      release();
      expect((await runPromise).status).toBe(201);
      expect((await deletion).status).toBe(200);
      await expectRemoved(w);
    } finally {
      release();
      await Promise.allSettled([runPromise, deletion]);
      await slow.locals.closeSessionStore();
    }
  }, 15000);
});
