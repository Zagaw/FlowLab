# AI workflow generation

Added by explicit user request on 2026-12-15, extending the original plan's AI-assistance roadmap. The feature creates ordinary version-1 workflows for the existing editor and deterministic simulation engine.

## Use

1. Configure `OPENROUTER_API_KEY` in the ignored root `.env`, run `npm run db:indexes`, and restart `npm run dev`. Manual design and templates work without an AI key.
2. Sign in, open **My workflows → Generate from description**, and describe the participants, tasks, decision criteria, approval/rejection routes and known task minutes. English, Myanmar Unicode and mixed descriptions are accepted. The output selector offers Match description, English and Myanmar.
3. Read the external-processing notice and consent before generating. Free providers can retain submitted text or use it to improve services; use synthetic process examples without confidential or personal data. The default NVIDIA free endpoint explicitly documents logging/product-improvement use. No existing workflows, account credentials, snapshots or runs are sent to the provider.
4. Answer any clarification questions. Review the generated graph, readable routing rules, input/role/task configuration, assumptions and validation warnings. Validation establishes structural eligibility, not agreement with every detail of the original description.
5. Confirm review, then select **Create workflow and edit**. Only this action creates a workflow. Edit/save it normally, add your own scenarios, snapshot and simulate. There is no automatic replacement of an existing draft or creation of authoritative simulation results.

The initial generation bounds are 6,000 description characters, 12 accumulated clarification answers (1,000 characters each), 30 nodes and 80 edges. Generation covers the existing sequential start/task/decision/end model, including revision loops. Parallel execution, timers, external business actions, date operations and computed expressions require a different engine capability. The model is instructed to explain unsupported requirements and ask about missing business rules. Models can still misunderstand requirements; inspect the proposal before accepting it. Unknown task durations are visibly identified when represented as zero minutes.

## Configuration and free-only routing

| Variable                    | Default                             | Meaning                                                     |
| --------------------------- | ----------------------------------- | ----------------------------------------------------------- |
| `OPENROUTER_API_KEY`        | Empty                               | Server-only credential; absence disables generation         |
| `OPENROUTER_MODEL`          | `nvidia/nemotron-3.5-super-vl:free` | Explicit free model                                         |
| `OPENROUTER_FALLBACK_MODEL` | Empty                               | Optional explicit free model for provider/capacity failures |
| `AI_TIMEOUT_MS`             | `90000`                             | Per-provider-call timeout, 1–120 seconds                    |
| `AI_DAILY_LIMIT`            | `40`                                | Shared provider-attempt allowance per UTC day, maximum 50   |
| `AI_USER_DAILY_LIMIT`       | `10`                                | Per-account provider-attempt allowance per UTC day          |

Only explicit `vendor/model:free` IDs are accepted by configuration and the service. Every request also sets zero maximum prompt, completion and per-request pricing. There is no paid fallback, plugin or automatic model router. JSON output is required; the server validates it independently. Low model reasoning is requested to retain decision accuracy while limiting latency. Credentials, provider error bodies and process descriptions are excluded from application logs and API error responses.

At most two provider calls occur per generation intent: an initial call and either one correction or one configured free fallback. A successful schema response still undergoes domain parsing, reference/type/bound checks, semantic validation and a deterministic Dagre layout pass. Only strictly eligible definitions become ready proposals. Engine and workflow format versions remain unchanged. Model reasoning is not shown or used as authoritative execution evidence.

The API uses MongoDB atomic counters and unique/TTL indexes in `aiusages`. Counts survive API restarts. Records contain counter keys, counts and expiry dates, not prompt/response content. Old counters expire after a retention margin; UTC date keys enforce resets independently of MongoDB's asynchronous TTL cleanup. These are app-side allowances, not a promise about OpenRouter's remaining quota. Provider failures/corrections consume local attempts conservatively.

One generation per user and two concurrent generations per API process are allowed. UUID intent reuse is deduplicated for ten minutes after completion within that process; conflicting payload reuse returns 409. This cache is best-effort across transport retries and does not survive a restart. Leaving the page aborts the browser wait, but an already-started provider request may still finish and consume allowance. Multiple API instances require shared concurrency/intent coordination; MongoDB counters already enforce shared daily attempt caps.

Free endpoint availability and policies change. Initial live checks found Google Gemma free endpoints returning 429 and other providers declining access despite unused account quota; the NVIDIA free endpoint responded. English/Myanmar generation quality and latency must be evaluated with actual requests. Do not replace an unavailable provider with sample graphs in the application.

## Verification

Ordinary domain, server, client and E2E suites run without a live key. Tests control only the external provider boundary; persistence, ownership, revision saves, snapshots and simulation are exercised against real MongoDB. The application has no fixture-provider mode.

`npm run test:ai:live` explicitly sends the three tracked synthetic descriptions in `server/src/scripts/evaluate-generation.js` to the configured free model. It uses a separate `flowlab_ai_eval_test` database for attempt counters (`AI_EVAL_MONGODB_URI` can override it but must match the disposable test-database convention). It never reads or deletes the user's workflows. The ignored `.local/ai-evaluation.json` records proposals, errors, timings and independent boundary/approval/rejection simulation checks. A clarification, semantic mismatch, provider failure or timeout is reported as needing review, never a passing generation.

Live checks are not part of CI: they need a private key, consume quota, and depend on provider capacity. CI continues to run all deterministic checks without secrets. An accepted generated draft uses exactly the ordinary ownership, expected-revision, snapshot and execution APIs.

Use `npm run test:ai:live -- --case=Myanmar --answers-file=path/to/answers.json` for one case with explicit clarification answers; the file must contain the usual `[{question,answer}]` array. Case-specific reports go to `.local/ai-evaluation-myanmar.json` (or the corresponding case name).

Observed on 2026-12-15: live English generation passed independent boundary/approval/rejection and processing-minute checks. Myanmar returned a clarification and then provider timeouts, even with an explicit answer and a 90-second timeout. Mixed-language attempts also encountered timeouts. Myanmar output is therefore experimental; Unicode transport and offline UI/domain checks do not establish live model accuracy. Provider availability and a stronger bilingual evaluation remain open release-quality checks.

Official references: [OpenRouter free routing](https://openrouter.ai/docs/guides/routing/model-variants/free), [rate limits](https://openrouter.ai/docs/api_reference/limits), [provider selection and price caps](https://openrouter.ai/docs/guides/routing/provider-selection), [NVIDIA free endpoint/data notice](https://openrouter.ai/nvidia/nemotron-3.5-super-vl:free), [structured output support](https://openrouter.ai/docs/guides/features/structured-outputs), [Dagre](https://github.com/dagrejs/dagre).
