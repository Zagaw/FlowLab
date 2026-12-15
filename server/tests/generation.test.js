import { beforeAll, afterAll, beforeEach, describe, it, expect } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { createIndexes, Workflow, AiUsage } from '../src/models/index.js';
import { createGenerationService } from '../src/services/generation.js';
import { readConfig } from '../src/config/index.js';
import { purchase } from '@flowlab/domain/fixtures';
import { testUri, cleanDatabase } from './helpers.js';

const origin = 'http://localhost:5173';
const config = {
  NODE_ENV: 'test',
  SESSION_SECRET: 'generation-test-secret-long-enough-for-sessions',
  APP_ORIGIN: origin,
  TRUST_PROXY_HOPS: 0,
  LOG_LEVEL: 'silent',
  OPENROUTER_API_KEY: 'test-key-never-a-live-key',
};
const raw = () => ({
  status: 'ready',
  summary: 'Reviewed purchase proposal',
  assumptions: [],
  questions: [],
  definition: {
    ...structuredClone(purchase),
    nodes: purchase.nodes.map(({ position: _p, ...n }) => structuredClone(n)),
  },
});
const reply = (value = raw()) =>
  new Response(
    JSON.stringify({
      choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(value) } }],
    }),
    { status: 200 },
  );
let app, a, b, tokenA, tokenB, calls, impl;
const get = (agent, path) => agent.get(`/api/v1${path}`);
const post = (agent, path, body, token = tokenA, key = randomUUID()) =>
  agent
    .post(`/api/v1${path}`)
    .set('Origin', origin)
    .set('X-CSRF-Token', token)
    .set('Idempotency-Key', key)
    .send(body);
const input = {
  description:
    'Employee requests equipment and a manager approves or rejects it above the threshold.',
  language: 'auto',
  consent: true,
};
beforeAll(async () => {
  config.MONGODB_URI = testUri();
  await mongoose.connect(testUri(), { autoIndex: false, serverSelectionTimeoutMS: 5000 });
  await cleanDatabase();
  await createIndexes();
  app = createApp(config, {
    generationDependencies: {
      fetchImpl: async (url, options) => {
        calls.push({ url, options });
        return impl();
      },
    },
  });
  a = request.agent(app);
  b = request.agent(app);
  for (const [agent, name] of [
    [a, 'Generator A'],
    [b, 'Generator B'],
  ]) {
    const t = (await get(agent, '/auth/csrf')).body.data.csrfToken;
    const r = await post(
      agent,
      '/auth/register',
      { name, email: `${randomUUID()}@example.com`, password: 'generation-test-password' },
      t,
    );
    if (agent === a) tokenA = r.body.data.csrfToken;
    else tokenB = r.body.data.csrfToken;
  }
}, 20000);
beforeEach(async () => {
  calls = [];
  impl = () => reply();
  await AiUsage.deleteMany({});
});
afterAll(async () => {
  await app?.locals.closeSessionStore();
  if (mongoose.connection.readyState) {
    await cleanDatabase();
    await mongoose.disconnect();
  }
});

describe.sequential('generation API with real MongoDB and a controlled provider boundary', () => {
  it('requires authentication, CSRF, explicit consent and a valid request key', async () => {
    expect((await request(app).get('/api/v1/workflow-generations/status')).status).toBe(401);
    expect((await a.post('/api/v1/workflow-generations').send(input)).status).toBe(403);
    expect((await post(a, '/workflow-generations', { ...input, consent: false })).status).toBe(400);
    expect((await post(a, '/workflow-generations', input, tokenA, 'bad-key')).status).toBe(400);
    expect(calls).toHaveLength(0);
    const s = (await get(a, '/workflow-generations/status')).body.data;
    expect(s.configured).toBe(true);
    expect(JSON.stringify(s)).not.toContain(config.OPENROUTER_API_KEY);
  });
  it('returns validated proposals without creating records, restricts routing to free models, and deduplicates intent', async () => {
    const count = await Workflow.countDocuments(),
      key = randomUUID();
    const [first, second] = await Promise.all([
      post(a, '/workflow-generations', input, tokenA, key),
      post(a, '/workflow-generations', input, tokenA, key),
    ]);
    expect(first.status).toBe(200);
    expect(second.body.data).toEqual(first.body.data);
    expect(first.body.data.validationReport.canRunStrict).toBe(true);
    expect(await Workflow.countDocuments()).toBe(count);
    expect(calls).toHaveLength(1);
    const sent = JSON.parse(calls[0].options.body);
    expect(calls[0].url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(sent.model.endsWith(':free')).toBe(true);
    expect(sent.provider.max_price).toEqual({ prompt: 0, completion: 0, request: 0 });
    expect(sent.provider.require_parameters).toBe(true);
    expect(sent.models).toBeUndefined();
    expect(calls[0].options.redirect).toBe('error');
    expect(
      (
        await post(
          a,
          '/workflow-generations',
          { ...input, description: `${input.description} Changed.` },
          tokenA,
          key,
        )
      ).status,
    ).toBe(409);
    const w = (await post(a, '/workflows', { definition: first.body.data.definition })).body.data;
    expect(w.draftRevision).toBe(1);
    expect((await get(b, `/workflows/${w._id}`)).status).toBe(404);
    expect((await post(b, '/workflow-generations', input, tokenB, key)).status).toBe(200);
    expect(calls).toHaveLength(2);
  });
  it('asks clarification in Myanmar and passes only explicit answers on the next request', async () => {
    impl = () =>
      reply({
        status: 'needs_clarification',
        summary: 'သတ်မှတ်ချက် လိုအပ်သည်',
        assumptions: [],
        questions: ['ခွင့်ရက် မည်မျှကျော်လျှင် စစ်ဆေးမည်နည်း။'],
        definition: null,
      });
    const r = await post(a, '/workflow-generations', { ...input, language: 'my' });
    expect(r.body.data.status).toBe('needs_clarification');
    expect(r.body.data.definition).toBeNull();
    const answers = [{ question: r.body.data.questions[0], answer: '၃ ရက်ထက်ကျော်လျှင်' }];
    impl = () => {
      const value = raw();
      value.summary = 'လုပ်ငန်းစဉ် အဆိုပြုချက်';
      return reply(value);
    };
    expect(
      (await post(a, '/workflow-generations', { ...input, language: 'my', answers })).status,
    ).toBe(200);
    expect(
      JSON.parse(JSON.parse(calls[1].options.body).messages[1].content).clarificationAnswers,
    ).toEqual(answers);
  });
  it('corrects invalid graphs once and refuses persistent invalid output without creating a draft', async () => {
    let attempts = 0;
    impl = () => {
      const value = raw();
      if (++attempts === 1) value.definition.edges.pop();
      return reply(value);
    };
    const success = await post(a, '/workflow-generations', input);
    expect(success.status).toBe(200);
    expect(success.body.data.attempts).toBe(2);
    impl = () => reply({ ...raw(), definition: { ...raw().definition, nodes: [] } });
    const failure = await post(a, '/workflow-generations', input);
    expect(failure.status).toBe(502);
    expect(failure.body.error.code).toBe('AI_OUTPUT_INVALID');
    expect(calls).toHaveLength(4);
  });
  it('persists per-owner/shared attempt caps across service restarts and never overspends concurrent reservations', async () => {
    const localConfig = { ...config, AI_DAILY_LIMIT: 2, AI_USER_DAILY_LIMIT: 2 };
    const first = createGenerationService(localConfig, { fetchImpl: async () => reply() });
    await first.generate('quota-owner', input, randomUUID());
    const restarted = createGenerationService(localConfig, { fetchImpl: async () => reply() });
    await restarted.generate('quota-owner', input, randomUUID());
    await expect(restarted.generate('another-owner', input, randomUUID())).rejects.toMatchObject({
      code: 'AI_QUOTA_EXCEEDED',
    });
    expect((await first.status('quota-owner')).remaining).toBe(0);
    await AiUsage.deleteMany({});
    const single = { ...config, AI_DAILY_LIMIT: 1, AI_USER_DAILY_LIMIT: 1 };
    const services = [0, 1, 2].map(() =>
      createGenerationService(single, { fetchImpl: async () => reply() }),
    );
    const results = await Promise.allSettled(
      services.map((s, i) => s.generate(`concurrent-${i}`, input, randomUUID())),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect((await AiUsage.findOne({ key: /:global$/ })).count).toBe(1);
  });
  it('reports quota/provider/timeouts safely and only uses an explicitly free fallback', async () => {
    impl = () => new Response('secret provider details', { status: 429 });
    const limited = await post(a, '/workflow-generations', input);
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('AI_RATE_LIMITED');
    expect(JSON.stringify(limited.body)).not.toContain('secret provider');
    impl = () => {
      throw new DOMException('secret URL', 'TimeoutError');
    };
    expect((await post(a, '/workflow-generations', input)).body.error.code).toBe('AI_TIMEOUT');
    let count = 0;
    const service = createGenerationService(
      { ...config, OPENROUTER_FALLBACK_MODEL: 'google/gemma-4-26b-a4b-it:free' },
      {
        fetchImpl: async (_url, options) => {
          count++;
          if (count === 1) return new Response('', { status: 503 });
          expect(JSON.parse(options.body).model).toBe('google/gemma-4-26b-a4b-it:free');
          return reply();
        },
      },
    );
    expect((await service.generate('fallback-owner', input, randomUUID())).attempts).toBe(2);
    expect(() =>
      createGenerationService({ ...config, OPENROUTER_MODEL: 'openrouter/auto' }),
    ).toThrow(':free');
    expect(() =>
      readConfig({ ...config, OPENROUTER_FALLBACK_MODEL: 'google/paid-model' }),
    ).toThrow();
    const missing = createGenerationService({ ...config, OPENROUTER_API_KEY: '' });
    await expect(missing.generate('missing-owner', input, randomUUID())).rejects.toMatchObject({
      code: 'AI_NOT_CONFIGURED',
    });
  });
});
