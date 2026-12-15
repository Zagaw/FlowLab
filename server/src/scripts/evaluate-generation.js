import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { readConfig } from '../config/index.js';
import { AiUsage } from '../models/index.js';
import { createGenerationService } from '../services/generation.js';
import { simulate } from '@flowlab/domain';
import { testUri } from '../../tests/helpers.js';

// Explicit opt-in live check. Sends ONLY these synthetic descriptions; no existing workflows.
const examples = [
  [
    'English',
    'en',
    'An employee submits a leave request with leaveDays (integer >= 1). If leaveDays is greater than 3, Manager reviews it with approved or rejected outcomes. Approved requests and requests with 3 days or fewer go to HR processing, then end as approved. Rejected requests end as rejected. Manager review takes 10 minutes and HR processing takes 5 minutes.',
  ],
  [
    'Myanmar',
    'my',
    'ဝန်ထမ်းသည် leaveDays (၁ နှင့်အထက် ကိန်းပြည့်) ဖြင့် ခွင့်လျှောက်သည်။ ခွင့်ရက် ၃ ရက်ထက်ကျော်လျှင် မန်နေဂျာသည် approved သို့မဟုတ် rejected ဆုံးဖြတ်ချက်ဖြင့် စစ်ဆေးသည်။ approved ဖြစ်သော လျှောက်လွှာနှင့် ၃ ရက် သို့မဟုတ် ထိုထက်နည်းသော လျှောက်လွှာကို HR က ဆောင်ရွက်ပြီး approved ဖြင့် အဆုံးသတ်သည်။ rejected ဖြစ်ပါက rejected ဖြင့် အဆုံးသတ်သည်။ မန်နေဂျာစစ်ဆေးချိန် ၁၀ မိနစ်၊ HR ဆောင်ရွက်ချိန် ၅ မိနစ် ဖြစ်သည်။',
  ],
  [
    'Mixed',
    'auto',
    'Employee က leaveDays (integer >= 1) ဖြင့် leave request တင်သည်။ ၃ ရက်ထက်ကျော်လျှင် Manager review လုပ်ပြီး approved/rejected ဆုံးဖြတ်သည်။ approved နှင့် ၃ ရက် သို့မဟုတ် ထိုထက်နည်းသော request များကို HR processing ပြီး approved end သို့ပို့ပါ။ rejected ဆိုလျှင် rejected end သို့ပို့ပါ။ Manager duration 10 minutes၊ HR duration 5 minutes.',
  ],
];
const config = readConfig();
const selectedCase = process.argv.find((s) => s.startsWith('--case='))?.slice(7);
if (selectedCase && !examples.some(([name]) => name === selectedCase))
  throw new Error('Evaluation case must be English, Myanmar or Mixed.');
const answerPath = process.argv.find((s) => s.startsWith('--answers-file='))?.slice(15);
const answers = answerPath ? JSON.parse(await readFile(resolve(answerPath), 'utf8')) : [];
if (!config.OPENROUTER_API_KEY)
  throw new Error('Set OPENROUTER_API_KEY before running the live evaluation.');
const uri = testUri(
  process.env.AI_EVAL_MONGODB_URI ?? 'mongodb://127.0.0.1:27017/flowlab_ai_eval_test',
);
await mongoose.connect(uri, { autoIndex: false, serverSelectionTimeoutMS: 5000 });
await AiUsage.createIndexes();
const report = [];
try {
  const service = createGenerationService({ ...config, AI_USER_DAILY_LIMIT: 10 });
  for (const [name, language, description] of examples) {
    if (selectedCase && name !== selectedCase) continue;
    const started = Date.now();
    try {
      const proposal = await service.generate(
        `evaluation-${name}`,
        { description, language, answers, consent: true },
        randomUUID(),
      );
      const checks = [];
      if (proposal.status === 'ready') {
        const d = proposal.definition;
        for (const [days, decision, expected, minutes] of [
          [3, 'approved', 'approved', 5],
          [4, 'approved', 'approved', 15],
          [4, 'rejected', 'rejected', 10],
        ]) {
          const taskOutcomes = Object.fromEntries(
            d.nodes
              .filter((n) => n.type === 'task')
              .map((n) => [
                n.id,
                [
                  n.config.outcomes.find((o) => o.toLowerCase() === decision) ??
                    n.config.outcomes[0],
                ],
              ]),
          );
          const r = simulate({
            definition: d,
            scenario: {
              name: 'Independent acceptance case',
              inputs: { leaveDays: days },
              taskOutcomes,
            },
          });
          checks.push({
            days,
            decision,
            expected,
            actual: r.businessOutcome,
            configuredMinutes: r.metrics.configuredProcessingMinutes,
            passed:
              r.status === 'completed' &&
              r.businessOutcome === expected &&
              r.metrics.configuredProcessingMinutes === minutes,
          });
        }
      }
      const passed =
        proposal.status === 'ready' &&
        checks.every((c) => c.passed) &&
        (language !== 'my' || /[\u1000-\u109f]/.test(proposal.definition.name + proposal.summary));
      report.push({
        name,
        model: proposal.model,
        elapsedMs: Date.now() - started,
        passed,
        checks,
        proposal,
      });
      console.log(
        `${name}: ${passed ? 'PASS' : 'REVIEW NEEDED'} (${proposal.status}, ${Date.now() - started} ms)`,
      );
    } catch (e) {
      report.push({
        name,
        passed: false,
        elapsedMs: Date.now() - started,
        error: { code: e.code ?? e.name, message: e.message, details: e.details },
      });
      console.log(`${name}: ${e.code ?? e.name} — ${e.message}`);
    }
  }
  await mkdir(resolve('.local'), { recursive: true });
  await writeFile(
    resolve(
      selectedCase
        ? `.local/ai-evaluation-${selectedCase.toLowerCase()}.json`
        : '.local/ai-evaluation.json',
    ),
    JSON.stringify({ evaluatedAt: new Date().toISOString(), report }, null, 2),
  );
  if (report.some((r) => !r.passed)) process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
