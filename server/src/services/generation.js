import { parse, hash, DomainError } from '@flowlab/domain';
import {
  generationRequestSchema,
  parseGenerationOutput,
  generationSystemPrompt,
  GENERATION_LIMITS,
  GENERATION_VERSION,
} from '@flowlab/domain/generation';
import { AiUsage } from '../models/index.js';
import { fail } from '../middleware/errors.js';

const FREE_MODEL = /^[a-z0-9-]+\/[A-Za-z0-9_.-]+:free$/;
const defaults = {
  OPENROUTER_MODEL: 'nvidia/nemotron-3.5-super-vl:free',
  OPENROUTER_FALLBACK_MODEL: '',
  AI_TIMEOUT_MS: 90000,
  AI_DAILY_LIMIT: 40,
  AI_USER_DAILY_LIMIT: 10,
};
const dayWindow = () => {
  const day = new Date().toISOString().slice(0, 10);
  const resetAt = new Date(`${day}T00:00:00.000Z`);
  resetAt.setUTCDate(resetAt.getUTCDate() + 1);
  return { day, resetAt };
};
async function reserveCounter(key, limit, resetAt) {
  try {
    return !!(await AiUsage.findOneAndUpdate(
      { key, count: { $lt: limit } },
      {
        $inc: { count: 1 },
        $setOnInsert: { expiresAt: new Date(resetAt.getTime() + 86400000) },
      },
      { upsert: true, returnDocument: 'after' },
    ));
  } catch (e) {
    if (e.code === 11000) return false;
    throw e;
  }
}
async function reserveAttempt(ownerId, config) {
  const { day, resetAt } = dayWindow();
  const ownerKey = `${day}:owner:${ownerId}`,
    globalKey = `${day}:global`;
  if (!(await reserveCounter(ownerKey, config.AI_USER_DAILY_LIMIT, resetAt)))
    fail(
      429,
      'AI_QUOTA_EXCEEDED',
      'Your daily generation allowance is used. Try again after the reset.',
      { resetAt },
    );
  let reserved = false;
  try {
    reserved = await reserveCounter(globalKey, config.AI_DAILY_LIMIT, resetAt);
  } finally {
    if (!reserved)
      await AiUsage.updateOne({ key: ownerKey, count: { $gt: 0 } }, { $inc: { count: -1 } });
  }
  if (!reserved)
    fail(
      429,
      'AI_QUOTA_EXCEEDED',
      'The shared daily generation allowance is used. Try again after the reset.',
      { resetAt },
    );
}

async function boundedJson(response) {
  if (!response.body) fail(502, 'AI_PROVIDER_ERROR', 'The AI provider returned an empty response.');
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 512 * 1024) {
        await reader.cancel();
        fail(
          502,
          'AI_PROVIDER_ERROR',
          'The AI response exceeded the size limit. Try a smaller process.',
        );
      }
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch (e) {
    if (e instanceof DomainError || e.name === 'TimeoutError' || e.name === 'AbortError') throw e;
    fail(502, 'AI_PROVIDER_ERROR', 'The AI provider returned an unreadable response.');
  } finally {
    reader.releaseLock();
  }
}

export function createGenerationService(configValue, { fetchImpl = globalThis.fetch } = {}) {
  const config = { ...defaults, ...configValue };
  for (const model of [config.OPENROUTER_MODEL, config.OPENROUTER_FALLBACK_MODEL].filter(Boolean))
    if (!FREE_MODEL.test(model))
      throw new Error('AI generation accepts explicit :free model IDs only.');
  const jobs = new Map(),
    activeOwners = new Set();
  let active = 0;
  const available = () =>
    !!config.OPENROUTER_API_KEY && !config.OPENROUTER_API_KEY.startsWith('replace_');
  const systemPrompt = generationSystemPrompt();
  const status = async (ownerId) => {
    const { day, resetAt } = dayWindow();
    const rows = await AiUsage.find({
      key: { $in: [`${day}:owner:${ownerId}`, `${day}:global`] },
    }).lean();
    const count = (key) => rows.find((r) => r.key === key)?.count ?? 0;
    return {
      configured: available(),
      model: config.OPENROUTER_MODEL,
      fallbackModel: config.OPENROUTER_FALLBACK_MODEL || null,
      remaining: Math.max(
        0,
        Math.min(
          config.AI_USER_DAILY_LIMIT - count(`${day}:owner:${ownerId}`),
          config.AI_DAILY_LIMIT - count(`${day}:global`),
        ),
      ),
      userDailyLimit: config.AI_USER_DAILY_LIMIT,
      sharedDailyLimit: config.AI_DAILY_LIMIT,
      resetAt,
      limits: GENERATION_LIMITS,
    };
  };
  const callProvider = async (model, messages) => {
    let response;
    try {
      response = await fetchImpl('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(config.AI_TIMEOUT_MS),
        headers: {
          Authorization: `Bearer ${config.OPENROUTER_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: 0.1,
          max_tokens: 12000,
          stream: false,
          response_format: { type: 'json_object' },
          reasoning: { effort: 'low', exclude: true },
          provider: {
            require_parameters: true,
            max_price: { prompt: 0, completion: 0, request: 0 },
          },
        }),
      });
      if (!response.ok) {
        await response.body?.cancel();
        if (response.status === 429)
          fail(
            429,
            'AI_RATE_LIMITED',
            'The free AI provider is busy or its quota is exhausted. Try again later.',
          );
        if ([401, 402, 403].includes(response.status))
          fail(
            503,
            'AI_UNAVAILABLE',
            'The AI provider could not authorize this free request. Check the server API key and OpenRouter account settings.',
          );
        fail(
          502,
          'AI_PROVIDER_ERROR',
          'The free AI model is unavailable. Try again later or configure another free model.',
        );
      }
      const body = await boundedJson(response);
      if (body.error)
        fail(502, 'AI_PROVIDER_ERROR', 'The AI provider could not complete the request.');
      const choice = body.choices?.[0];
      if (choice?.finish_reason === 'length')
        fail(
          502,
          'AI_OUTPUT_INVALID',
          'The generated response was truncated. Describe a smaller workflow.',
        );
      if (choice?.message?.refusal || choice?.finish_reason === 'content_filter')
        fail(
          422,
          'AI_REQUEST_DECLINED',
          'The model declined this description. Rephrase the process and try again.',
        );
      return choice?.message?.content;
    } catch (e) {
      if (e instanceof DomainError) throw e;
      if (['TimeoutError', 'AbortError'].includes(e.name))
        fail(
          504,
          'AI_TIMEOUT',
          'The free AI model took too long. Your description is preserved; try again later.',
        );
      fail(502, 'AI_PROVIDER_ERROR', 'Could not reach the AI provider. Try again later.');
    }
  };
  async function execute(ownerId, input) {
    const messages = [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: JSON.stringify({
          description: input.description,
          outputLanguage: input.language,
          clarificationAnswers: input.answers,
        }),
      },
    ];
    let model = config.OPENROUTER_MODEL;
    for (let attempt = 0; attempt < 2; attempt++) {
      await reserveAttempt(ownerId, config);
      let content;
      try {
        content = await callProvider(model, messages);
      } catch (e) {
        if (
          attempt === 0 &&
          config.OPENROUTER_FALLBACK_MODEL &&
          ['AI_PROVIDER_ERROR', 'AI_TIMEOUT', 'AI_RATE_LIMITED'].includes(e.code)
        ) {
          model = config.OPENROUTER_FALLBACK_MODEL;
          continue;
        }
        throw e;
      }
      try {
        const proposal = parseGenerationOutput(content, input);
        return { ...proposal, model, generationVersion: GENERATION_VERSION, attempts: attempt + 1 };
      } catch (e) {
        if (attempt === 1)
          fail(
            502,
            'AI_OUTPUT_INVALID',
            'The AI could not produce a valid workflow after one correction. Refine the description and try again.',
            { issues: e.details ?? null },
          );
        messages.push(
          {
            role: 'assistant',
            content: typeof content === 'string' ? content.slice(0, 100000) : '{}',
          },
          {
            role: 'user',
            content: `Correct the proposal once. Follow the original process and schema. Validation: ${JSON.stringify({ code: e.code, message: e.message, issues: e.details }).slice(0, 12000)}. If requirements are unclear, return needs_clarification. Return only JSON.`,
          },
        );
      }
    }
  }
  return {
    status,
    async generate(ownerIdValue, value, key) {
      const ownerId = String(ownerIdValue),
        input = parse(generationRequestSchema, value);
      if (!available())
        fail(
          503,
          'AI_NOT_CONFIGURED',
          'AI generation is not configured. Ask the administrator to configure the AI provider.',
        );
      const fingerprint = await hash(input),
        cacheKey = `${ownerId}:${key}`;
      for (const [k, job] of jobs)
        if (job.finished && Date.now() - job.finished > 10 * 60 * 1000) jobs.delete(k);
      const previous = jobs.get(cacheKey);
      if (previous) {
        if (previous.fingerprint !== fingerprint)
          fail(
            409,
            'GENERATION_INTENT_CONFLICT',
            'This generation key already belongs to another description. Start a new request.',
          );
        return previous.promise;
      }
      if (activeOwners.has(ownerId) || active >= 2)
        fail(
          429,
          'AI_BUSY',
          'A generation is already running. Wait for it to finish before trying again.',
        );
      if (jobs.size >= 200)
        fail(429, 'AI_BUSY', 'Generation is temporarily busy. Try again in a few minutes.');
      active++;
      activeOwners.add(ownerId);
      const job = { fingerprint, promise: null, finished: null };
      job.promise = execute(ownerId, input).finally(() => {
        active--;
        activeOwners.delete(ownerId);
        job.finished = Date.now();
      });
      jobs.set(cacheKey, job);
      return job.promise;
    },
  };
}
