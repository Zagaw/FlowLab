# HTTP API

Base: `/api/v1`. The exact route table and response conventions are in Section 13 of `implementation_plan.md`; every listed route is implemented in `server/src/routes`. Unknown `/api` paths return JSON 404 before the SPA fallback.

All success responses are `{data, meta:{requestId}}`; failures are `{error:{code,message,details},meta:{requestId}}`. IDs must be ObjectId strings. Lists return `{items,nextCursor}` with 20 default/100 maximum and validated descending timestamp+ID cursors.

Fetch `GET /auth/csrf` with cookies. Send its token in `X-CSRF-Token` plus the configured `Origin` on **every** unsafe method, including account operations. Login/register regenerate the session and return a rotated token. Non-browser test clients intentionally send `Origin: http://localhost:5173`. Sessions are HttpOnly, SameSite=Lax, host-only, eight hours, and Secure in production.

Draft save: `PUT /workflows/:id/draft` with `{expectedRevision,definition}`. Archive/restore and scenario edits are revision checked. Stale owned updates return 409; another owner's/nonexistent resources return 404. Archived workflows preserve reads, exports and duplication while blocking edits, snapshots and new execution.

Permanent deletion (added by explicit user request on 2026-12-14): `DELETE /workflows/:id` with `{expectedRevision}`. The owner can delete an active or archived workflow and all its snapshots, scenarios and runs. The client presents a confirmation naming the workflow and irreversible scope. CSRF, Origin, authentication, ObjectId and revision checks apply. Success is `{data:{deleted:true},meta:{requestId}}`; stale revision is 409 and unowned/missing resources are 404.

Workflow mutations are serialized per owner/workflow within the single API process. Deletion first marks the owned parent, removes owned runs/scenarios/snapshots, and removes the parent last. A database failure returns an error, retaining the marked workflow in its list for Retry deletion. Normal reads and mutations of a marked workflow return 409 `WORKFLOW_DELETING`; a repeated DELETE can finish cleanup after a restart. Deletion markers do not change the draft definition/revision. Cross-process writers require shared coordination; this protocol does not require MongoDB replica-set transactions.

Snapshot: `POST /workflows/:id/versions` with `{expectedRevision}` captures the exact read revision and reuses the unique workflow/revision document after confirming the hash.

Run: `POST /workflows/:id/runs` with `{versionId,scenarioId,options:{mode,maxSteps}}`, and UUID `Idempotency-Key`. A transport retry reuses that key; an intentional rerun generates a fresh key. Defaults are normalized before intent comparison. A saved result is looked up before reading a mutable scenario. Different intent with an existing key is 409. New saved run is 201; reused is 200. Eligibility/compatibility failures are 422; a normal diagnostic stopped result is saved with 201. Persistence failure is an HTTP failure.

Suite: `POST /workflows/:id/run-suite` with `{versionId,scenarioIds,options}` and a UUID key. 1–10 distinct scenarios, sequential execution, two-second request budget. Items explicitly report `saved`, `error`, or `not_started`. Existing results survive a later item failure. Retrying reuses per-scenario derived keys; unsaved items may use their current scenario revisions. Coverage is based on saved events against the exact snapshot.

Workflow transfer accepts only `kind: flowlab.workflow`, `formatVersion:1`; run reports are separate `flowlab.run-report` envelopes and contain sample data. Import always creates new owner/database identity while preserving graph IDs.
