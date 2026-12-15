# Implementation status

Updated 2026-12-15. Required v1 implementation is present. Phases 0–8 and available local Phase 9 checks are complete. External/container verification remains pending below. The user authorized the AI assistance roadmap feature on 2026-12-15; implementation is in progress. Other optional roadmap work remains future work.

## Phase 0 — complete

- Read all 1,272 plan lines. Starting repository contained only the plan; no applicable AGENTS.md existed. Preserved the plan and initialized Git.
- JavaScript/JSX ESM npm workspaces, one root lockfile, lint/format settings, ignored private environment/data, app/server separation, strict Vite 5173 proxy to Express 5000, persistent MongoDB Compose volume.
- Consulted official installed-major APIs. Verified Node 24.24.0 / npm 11.21.3. Original host Node 24.15.0 remains unchanged; local runtime/tools are ignored under .local/.
- Clean npm ci, root npm run dev, build, separate liveness/readiness and production configuration rejection verified. Development indexes created explicitly.

## Phase 1 — complete

- Safe bounded graph/node/edge/AST/scenario/options/report schemas, recursive reserved-key screening, unique IDs/references, finite/safe-range numbers, canonical serialization and Web Crypto SHA-256.
- Exact purchase JSON fixture, valid/diagnostic variants, repair fixtures, public JSDoc contracts and stable error codes.
- Round-trip/hash stability, unsupported formats/operators, unsafe keys, duplicate/dangling IDs and AST bounds verified without frameworks or a database.

## Phase 2 — complete

- Shared adjacency/traversal, structural and semantic reports, strict/diagnostic allowlist, reachability/reverse reachability, cycles, missing routes, fallback and duplicate conditions.
- Typed predicates and nested ALL/ANY evaluate all bounded items. Stable issue/explanation sorting; ambiguity never resolves by edge-array order. Missing optional values, false and empty strings retain documented distinctions.

## Phase 3 — complete

- Synchronous deterministic engine, task sequence cursors/repeated visits, attempted-task processing minutes, exact node-entry limits, monotonic deadlines inside rules and atomic trace commits.
- Expectations, exact-snapshot coverage and comparison. Engine semantics version 1.0.0 recorded on runs.
- 38 domain tests pass, including every purchase/repair route, business rejection, diagnostic stops, loops/exhaustion, final-step completion, controlled deadlines, serialized trace cap and a 100-node/300-edge fixture.

## Phase 4 — complete

- Explicit Mongoose schemas/indexes; owner/parent-scoped repositories; Argon2id; persisted sessions; session regeneration/token rotation; CSRF and exact Origin checks; proxy/cookie configuration; rate limits; safe logs/errors.
- Workflow create/read/save/duplicate/archive/restore, scenario CRUD, atomic revisions, bounded keyset pagination and malformed-ID/body protections. Owner-confirmed permanent workflow deletion was added by explicit user request on 2026-12-14 (details below).
- Real MongoDB checks cover two users across resource classes, stale revisions/sessions/tokens, archive restrictions and safe cleanup refusal. No mock persistence.

## Phase 5 — complete

- Immutable exact-revision snapshots with unique-index concurrency/reuse and hash confirmation. Runs persist resolved scenario/revision, options, engine version, validation, events, metrics, warnings and expectations.
- UUID intent checked before resolving mutable scenarios; normalized defaults, fully resolved hashes, concurrent duplicate handling, history and explicit write-failure semantics.
- Sequential suites, partial/error/not-started items, retry keys and coverage. Strict eligibility failures are 422; normal diagnostic stops persist with 201.
- Embedded minimization disabled to retain canonical empty configs; session client initialization/shutdown isolated and awaited.

## Phase 6 — complete

- Private account shell, active/archive lists, templates/import, custom React Flow nodes/outcome handles/connections, inspector, nested rules, typed input schema and roles.
- Explicit saved/revision/conflict states, preserved local conflict downloads, 50-action undo/redo, coalesced drags, unsaved navigation guards, unfinished-form save guards/cancellation, stable IDs and issue focus.
- Outcome deletion/rename updates routes atomically; node removal removes incident edges as one undoable edit. Dependent field key/type changes are blocked until rules are reviewed.
- Browser check authors the full purchase process through structured controls, saves/reloads, creates a scenario and executes rejection without JSON editing.

## Phase 7 — complete

- Snapshot selection, generated typed scenario forms, ordered multi-visit outcomes, expectations, scenario revisions and save → acknowledged snapshot → server-run orchestration.
- Historical graph/events, graph/trace selection, Previous/Next/Play/Pause/Restart, visit details, processing-time caveat, history and distinct business outcome/engine stop/expectation states.
- Replay creates no server runs. History survives later draft/scenario edits. Fixing a missing route resets the run intent and verifies the fixed revision.

## Phase 8 — complete

- Selected suites with explicit results, coverage/unvisited/unreachable labels; two-run comparison with changed assumptions and first divergence.
- Versioned workflow transfer creates new ownership/database identity; separate local draft download; run JSON report sample-data warning and printable context/decision explanations.
- Purchase and repair templates include explicit exceptions and expected scenarios. Transfer execution equivalence verified.

## Phase 9 — local checks complete; external verification pending

- README, toolchain/API/engine/deployment docs, release notes and demo script; explicit index and safe owner-targeted idempotent seed commands; CI provisions real MongoDB and runs all required checks.
- Production multi-stage Dockerfile, non-root runtime, workspace resolution, health check, single-origin static serving and bounded shutdown prepared. No public deployment performed.
- Actual API process restart preserves sessions/runs; archived history remains readable. Nested SPA refresh, JSON API 404, Secure/HttpOnly/host-only/SameSite cookie configuration and missing production environment rejection verified.
- Official Database Tools 100.20.1 backup/restore: 6 collections / 166 documents, indexes and snapshot hashes matched in an isolated restored test database. Read-only comparison script tracked.
- Inspected actual desktop replay and mobile editor screenshots. Narrow-screen overflow and print media checks pass.

## Verification results

| Check                | Result                                                                              |
| -------------------- | ----------------------------------------------------------------------------------- |
| npm ci               | Passed; 0 reported vulnerabilities                                                  |
| npm run dev          | Passed; real API/MongoDB and strict Vite ports                                      |
| npm run lint         | Passed (ESLint 10)                                                                  |
| npm run test:domain  | 45 passed, including shared generation contracts/layout/language checks             |
| npm run test:server  | 24 real-MongoDB tests passed, including AI access, quotas, correction and ownership |
| npm run test:client  | 17 passed, including generation review, clarification, consent and quota handling   |
| npm run build        | Passed (Vite 8)                                                                     |
| npm run test:e2e     | 18 Chromium journeys passed (2026-12-15)                                            |
| Backup/restore       | Passed; documents/indexes/hashes matched                                            |
| Large domain fixture | 100 measured runs: 9.38 ms median / 46.86 ms p95 / 58.06 ms max                     |

## Remaining environment checks and known limits

- Docker is unavailable: image build and Compose execution have not run. The same source production build/static routing passed outside a container. Run container smoke checks on a Docker-capable host before release.
- External HTTPS/reverse-proxy/managed-MongoDB deployment was not requested or supplied. Cookie attributes passed under a simulated trusted HTTPS proxy; run the smoke checklist on the actual hosting topology.
- Nonblocking Vite warnings: large initial bundle (~795 kB uncompressed) and a dependency's use-no-memo directive. Generation UI is a separate lazy chunk (~14 kB). Chromium occasionally reports React Flow ResizeObserver notification warnings during rapid tab/edit layout transitions; recorded functional/layout checks pass. Warnings are not suppressed.
- Rate limits are in memory for one API instance, as specified. Historical executable engine bundles and optional roadmap capabilities remain future work.

## 2026-12-14 — Workflow name editing fix

- Reproduced the reported behavior with regression tests: clearing the name was rejected by domain validation on every keystroke, restoring the previous value and showing CONTRACT_INVALID.
- Keep temporarily empty name text in local editor state while retaining a contract-safe shared definition. The input and title now reflect the current text; blank names show an accessible required-field message and are blocked before save, validation or snapshot requests.
- Preserve unsaved-navigation protection for an empty name, the 120-character limit, revision saves, undo/redo and explicit server-draft reload. Domain and server contracts remain unchanged.
- Verified 7 client tests, lint, production build and whitespace checks. The two new regressions cover deleting all characters (including the final U), select-all clearing, replacement/saving, undo/redo and blank-name request prevention. Domain/API release results above remain from 2026-12-13; browser verification was repeated for the canvas fix below.

## 2026-12-14 — Canvas disappearing after saves

- Reproduced after metadata edits and repeated saves: the stored graph retained all six nodes/edges, while React Flow marked measured nodes hidden and stopped drawing their connections. The adapter discarded dimension changes and recreated controlled nodes without their measured sizes.
- Retain measured dimensions in bounded canvas-only state and reuse them across saves, edits and read-only replay. Remove cache entries for deleted nodes, stabilize empty highlight props, and refresh task handle geometry when outcomes change. Dimensions do not enter domain definitions, mark drafts dirty or add undo actions.
- Added two deterministic client regressions and a real-browser regression that records transient hiding as well as checking visible nodes, edges, viewport preservation and saved payloads without React Flow properties. Both client regressions and the browser regression failed before the fix and pass afterward.
- Verified all 9 client tests, all 10 Chromium journeys against real MongoDB, lint, production build and whitespace checks. Browser verification used separate localhost ports 5109/5189 and a dedicated flowlab_canvas_test database, leaving the user's active development session and workflows untouched.

## 2026-12-14 — Confirmed permanent workflow deletion

- User explicitly requested permanent deletion of a workflow and all snapshots, scenarios and run history, overriding the original plan's no-hard-delete restriction. Archive/Restore remains available as a separate action.
- Added Delete permanently to Active and Archived workflow cards. The confirmation names the workflow, lists everything removed and states that deletion cannot be undone. Cancel sends no deletion request. Success clears related client caches and refreshes the lists.
- Added owner-scoped `DELETE /api/v1/workflows/:id` with expected revision, authentication, CSRF and Origin protection. Unowned resources return 404; stale revisions return 409 without deleting anything. All cascade queries include both owner and workflow scope.
- Standalone MongoDB cleanup marks the parent, deletes owned runs/scenarios/snapshots and deletes the parent last. An interruption returns an error and leaves a visible Retry deletion action; the persistent marker blocks normal resource operations until cleanup completes. Workflow writes are serialized within the single API process to prevent in-flight child writes leaving orphan records. Multi-process/external writers require shared coordination before deployment.
- Verified 18 server tests against real MongoDB, including complete removal, unrelated/other-owner preservation, archived workflows, invalid requests, interrupted cleanup/restart retry and a deliberately delayed concurrent run with differently cased ObjectIds. Verified all 11 browser journeys, including both confirmation choices and active/archived deletion, plus 9 client tests, lint and production build. Testing deleted only dedicated test workflows/databases.

## 2026-12-14 — Public landing page

- Added a responsive React landing page at `/`, with FlowLab's navy/teal visual style, a native workflow illustration, features, a three-step process, included template details, audience guidance, FAQs and account calls to action. Public content describes implemented capabilities and explicitly explains simulation scope, configured task minutes and account privacy.
- The purchase preview switches between small, approved, rejected and missing-route examples from the shared fixtures. It distinguishes a completed business rejection from a diagnostic stop. Reviewed paths and configured times are checked against the shared domain engine in tests; the preview makes no write requests and creates no authoritative runs. Template node/scenario/role counts are read from the actual fixtures.
- `/workflows` and nested resource routes remain protected. Landing links lead new visitors to registration and signed-in visitors to their workspace. The login/register brand returns home. Added mobile navigation, a skip link, keyboard-operable example buttons, live result text, native expandable FAQs and page metadata.
- Verified all 12 client tests, lint, production build and whitespace checks. All 14 browser journeys were verified against real MongoDB on isolated ports 5109/5189; one existing journey was interrupted while loading React by Chromium's `ERR_NETWORK_CHANGED` and passed on targeted rerun. All three landing journeys passed again after final typography changes. Inspected full desktop/mobile screenshots and verified no horizontal overflow at 390px and 320px. Tests covered example switching without writes, registration, signed-in workspace links, FAQ expansion, mobile navigation and protected-route redirects. No user's workflows or running development server were changed by verification.

## 2026-12-15 — AI workflow generation implemented; live bilingual quality limited

- Authorized scope: OpenRouter free-only generation; English, Myanmar Unicode and mixed descriptions; clarification questions; reviewed preview with automatic layout; acceptance creates an ordinary workflow editable in the existing canvas. Validation and deterministic execution stay in the framework-independent domain package.
- Stage 1 complete: shared generation contracts, schema/semantic validation, stable graph IDs, deterministic Dagre layout, free-only provider adapter, zero-price caps, 90-second per-call default timeout (maximum 120 seconds), bounded correction/fallback and persisted atomic usage limits. Intent reuse and concurrency are bounded per API process; documented limitations remain for multiple instances/restarts.
- Stage 2 complete: authenticated `/workflows/generate` page, language selection, external-processing consent, English/Myanmar examples, clarification loop, assumptions, readable routing/configuration review and explicit acceptance. Accepted definitions use the ordinary workflow create/edit/save APIs. Existing revision, ownership, snapshot and engine contracts remain in force. Added the usage-counter indexes to the configured local database; no existing workflows were changed.
- Stage 3 local checks: 45 domain, 24 server, 17 client tests and all 18 Chromium journeys pass, plus lint/build. Inspected desktop/mobile screenshots and checked narrow-screen overflow. Browser generation tests explicitly control the external provider boundary; subsequent creation, editing, saving/reloading, snapshot and rejection execution use the real API/MongoDB. The production application has no fixture-provider mode.
- Live verification used the key supplied by the user in ignored `.env` and only synthetic process descriptions. Google Gemma free endpoints returned upstream 429 despite unused account quota; Meta/GLM endpoints declined access. NVIDIA's free endpoint worked and became the configurable default. Live English generation passed independent three-day boundary, approval, rejection and configured-minute checks (about 23–29 seconds with reasoning enabled/low). Disabling reasoning produced an omitted decision in one English result, so low reasoning is retained.
- Genuine provider/quality limitation: live Myanmar returned a clarification, then timed out after a supplied answer, including a repeat with a 90-second timeout. Mixed-language attempts included structurally valid output and timeouts; reliable generation with Myanmar labels was not established. Myanmar output is visibly marked experimental. Unicode input, language selection and clarification transport are covered by tests, but these are not represented as proof of live language accuracy. No failed request creates a workflow and no sample graph replaces a provider failure.
- Added opt-in `npm run test:ai:live`, independent executable acceptance cases and ignored reports under `.local/ai-evaluation*.json`. Supports `--case=English|Myanmar|Mixed` and optional `--answers-file=...` for an explicit clarification follow-up. Live checks intentionally return nonzero on timeouts, clarification-only or semantic mismatches. They are not run in CI or treated as passing because of offline fixtures.

## Next task

Evaluate a free provider with reliable Myanmar quality/capacity before promoting Myanmar output beyond experimental. Review the local app and deployment configuration; execute container and actual HTTPS deployment smoke checks when available before marking external release verification complete.
