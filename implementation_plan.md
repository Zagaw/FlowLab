# FlowLab — Implementation Plan

> A visual business-process designer and deterministic scenario simulator.
>
> Requested stack: React.js, Express.js, Node.js, and MongoDB.
> Language: JavaScript with ES modules and JSDoc. Do not silently switch to TypeScript.
> Document date: 2026-12-13. This document specifies a proposed implementation; it does not describe an existing completed application.

## 1. Instructions for Codex

Build FlowLab according to this document, starting with Phase 0 and completing the release phases in order. Treat the engine contracts, ownership boundaries, snapshot rules, and acceptance criteria as requirements.

1. Inspect the existing repository and any applicable `AGENTS.md` before changing files. Preserve existing user work. If the repository is empty, create the workspace structure below.
2. Maintain `docs/implementation-status.md` with completed tasks, decisions, verification results, and the next task. Do not repeatedly rewrite this plan as a substitute for implementation.
3. Implement small, working vertical slices. Each slice must connect the necessary UI, API, domain logic, and persistence. Clearly identify temporary scaffolding and remove production mock responses before release.
4. Make routine implementation choices autonomously within this specification. Record significant deviations in `docs/decisions.md`.
5. Keep rule evaluation and graph traversal independent of Express, React, and Mongoose. Test the domain engine before relying on it in the editor.
6. Use JavaScript and JSX, npm workspaces, one root lockfile, and consistent formatting. Add JSDoc for domain objects and public functions.
7. Check current official installation/API documentation for installed library majors. Do not copy incompatible snippets from older major versions. Pin and commit the dependency resolution actually tested.
8. Run the checks appropriate to each phase. Do not claim a feature is verified when the relevant check could not run. Report environment blockers accurately and continue independent work.
9. Do not add AI, live approvals, queues, Redis, microservices, or collaboration to the first release. Complete the defined product before optional extensions.
10. Before deploying publicly, prepare the build and deployment configuration for review. Follow the user's deployment authorization and the environment's permissions.

### Starter instruction to give Codex

```text
Read implementation_plan.md completely and inspect this repository and its AGENTS.md instructions. Implement FlowLab using React.js, Express.js, Node.js, and MongoDB. Follow the implementation phases and acceptance criteria, starting with Phase 0. Use JavaScript/JSX and npm workspaces. Keep validation and simulation in the shared framework-independent domain package. Maintain docs/implementation-status.md as you work. Use the exact routing, versioning, ownership, and simulation contracts in this plan. Complete and verify each available phase, explaining genuine blockers without replacing working features with mock data. Treat the optional roadmap as future work.
```

## 2. Product concept

FlowLab helps a business analyst, developer, or client describe a business process, try sample situations, and discover missing or contradictory rules before implementing the operational application.

The user:

1. Creates a workflow.
2. Defines input fields and the business roles involved.
3. Places start, task, decision, and end nodes on a canvas.
4. Connects nodes and configures routing rules.
5. Validates the design.
6. Saves an immutable snapshot.
7. Creates scenarios with sample inputs and simulated task outcomes.
8. Runs scenarios and inspects the exact route, explanations, and any failures.
9. Changes the design and compares results across snapshots.

### Example question

“What happens to a purchase request if it exceeds the manager-approval threshold and the manager rejects it?”

FlowLab should answer with a visible path and a plain-language trace. If there is no rejection route, it should identify the missing route rather than silently finishing the request.

### Intended users

| User | Purpose |
| --- | --- |
| Solo developer | Clarify requirements and build acceptance scenarios |
| Software agency such as WaveHub | Review proposed business behavior with clients |
| Business analyst | Inspect routing, ownership gaps, and exceptions |
| SE student | Demonstrate graph algorithms, database design, testing, and requirements traceability |

The first release has private accounts. Business roles such as manager and finance are workflow metadata, not additional application accounts or permissions.

## 3. Product boundaries and release scope

### Required for version 1

- Registration, login, logout, and private ownership.
- Workflow list, create, rename, duplicate, archive, and restore.
- Four node types: start, task, decision, end.
- Visual canvas with editable nodes, connections, and positions.
- Input schema and business-role configuration.
- Structured routing conditions; no user-supplied executable code.
- Draft saving, save-conflict handling, and immutable snapshots.
- Structural and semantic workflow validation.
- Scenario CRUD with typed inputs and task-outcome sequences.
- Deterministic server-side execution in strict and diagnostic modes.
- Recorded routes, explanations, logical processing-time totals, and bounded loop handling.
- Step-by-step replay of a recorded result in the browser.
- Saved run history and comparisons of selected runs.
- Small scenario-suite execution with node and edge coverage summaries.
- Equipment-purchase and repair-shop templates.
- Versioned JSON workflow export/import and a printable run report.
- Automated verification, seed data, deployment configuration, and documentation.

### Explicitly later

- Actual human approvals, emails, scheduled notifications, payments, or third-party API execution.
- Parallel branches, AND/OR joins, nested workflows, and BPMN import/export.
- Queues, calendars, staff capacity, concurrent arrivals, and statistical completion-time simulation.
- AI-generated workflows or explanations.
- Public sharing, organizations, team membership, and real-time collaboration.
- Arbitrary JavaScript expressions, scripts, webhooks, or custom executable plugins.
- Production application generation from a diagram.
- Real-time server execution controls, WebSockets, and background workers.

These boundaries keep the initial simulator understandable and testable. A task outcome is supplied by a scenario; it is not a live action performed by a manager.

## 4. Canonical demonstration workflow

### Equipment purchase

Input fields:

| Key | Type | Example | Constraint |
| --- | --- | --- | --- |
| `amount` | number | `1200000` | Required, integer, 0–1,000,000,000,000 |
| `department` | enum | `development` | Required; `development`, `operations`, `sales` |
| `requestTitle` | string | `Laptop purchase` | Required; 1–120 characters |

Roles: `manager`, `finance`.

Process:

```mermaid
flowchart TD
    S["Request submitted"] --> D{"Amount > 500,000 MMK?"}
    D -->|Yes| M["Manager review"]
    D -->|Fallback: no| F["Finance processing"]
    M -->|approved| F
    M -->|rejected| R["Rejected"]
    F -->|completed| A["Approved"]
```

Manager task outcomes: `approved`, `rejected`. Finance has one outcome: `completed`.

Seed scenario expectations:

| Scenario | Amount | Manager outcomes | Expected node path | Expected result |
| --- | ---: | --- | --- | --- |
| Small purchase | 200000 | Omitted; manager is not reached | start → amount-check → finance → approved | Completed / approved |
| Above limit approved | 1200000 | `["approved"]` | start → amount-check → manager → finance → approved | Completed / approved |
| Above limit rejected | 1200000 | `["rejected"]` | start → amount-check → manager → rejected | Completed / rejected |
| Boundary amount | 500000 | Omitted | start → amount-check → finance → approved | Completed / approved |
| Missing rejection route | 1200000 | `["rejected"]` | start → amount-check → manager | Strict mode blocked; diagnostic mode stops with `MISSING_OUTCOME_ROUTE` |

Use a separate snapshot with the rejection edge removed for the last case. Never alter a saved version to create a demonstration failure.

Finance is assumed to complete in this sample. Budget checks and actual payment are not implied. A future author can add explicit nodes and fields for those rules.

## 5. Technology decisions

| Layer | Selection | Responsibility |
| --- | --- | --- |
| Runtime | Node.js 24 LTS, latest patched 24.x available at implementation | Shared development and deployment runtime |
| Frontend | React, Vite, React Router | Browser application and navigation |
| Canvas | React Flow, package `@xyflow/react` | Nodes, handles, edges, selection, pan/zoom |
| Remote data | TanStack Query | Requests, cache invalidation, loading/error handling |
| Editor state | Zustand | Unsaved graph, selection, undo/redo, replay cursor |
| Forms/contracts | Zod; React Hook Form where useful | Shared runtime validation and typed forms |
| Styling | CSS variables and CSS Modules | Navy/teal visual identity and responsive layout |
| Icons | Lucide React | Consistent accessible icons |
| Backend | Express, ES modules | HTTP API, sessions, authorization, services |
| Persistence | MongoDB with Mongoose | Owner-scoped documents and indexes |
| Authentication | `express-session`, `connect-mongo`, Argon2id hashing | Server-side login sessions and password protection |
| HTTP safeguards | Helmet, express-rate-limit | Headers and bounded request frequency |
| Logging | Pino with redaction | Structured logs and request correlation |
| Unit/component checks | Vitest, React Testing Library | Engine behavior and important UI interactions |
| API checks | Supertest and a dedicated test MongoDB | Auth, isolation, revisions, persistence |
| Browser checks | Playwright | End-to-end editor and simulation journeys |
| Packaging | npm workspaces, Docker, Docker Compose | Reproducible local setup and deployable artifact |

Use a supported React/React Flow/Vite/Mongoose combination, confirmed together during Phase 0. Do not infer API compatibility from package names alone. Record exact versions in the lockfile and `docs/toolchain.md`. React Flow's stylesheet and a canvas parent with explicit dimensions are required. Preserve library attribution according to its current license and terms.

Node 24 is a deliberate baseline; do not install an unsupported older Node just because a dependency permits it. Re-check support if implementation begins substantially later than the document date.

## 6. Architecture

### Workspace structure

```text
flowlab/
  package.json
  package-lock.json
  .nvmrc
  .env.example
  .gitignore
  Dockerfile
  compose.yaml
  implementation_plan.md
  client/
    package.json
    vite.config.js
    src/
      app/
      api/
      components/
      features/
        auth/
        workflows/
        editor/
        validation/
        scenarios/
        simulations/
        comparisons/
      stores/
      styles/
      test/
  server/
    package.json
    src/
      app.js
      server.js
      config/
      middleware/
      models/
      routes/
      controllers/
      services/
      repositories/
      scripts/
    tests/
  packages/
    domain/
      package.json
      src/
        schemas/
        graph/
        validation/
        rules/
        simulation/
        coverage/
        serialization/
        index.js
      tests/
      fixtures/
  e2e/
  docs/
    implementation-status.md
    decisions.md
    toolchain.md
    api.md
    engine-semantics.md
    deployment.md
    demo-script.md
```

The folder listing specifies organization, not empty scaffolding that must all be created on day one. Introduce files as their features are implemented.

### Dependency direction

- React uses shared contracts and advisory validation from `@flowlab/domain`.
- Express uses the same contracts plus authoritative validation and simulation from `@flowlab/domain`.
- Domain code imports neither framework nor database modules.
- Controllers handle HTTP conversion; services enforce business operations; repositories encapsulate owner-scoped persistence.
- The client must not calculate an authoritative result independently of the server.
- The domain package exports JavaScript source through explicit ESM exports and does not need a separate compilation step.

### Request journey

1. Browser saves the current draft with its expected revision.
2. Server validates the payload contract and performs an atomic revision-checked update.
3. Browser requests an immutable snapshot of the acknowledged revision.
4. User selects that snapshot and a scenario.
5. Server reads the owner-authorized snapshot and scenario, validates compatibility, and executes the engine.
6. Server persists the complete bounded run before returning success.
7. Browser replays the returned events; stepping does not re-execute the workflow.

## 7. Canonical workflow contract

Persist the domain graph independently of React Flow's transient state. Selection, dragging flags, measured dimensions, and callback functions are not part of the domain format.

### Graph definition

```json
{
  "formatVersion": 1,
  "name": "Equipment purchase",
  "description": "Test purchase approval rules",
  "roles": [
    { "id": "manager", "name": "Manager" },
    { "id": "finance", "name": "Finance" }
  ],
  "inputFields": [
    { "key": "amount", "label": "Amount (MMK)", "type": "number", "required": true, "integer": true, "min": 0, "max": 1000000000000 },
    { "key": "department", "label": "Department", "type": "enum", "required": true, "options": ["development", "operations", "sales"] },
    { "key": "requestTitle", "label": "Request title", "type": "string", "required": true, "minLength": 1, "maxLength": 120 }
  ],
  "nodes": [
    { "id": "start", "type": "start", "label": "Request submitted", "position": { "x": 300, "y": 0 }, "config": {} },
    { "id": "amount-check", "type": "decision", "label": "Above manager limit?", "position": { "x": 300, "y": 130 }, "config": {} },
    { "id": "manager", "type": "task", "label": "Manager review", "position": { "x": 300, "y": 280 }, "config": { "roleId": "manager", "outcomes": ["approved", "rejected"], "durationMinutes": 30 } },
    { "id": "finance", "type": "task", "label": "Finance processing", "position": { "x": 300, "y": 430 }, "config": { "roleId": "finance", "outcomes": ["completed"], "durationMinutes": 20 } },
    { "id": "approved", "type": "end", "label": "Approved", "position": { "x": 300, "y": 580 }, "config": { "outcome": "approved" } },
    { "id": "rejected", "type": "end", "label": "Rejected", "position": { "x": 650, "y": 280 }, "config": { "outcome": "rejected" } }
  ],
  "edges": [
    { "id": "e-start-check", "source": "start", "target": "amount-check", "label": "", "routing": { "type": "always" } },
    { "id": "e-check-manager", "source": "amount-check", "target": "manager", "label": "Above limit", "routing": { "type": "condition", "condition": { "kind": "predicate", "field": "amount", "operator": "gt", "value": 500000 } } },
    { "id": "e-check-finance", "source": "amount-check", "target": "finance", "label": "At or below limit", "routing": { "type": "fallback" } },
    { "id": "e-manager-finance", "source": "manager", "target": "finance", "label": "Approved", "routing": { "type": "outcome", "outcome": "approved" } },
    { "id": "e-manager-rejected", "source": "manager", "target": "rejected", "label": "Rejected", "routing": { "type": "outcome", "outcome": "rejected" } },
    { "id": "e-finance-approved", "source": "finance", "target": "approved", "label": "Completed", "routing": { "type": "outcome", "outcome": "completed" } }
  ]
}
```

### Node rules

| Type | Configuration | Routing contract |
| --- | --- | --- |
| start | Empty config | No incoming edges; exactly one outgoing `always` edge |
| task | `roleId`, distinct `outcomes`, nonnegative integer `durationMinutes` | At most one edge per declared outcome; no condition/fallback edges |
| decision | Empty config | Condition edges plus at most one fallback; evaluate all condition edges |
| end | Nonempty `outcome` string | No outgoing edges; entering the node completes the run |

Every graph needs exactly one start and at least one end for execution. Invalid-but-well-shaped drafts can still be saved and snapshotted for diagnostics.

The safe draft schema permits a task with an empty `roleId` or an empty `outcomes` array while it is being authored; workflow validation blocks execution until these are configured. The maximum remains 10 outcomes. The inspector keeps partially typed condition expressions locally until they have a contract-safe representation; it must explain unfinished edits before saving, rather than persisting an invalid operator or operand type. Default new tasks to one `completed` outcome and zero duration.

Roles must have unique IDs. Task role references must resolve for a valid workflow. Role assignment is informational in version 1; roles do not add staff availability or queue behavior.

IDs are stable strings, preferably generated with `crypto.randomUUID()` when users add nodes/edges. Seed IDs may be meaningful strings. IDs must be unique within their corresponding graph namespace. Do not regenerate IDs on save or snapshot creation.

### Input types

Support `string`, `number`, `boolean`, and `enum`. Fields are flat; nested paths, dates, lists, objects, expressions, and computed fields are deferred.

- Field keys match `^[A-Za-z][A-Za-z0-9_]{0,63}$` and are unique.
- Reject reserved keys `__proto__`, `prototype`, and `constructor` at every object boundary.
- Numbers must be finite. Monetary examples use safe integer MMK amounts, not floating-point money.
- Empty values and missing keys are distinct. Do not silently replace missing values with zero or empty text.
- Requiredness, numeric bounds, string lengths, and enum membership are enforced in client forms and server validation.
- Reject undeclared scenario input keys to catch spelling mistakes.
- Do not normalize rule operands implicitly. User-entered number controls produce numbers before validation.

## 8. Rule language

Use a small declarative JSON AST and an explicit evaluator. Do not use `eval`, `Function`, string-to-code compilation, template execution, or MongoDB query operators as rule execution.

### Operators

| Field type | Allowed operators |
| --- | --- |
| number | `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `exists`, `notExists` |
| string | `eq`, `neq`, `contains`, `startsWith`, `exists`, `notExists` |
| enum | `eq`, `neq`, `exists`, `notExists` |
| boolean | `eq`, `neq`, `exists`, `notExists` |

Groups: `{ "kind": "group", "operator": "all" | "any", "conditions": [...] }`.

- Groups must contain at least one condition. Maximum depth: 4; maximum AST items per edge: 32.
- Predicate shape: `{ kind: "predicate", field, operator, value? }`.
- Operand types must match field definitions. Existence operators have no value operand.
- `exists` is true when the input has its own property with a non-null value. Required fields additionally reject null. An empty string counts as existing; field constraints decide whether it is valid.
- For an absent optional field, all non-existence operators, including `neq`, evaluate false. This behavior must be documented and tested.
- Text comparisons are case-sensitive in version 1. No regex operator.
- Evaluate all relevant decision conditions and capture compact results. The AST is bounded, so complete explanation is preferable to hidden short-circuit behavior.

### Decision selection

1. Evaluate every condition edge from the decision.
2. Exactly one matching edge: choose it.
3. No matches: choose the sole fallback if present.
4. No matches and no fallback: stop with `NO_MATCHING_BRANCH`.
5. Multiple matches: stop with `AMBIGUOUS_BRANCH`; do not pick the first edge.

A fallback is never counted as a competing matching condition. It is eligible only when no condition matched.

Static validation should catch identical duplicate conditions and obvious configuration issues. Do not claim to prove that arbitrary combinations of numeric/string conditions are exhaustive or mutually exclusive. Runtime checks are authoritative for a particular scenario.

## 9. Graph validation contract

### Separate payload safety from business correctness

1. **Contract validation:** Is this a safe, bounded instance of the documented JSON format? Unsupported node types, invalid operator enums, oversized payloads, dangerous keys, duplicate IDs, dangling edge references, invalid operand shapes, and unsupported format versions fail this layer. Reject these with HTTP 400; they are never executed.
2. **Workflow validation:** Does the well-shaped design describe a coherent process? Drafts may contain these errors. Return a validation report rather than refusing every draft save.
3. **Scenario validation:** Do the provided values and task outcomes match the chosen snapshot? Malformed values are HTTP 400; a well-shaped scenario incompatible with a snapshot is HTTP 422.
4. **Runtime checks:** What actually happens for this request? Missing routes, missing task outcomes, exhausted outcome sequences, ambiguity, and execution bounds become stopped-run results.

### Validation issue format

```json
{
  "code": "MISSING_OUTCOME_ROUTE",
  "severity": "error",
  "message": "Manager review has no route for outcome 'rejected'.",
  "nodeId": "manager",
  "edgeId": null,
  "path": "nodes.manager.config.outcomes",
  "diagnosticRunnable": true,
  "suggestion": "Connect the rejected outcome to an end or revision task."
}
```

Reports contain `issues`, `errorCount`, `warningCount`, `canRunStrict`, and `canRunDiagnostic`. Use stable codes for tests and UI, not string matching against messages.

### Checks

| Issue | Severity | Diagnostic mode |
| --- | --- | --- |
| Zero/multiple starts, no end, incoming start edge, outgoing end edge | Error | Blocked |
| More than one outgoing start edge; duplicate outcome routes; multiple fallbacks | Error | Blocked |
| Edge routing type inconsistent with its source node | Error | Blocked |
| Condition references an undefined field or incompatible field/operator/value | Error | Blocked |
| Task has no outcomes, no valid role, or invalid duration | Error | Blocked |
| Declared task outcome has no outgoing route | Error | Allowed; stop if that outcome is reached |
| Non-end node has no outgoing edge | Error | Allowed; stop if reached |
| Decision has no fallback | Warning | Allowed; matching cases can still succeed |
| Unreachable node | Warning | Allowed |
| Reachable node has no graph path to any end | Error | Allowed with traversal bounds |
| Cycle detected | Warning | Allowed with traversal bounds |
| Identical duplicate condition branches | Error | Allowed; ambiguity stops if both match |

If a task has zero edges, report the useful outcome-route issues without flooding the UI with redundant equivalent messages. Specify deterministic issue sorting by severity, code, node ID, edge ID.

### Algorithms

- Build node-by-ID and outgoing/incoming adjacency maps once.
- Forward traversal from start identifies unreachable nodes.
- Reverse traversal from all ends identifies nodes unable to reach an end.
- DFS color marking or strongly connected components detects cycles.
- Compare normalized ASTs for identical conditions; complete logical overlap analysis is outside version 1.
- Basic topology passes are O(V + E); condition inspection is additional work bounded by the AST limits.

Clicking an issue selects and centers its node or edge. A cycle warning is informational because revision/resubmission loops can be intentional.

## 10. Scenario contract

```json
{
  "name": "Expensive purchase rejected",
  "description": "Ensure a rejection reaches the rejected end",
  "inputs": {
    "amount": 1200000,
    "department": "development",
    "requestTitle": "Laptop purchase"
  },
  "taskOutcomes": {
    "manager": ["rejected"]
  },
  "expectation": {
    "status": "completed",
    "businessOutcome": "rejected",
    "errorCode": null
  }
}
```

- Scenarios belong to a workflow and owner, but they can be evaluated against different snapshots of that workflow.
- Validate compatibility at run time; a later graph may rename a field or change a task's outcomes.
- Use input field keys and node IDs, not editable labels, as references.
- `taskOutcomes` maps task node IDs to arrays of declared outcome strings.
- For a multi-outcome task, consume one scenario outcome for each visit to that node. No value when reached means `MISSING_TASK_OUTCOME`; an exhausted supplied array means `OUTCOME_SEQUENCE_EXHAUSTED`.
- For a task with exactly one declared outcome, select it automatically on every visit when no sequence was supplied. If a sequence is supplied, validate and consume it normally.
- An unreachable task does not need a supplied outcome. Unused supplied entries can be reported as a run warning.
- Unknown task IDs and unknown outcome strings make the scenario incompatible with that snapshot; do not ignore them silently.
- Per-task sequence length is bounded by `maxSteps`. No automatic “repeat last outcome” behavior.
- Expectations are optional assertions for regression scenarios. A business rejection can be a successful expected result.

## 11. Simulation engine contract

### Signature

```js
simulate({ definition, scenario, options, engineVersion })
// -> { status, businessOutcome, termination, events, metrics, warnings }
```

The domain engine is synchronous, bounded, deterministic, and free of database writes/network requests. Server services authorize inputs, attach persistence metadata, and save results.

### Run options

```json
{
  "mode": "strict",
  "maxSteps": 200
}
```

- Strict: block if workflow validation contains errors. Warnings are displayed and do not block.
- Diagnostic: allow only the allowlisted runnable validation issues above; record validation issues with the run. Unsafe contracts and undefined execution semantics still block.
- `maxSteps` is an integer from 1 to 500. Reject out-of-range options instead of silently accepting unbounded values.
- Default task duration is 0 until explicitly configured. Logical minutes are nonnegative safe integers; apply the same constraints everywhere.

### Traversal semantics

1. Validate contracts, workflow run eligibility, and scenario compatibility.
2. Build adjacency maps and locate the single start.
3. Initialize `currentNodeId`, per-node visit counts, per-task outcome cursors, and total logical duration.
4. Before each node entry, check step, monotonic computation deadline, and output-size budgets.
5. Enter one node and increment the global step count and that node's visit count.
6. Start: choose its unique always edge.
7. Decision: evaluate conditions and apply the exact decision-selection rules.
8. Task: add its configured logical duration once for this visit, obtain its simulated outcome, and select the unique matching outcome edge. A reached task counts as attempted processing even if its outcome data is missing; document this duration convention in the UI.
9. End: set `status: completed` and its `businessOutcome`, append the terminal event, and stop.
10. For a valid transition, record the selected edge and next node; continue.
11. For a runtime failure, append a stopped node event and return `status: stopped` with a stable termination code.

`maxSteps` counts every node entered, including start, decision, and end. If the last allowed entry is an end, completion succeeds. If another entry would be needed, stop with `STEP_LIMIT_EXCEEDED` without inventing an additional visited node. Put that limit termination on the run; the last event remains the actual last entered node.

Implement each entry as a tentative evaluation followed by an atomic in-memory commit of its event, counters, outcome cursor, and logical duration. Before committing, ensure the event fits the trace budget. If a computation/trace budget interrupts tentative evaluation, preserve only the previously committed entries and attach the limit termination to the run. Metrics, coverage, and replay must never claim a node visit without a corresponding saved event. Missing-outcome and missing-route failures are normal bounded node events and do commit their stopped entry.

### Run statuses and outcomes

| Field | Values / meaning |
| --- | --- |
| `status` | `completed` or `stopped` for persisted normal engine results |
| `businessOutcome` | End-node outcome string for completed results, otherwise null |
| `termination.code` | Runtime diagnostic code for stopped results, otherwise null |
| `expectationResult` | `passed`, `failed`, or `not_asserted` |

HTTP failures, database outages, or unexpected programming exceptions are not fabricated process outcomes. Return the appropriate API error and log the incident. Do not persist a completed-looking run when persistence failed.

Runtime codes include `MISSING_OUTCOME_ROUTE`, `NO_MATCHING_BRANCH`, `AMBIGUOUS_BRANCH`, `MISSING_TASK_OUTCOME`, `OUTCOME_SEQUENCE_EXHAUSTED`, `DEAD_END`, `STEP_LIMIT_EXCEEDED`, `COMPUTATION_LIMIT_EXCEEDED`, and `TRACE_LIMIT_EXCEEDED`.

### Event format

One event per entered node, ordered by `stepIndex` starting at 1:

```json
{
  "stepIndex": 3,
  "nodeId": "manager",
  "nodeType": "task",
  "nodeLabel": "Manager review",
  "visitIndex": 1,
  "selectedOutcome": "rejected",
  "evaluatedRules": [],
  "selectedEdgeId": "e-manager-rejected",
  "nextNodeId": "rejected",
  "elapsedMinutesBefore": 0,
  "elapsedMinutesAfter": 30,
  "eventStatus": "transitioned",
  "message": "Scenario supplied 'rejected'; followed the rejection route.",
  "error": null
}
```

`eventStatus` is `transitioned`, `completed`, or `stopped`. Decision events include each evaluated condition edge's ID, true/false result, and bounded structured predicate explanations. Do not copy the entire input state into every event.

### Determinism and engine version

- Same definition, same scenario payload, same options, and same engine semantics produce the same route/events/business result.
- Exclude run IDs, wall-clock timestamps, computation duration, and server metadata from deterministic equality assertions.
- Event order comes from traversal. Rule explanations use stable edge-ID sorting; edge-array order never decides a branch.
- Store an engine semantics version such as `1.0.0` on every run. Increment it when behavior changes and explain changes in release notes.
- Historical replay renders saved events and snapshots. Re-execution uses the current engine and creates a new run; do not claim old engine code is automatically available.
- No randomness is needed in version 1. Do not add random approval probabilities.

### Logical time

The sum of configured task durations is “configured processing time,” not predicted turnaround time. It excludes queues, nights, weekends, staff capacity, and real elapsed time. Display this wording clearly. A loop adds duration on each visit.

## 12. Persistence design

Use dedicated collections below. Embed a bounded graph in each workflow/snapshot rather than making every node and edge a database document. Use explicit schemas with `_id: false` for embedded graph objects where their domain `id` already exists.

### User

- `_id`, `name`, normalized `email`, `passwordHash`, `createdAt`, `updatedAt`.
- Unique index on normalized `email`.
- Name 1–80 characters; email validated; password 12–128 characters.
- Never return `passwordHash`.

### Workflow

- `_id`, `ownerId`, `definition`, `draftRevision`, `archivedAt`, `createdAt`, `updatedAt`.
- `definition` is the entire canonical graph, including name and description.
- `draftRevision` starts at 1 and increases for every persisted definition change, including layout/name changes.
- Index `{ ownerId: 1, archivedAt: 1, updatedAt: -1, _id: -1 }`.
- Archive state changes also use expected revision and increment it. Archive preserves versions, scenarios, and history.
- Version 1 has no hard-delete workflow endpoint.
- Archived workflows permit reading drafts/versions/scenarios/history, duplication into a new active workflow, and exports. Block draft edits, scenario mutations, new snapshots, and new runs/suites until restored. Archive and restore remain revision-checked operations.

### WorkflowVersion

- `_id`, `workflowId`, `ownerId`, `sourceDraftRevision`, `definition`, `snapshotHash`, `validationReport`, `validatorVersion`, `createdAt`.
- Unique compound index `{ workflowId: 1, sourceDraftRevision: 1 }`.
- Index `{ ownerId: 1, workflowId: 1, createdAt: -1, _id: -1 }`.
- Immutable: no public update/delete routes and no repository mutation method.
- UI labels snapshots as “Revision 7,” not consecutive published version numbers. Revision gaps are normal when snapshots are not created for every save.

### Scenario

- `_id`, `workflowId`, `ownerId`, `name`, `description`, `inputs`, `taskOutcomes`, `expectation`, `revision`, `createdAt`, `updatedAt`.
- Index `{ ownerId: 1, workflowId: 1, updatedAt: -1, _id: -1 }`.
- Scenario edits also use expected revisions. Deleting a scenario is permitted; runs retain their scenario snapshot and nullable original reference.

### SimulationRun

- `_id`, `ownerId`, `workflowId`, `versionId`, `scenarioId` (nullable original reference), `scenarioSnapshot`, `options`.
- `snapshotHash`, `engineVersion`, `validationReport`, `status`, `businessOutcome`, `termination`.
- `events`, `metrics`, `warnings`, `expectationResult`, `createdAt`, `finishedAt`.
- `requestKey`, `requestPayloadHash` for duplicate-request protection.
- Indexes: `{ ownerId: 1, workflowId: 1, createdAt: -1, _id: -1 }`; `{ ownerId: 1, versionId: 1, createdAt: -1 }`; unique `{ ownerId: 1, requestKey: 1 }`.
- Store the exact scenario payload used; editing/deleting the original scenario never changes historical replay.
- Saved versions remain available even when the workflow is archived.

### Session

Use `connect-mongo` for persisted sessions and its configured expiry/TTL support. Do not use Express MemoryStore for production. Treat application session expiry as an authentication concern; TTL cleanup timing is not the access-control mechanism.

### Draft concurrency

`PUT /workflows/:id/draft` accepts `{ expectedRevision, definition }`.

- Use one atomic `findOneAndUpdate` with `_id`, `ownerId`, `archivedAt: null`, and `draftRevision: expectedRevision` in its filter.
- Set the validated definition and increment the revision in the same update.
- Return the new revision and acknowledged definition metadata.
- If owned but stale, return 409 `REVISION_CONFLICT` with the current revision. The client offers reload and download-local-copy actions; it does not overwrite automatically.
- For another owner's/nonexistent object, return 404.
- Do not read a document and later save without a revision guard.

### Immutable snapshot creation

1. Authorize an unarchived owner workflow and read the exact `expectedRevision` in a single document read.
2. If the current revision differs, return 409.
3. Clone the read definition, calculate canonical JSON SHA-256, run validation, and insert the version.
4. The unique `(workflowId, sourceDraftRevision)` index makes repeated snapshot creation reuse the existing snapshot. Confirm the hash matches; a mismatch is an internal integrity error.
5. Concurrent edits after the read do not alter the copied snapshot. Its label identifies the revision it captured; the UI can indicate that a newer draft now exists.
6. No parent “latest version” field needs updating; query versions when needed. This avoids a required multi-document transaction.

Canonical hashing sorts object keys recursively, preserves array order, excludes database metadata and validation timestamps, and hashes only `definition`. Include positions so the snapshot preserves the exact diagram too. Snapshot hashing is not a digital signature or proof of authorship.

## 13. API specification

Base path: `/api/v1`. All resource routes require an authenticated session unless explicitly public. IDs from URLs must pass ObjectId-format checks where database IDs are expected.

### Authentication and health

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health/live` | Public process liveness; no secrets |
| GET | `/health/ready` | Database/session-store readiness; 503 when unavailable |
| GET | `/auth/csrf` | Issue/session-bind a CSRF token before unsafe requests |
| POST | `/auth/register` | Create account, regenerate session, return user and new CSRF token |
| POST | `/auth/login` | Verify password, regenerate session, return user and new CSRF token |
| GET | `/auth/me` | Current user or 401 |
| POST | `/auth/logout` | Destroy session and clear cookie |

### Workflows and versions

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/workflows?archived=false&limit=20&cursor=...` | Owner-scoped keyset list |
| POST | `/workflows` | Create initial draft |
| GET | `/workflows/:id` | Read owned draft and metadata |
| PUT | `/workflows/:id/draft` | Revision-checked full draft save |
| POST | `/workflows/:id/validate` | Validate supplied bounded definition or current saved draft |
| POST | `/workflows/:id/duplicate` | Copy owned definition into new owned workflow, revision 1 |
| PATCH | `/workflows/:id/archive` | `{ archived, expectedRevision }` |
| POST | `/workflows/:id/versions` | `{ expectedRevision }`; create/reuse snapshot |
| GET | `/workflows/:id/versions` | Snapshot list without full graph payloads |
| GET | `/workflows/:id/versions/:versionId` | Read matching owned snapshot |
| GET | `/workflows/:id/versions/:versionId/export` | Export selected snapshot definition |
| POST | `/workflows/import` | Create a new workflow from validated export envelope |
| GET | `/templates` | Authenticated static template metadata |
| POST | `/templates/:key/instantiate` | Copy known static template into private workflow |

### Scenarios and runs

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/workflows/:id/scenarios` | List owner scenarios |
| POST | `/workflows/:id/scenarios` | Create scenario |
| GET | `/workflows/:id/scenarios/:scenarioId` | Read scenario |
| PUT | `/workflows/:id/scenarios/:scenarioId` | Revision-checked edit |
| DELETE | `/workflows/:id/scenarios/:scenarioId` | Delete source scenario; preserve run snapshots |
| POST | `/workflows/:id/runs` | Execute `{ versionId, scenarioId, options }` |
| POST | `/workflows/:id/run-suite` | Execute 1–10 explicit scenario IDs against one snapshot |
| GET | `/workflows/:id/runs?versionId=...&limit=20&cursor=...` | History with compact summaries |
| GET | `/workflows/:id/runs/:runId` | Full saved result |
| GET | `/workflows/:id/runs/:runId/export` | Versioned run report JSON including diagram definition |

Route matching must not allow a dynamic ID route to swallow `/workflows/import`. With Express's installed major, follow its current route/catch-all syntax.

### Run request behavior

- A run requires an existing immutable snapshot. Unsaved drafts are never executed silently.
- UI “Run current design” first saves the draft, snapshots the acknowledged revision, then submits the run. A failure in any step stops the chain with a visible message.
- Read the scenario once and copy it before execution; subsequent edits do not affect that run.
- `versionId`, scenario, workflow, and owner must all agree. Never trust an owner's ID from request JSON.
- Send `Idempotency-Key` as a UUID per run intent. Generate a new key for an intentional rerun, reuse it for a transport retry.
- Normalize option defaults before comparing intent. Check for an existing owner/key and compare stored intent before resolving mutable scenario data; this is what preserves the original result on retries after a scenario edit. Require the key for run creation. For suite items, derive bounded internal request keys from the external suite UUID and scenario ID; these internal keys need not themselves be UUIDs.
- Hash the normalized request plus resolved immutable version ID, engine version, and resolved scenario revision/payload. If a saved key exists, return its saved result when the request intent references match; do not re-read a now-edited scenario to replace history. Reject reuse with different version/scenario/options as 409 `IDEMPOTENCY_CONFLICT`.
- For concurrent duplicate creates, handle the unique-index conflict by fetching and returning the winning saved run after confirming the same request intent.
- New persisted run: 201. Reused run: 200. Validation eligibility failure: 422. A legitimate diagnostic stopped-run result is 201, not HTTP 500.

Store an additional immutable `requestIntent` object `{ workflowId, versionId, scenarioId, options }` on each run for the retry comparison above. `requestPayloadHash` identifies the fully resolved execution inputs; intent comparison defines duplicate-request behavior after a scenario edit.

### Suite semantics

- Execute 1–10 scenario IDs against one authorized snapshot, with one derived stable request key per suite-key/scenario pair.
- Validate the full request and version before starting. Copy all selected scenario definitions before execution.
- Process sequentially within a bounded request budget; no queue service is needed.
- Return each scenario's run summary or explicit compatibility/error item. If later items fail, retain already persisted runs and report partial results; never imply an all-or-nothing transaction.
- A transport retry reuses the suite key and existing per-scenario runs. If an individual result was not saved, the retry may execute it using the currently resolved scenario; report its stored revision. A fully immutable resumable suite manifest is a later enhancement.
- Enforce a total request deadline and stop starting new runs when the budget is exhausted. Return `not_started` items with a retry instruction instead of hanging.
- Coverage is derived from successful saved run events against that version, including visited nodes/edges from stopped runs. Coverage measures exercised paths, not correctness.

### Response conventions

Success: `{ "data": ... , "meta": { "requestId": "..." } }`.

Error:

```json
{
  "error": {
    "code": "REVISION_CONFLICT",
    "message": "A newer draft has been saved. Reload before replacing it.",
    "details": { "currentRevision": 8 }
  },
  "meta": { "requestId": "..." }
}
```

Use 400 malformed contracts, 401 unauthenticated, 403 invalid CSRF, 404 unavailable/unowned resources, 409 concurrency/idempotency conflict, 413 excessive payload, 422 semantic incompatibility/run blocked, 429 rate limit, and 500 unexpected failure. Production errors do not expose stack traces.

Lists use default limit 20, maximum 100, and bounded cursors based on the sort fields plus `_id`. Validate cursors; do not accept client-supplied MongoDB filters or arbitrary sort expressions.

## 14. Authentication, authorization, and request safety

### Session approach

- Use Argon2id through a maintained library, with its documented safe configuration verified for the deployment runtime. Never store plain passwords or log credentials.
- Normalize email once for unique lookup; handle unique-index collisions gracefully.
- Use `express-session` with `connect-mongo`, `resave: false`, and `saveUninitialized: false`. The CSRF endpoint explicitly initializes its session token when needed.
- Regenerate session IDs after login/registration. Save the regenerated authenticated session before returning success.
- Session cookie: HttpOnly, host-only, SameSite=Lax, Secure in production, path `/`, default maxAge 8 hours. Match cookie attributes when clearing it.
- On logout, destroy the server session and clear the cookie. Refuse protected resources after logout even if an old cookie is replayed.
- Set proxy trust only for the actual deployment topology so HTTPS cookies and rate-limit IPs work correctly.
- Use generic login failure messages and bounded login/registration/CSRF endpoint rates.

### CSRF and origins

- `GET /auth/csrf` returns a cryptographically random token bound to the current server session.
- The client sends `X-CSRF-Token` on every POST/PUT/PATCH/DELETE, including login, registration, and logout.
- Compare tokens safely and also verify Origin against the explicit application origin allowlist. Document non-browser API test clients that intentionally set the allowed Origin.
- Rotate the token with session regeneration and return the new token to the client. Avoid a login-then-first-save token race.
- Use same-origin deployment and the Vite proxy in development. No permissive credentialed CORS setup is required for that topology.
- If split hosting is added later, explicitly redesign origin, cookie, CSRF, and proxy behavior; do not toggle wildcard CORS to make requests work.

### Ownership

Every repository query includes owner scope. Nested version, scenario, and run routes verify the parent relationship as well. Returns for inaccessible IDs must not disclose another user's names or existence. Template instantiation always assigns the authenticated owner.

### Other controls

- Helmet and HTTPS at the deployment edge.
- Explicit Zod parsing of input objects; construct database updates from allowed fields.
- Do not pass request bodies directly into MongoDB queries, update operators, or Mongoose models with unrestricted fields.
- Render descriptions/messages as text. No HTML injection or raw Markdown HTML in user content.
- Reject prototype-pollution keys recursively before processing imports.
- Redact passwords, session IDs/cookies, CSRF tokens, and scenario inputs from routine logs. Log input byte counts and IDs instead.
- Rate-limit authentication and simulation separately; configure proxies accurately. An in-memory limiter is acceptable for the initial single API instance only; document its restart/multi-instance limitation.
- Keep secrets in server environment variables; never put them in `VITE_*`, client bundles, seeded credentials, or committed `.env` files.

## 15. UI/UX specification

### Design direction

Use restrained navy navigation/chrome, light paper-like content, and teal as the main accent. Reserve red for problems. Support clear focus states, readable contrast, and labels alongside color. All data shown in the main UI must come from actual application state or clearly marked local editor state.

### Routes

- `/login`, `/register`.
- `/workflows` with active/archive views.
- `/workflows/:workflowId/edit`.
- `/workflows/:workflowId/scenarios`.
- `/workflows/:workflowId/versions`.
- `/workflows/:workflowId/runs`.
- `/workflows/:workflowId/runs/:runId`.
- `/workflows/:workflowId/compare?left=:runId&right=:runId`.

Use an authenticated shell with concise navigation. There is no need for an unrelated metrics dashboard.

### Editor screen

| Region | Contents |
| --- | --- |
| Top bar | Workflow name, revision/save state, Save, Validate, Create snapshot, Run |
| Node palette | Add Start, Task, Decision, End; input schema and roles controls |
| Main canvas | Graph, connection labels, zoom/fit controls, optional minimap |
| Inspector | Selected node/edge fields; structured rule editor |
| Bottom/right panel | Validation issues, scenario selection, recorded trace depending on active mode |

- Nodes support moving, selecting, relabeling, deletion, and duplication. Node duplication creates a fresh ID and does not copy edges automatically.
- Edges support adding, selecting, editing route type/condition/outcome, and deletion.
- Task handles correspond to declared outcomes; decision handles correspond to condition/fallback connections. Domain edge IDs remain authoritative.
- Deleting a node deletes its incident edges as one undoable editor action and shows a concise confirmation when it has dependencies.
- Removing an outcome with connected edges requires explicit user confirmation and removes affected edges together. Renaming outcome keys updates relevant edges atomically inside the local draft; explain that existing scenarios need compatibility review.
- Renaming labels preserves IDs. Renaming input keys or deleting roles warns about dependent rules/tasks; block unsafe partial edits or apply an explicit consistent local change. Existing historical snapshots are never rewritten.
- Connectors may prevent obviously impossible interactions, but authoritative server validation must still exist.
- Undo/redo stores a bounded history of meaningful graph-edit actions, not every mouse-move frame. Coalesce a drag into one action. Do not add replay cursor movements to editor undo history.
- Save is explicit. Show Unsaved, Saving, Saved revision N, Failed, and Conflict states. Do not claim a draft is saved before acknowledgement.
- Save-before-run must await the acknowledged revision and snapshot response. Disable duplicate submissions while the chain is in progress.
- Warn on navigation with unsaved changes. Do not store sensitive scenarios in localStorage. A failed save keeps the in-memory draft available for retry/download.

### Rule inspector

- Choose an existing field, allowed operator, and correctly typed operand.
- Group controls support ALL/ANY within depth limits.
- Display a human-readable summary such as “Amount is greater than 500,000.”
- Fallback is an explicit edge type and visibly labeled “Otherwise.”
- Present stable error messages beside invalid controls; do not require editing raw JSON for normal use.

### Scenario editor

- Generate typed controls from the selected snapshot's input schema.
- Show task outcomes keyed to task labels, retaining node IDs internally.
- Supply an ordered sequence editor for repeated task visits. Explain that later visits consume later entries.
- Include optional expected status, outcome, and error code.
- A workflow draft can differ from the selected scenario snapshot; show the chosen revision clearly.

### Simulation and replay

- Show snapshot revision, scenario name/revision, engine version, mode, and result.
- Distinguish “Completed — rejected” from “Stopped — missing route.”
- Use saved definition positions and labels during historical replay.
- Highlight visited nodes and chosen edges; mark the currently selected event by a second non-color cue.
- Next/Previous/Play/Pause/Restart affect only the replay cursor. Play respects reduced-motion preferences.
- Full run execution is a normal bounded HTTP request. Do not simulate a slow server by sleeping between events.
- Selecting a trace event focuses its node and shows its input/rule/outcome explanation.
- Repeated visits appear as separate events with visit numbers. An edge used several times is still visible in coverage as one distinct exercised edge.
- Display step count, configured processing minutes, final business outcome or stop reason, and expectation result. Avoid invented “risk scores.”

### Comparisons

- Compare two owned runs from the same workflow, including different snapshots/scenario revisions.
- Show input/outcome-sequence differences, engine/options differences, business outcome, stop reason, route, and configured processing time.
- Identify the first divergent event using stable node/edge IDs. A difference is a changed result; only a failed expectation justifies calling it a regression automatically.
- Do not compare node positions as process behavior. Engine versions that differ must be visibly flagged.

### Responsive/accessibility behavior

- Desktop: canvas and inspector side by side.
- Narrow screens: inspector/scenario panels stack or become drawers; canvas retains an explicit useful height.
- Support keyboard-accessible node addition, selection, configuration, connection controls where supported, and deletion. Provide a textual node/edge list as an accessible alternative for inspecting the graph.
- Preserve focus visibility and return focus appropriately after dialogs.
- Use semantic labels, live status announcements for save/run results, and text with every error state.
- Do not globally disable keyboard shortcuts in form fields.
- Mobile supports review, scenario changes, and replay; sophisticated graph editing is optimized for desktop.

## 16. Limits and operational targets

These are initial product budgets to enforce and measure, not performance claims already verified.

| Resource | Initial bound |
| --- | --- |
| Serialized JSON request/import | 1 MiB; reject larger payloads |
| Graph | 100 nodes, 300 edges |
| Input fields / roles | 30 fields / 30 roles |
| Task outcomes | 0–10 unique values in drafts; 1–10 required for execution |
| Field text / descriptions | Labels 120 characters; descriptions 2000; scenario strings max 2000 |
| Node duration | 0–1,000,000 integer minutes |
| AST | Depth 4; 32 items per condition edge |
| Execution | Default 200, maximum 500 node entries |
| Domain compute budget | 200 ms per run, checked with a monotonic clock at bounded execution points |
| Trace storage | Maximum 4 MiB serialized result; stop with a bounded termination summary before exceeding the cap |
| Suite | 10 scenarios; 2-second domain-computation budget across the request |
| Comparison | Two selected runs |
| Pagination | Default 20, maximum 100 |
| UI undo history | Last 50 meaningful local edit actions |

Canonical processing should remain responsive on the seeded 100-node/300-edge fixture. Measure on the actual environment and document results. Check deadlines within rule evaluation as well as between nodes. Serialize/account for traces incrementally or conservatively budget each event so the size limit does not require allocating an unbounded result first.

Computation-budget terminations depend on runtime load and are excluded from pure deterministic-result guarantees. Normal bounded fixtures must have stable deterministic output; include a clock/deadline dependency for controlled budget tests.

## 17. Import, export, templates, and reports

### Workflow export envelope

```json
{
  "kind": "flowlab.workflow",
  "formatVersion": 1,
  "exportedAt": "2026-12-13T00:00:00.000Z",
  "definition": {}
}
```

- `definition` contains the canonical object from Section 7.
- Exports contain no owner IDs, passwords, session data, database identifiers, or saved run inputs.
- Import accepts only the supported kind/version and contract-safe definitions. A semantically invalid graph can be imported as a draft and must show its validation issues.
- Import creates a new owner workflow, revision 1. Preserve internal node/edge IDs and their references; database identity is newly assigned.
- Do not implement arbitrary file URL imports, remote fetching, ZIP extraction, or executable file loading.
- Unknown unsupported formats fail with an actionable message.
- Export version JSON server-side; offer a separate explicit local-draft download when resolving a save conflict.

### Templates

1. Equipment purchase, with the complete scenarios above.
2. Repair shop: received → diagnosis → customer quote decision → repair → final inspection → ready/rejected; all exceptional routes explicit.

Keep templates as reviewed static domain fixtures with validation tests. Instantiation copies definitions; users cannot change the global template through their private editor. Optional sample scenarios are copied with fresh database IDs.

### Reports

- Run detail offers Print report with a print stylesheet containing the snapshot label/hash, scenario, route, explanations, outcome, and configured processing time.
- Browser Save as PDF is sufficient for version 1; do not add a server PDF renderer.
- Run JSON export uses a separate `kind: flowlab.run-report`, `formatVersion: 1` envelope and includes the saved definition and resolved scenario snapshot. Warn that it contains the user's sample data.
- Workflow import does not accept run-report files.

## 18. Implementation phases

Each phase ends with a working demonstration and verified acceptance criteria. Do not begin optional roadmap work while required release phases remain incomplete.

### Phase 0 — Repository and toolchain

Tasks:

- Inspect repository, dependencies, local instructions, and available Node/MongoDB environments.
- Create npm workspaces for client, server, and domain.
- Confirm Node 24 and compatible stable dependency majors; commit one root lockfile.
- Add root scripts, lint/format settings, `.env.example`, `.gitignore`, and initial status/decisions files.
- Configure Vite port 5173 with strict port handling and `/api` proxy to Express port 5000. Document changing the port deliberately when occupied rather than silently confusing URLs.
- Add app/server separation so Supertest can import the Express app without opening a port.
- Add local MongoDB Compose service with a named volume. A standalone MongoDB is sufficient because this design does not require multi-document transactions.

Acceptance:

- `npm ci`, `npm run dev`, and `npm run build` work from the root after documented environment setup.
- Liveness and readiness are distinct and tested.
- Missing required production environment variables fail startup clearly.
- No secrets or generated dependency directories are tracked.

### Phase 1 — Domain schema and golden fixtures

Tasks:

- Implement graph, node, edge, condition, scenario, options, and report schemas.
- Implement prototype-key screening, limits, canonical serialization, and hashing helpers.
- Add the full equipment-purchase definition as a fixture.
- Add valid and intentionally invalid fixture variants.
- Define JSDoc contracts and stable error/issue codes.

Acceptance:

- The canonical JSON example parses and all references resolve.
- Unsupported format versions, unknown operators, duplicate IDs, dangling edges, unsafe numbers, and excessive AST depth are rejected.
- Serialize/parse round-trips preserve definitions; snapshot hashes are stable across object-key order changes and change when graph content changes.
- Domain tests run without React, Express, or a database.

### Phase 2 — Graph validator and rule evaluator

Tasks:

- Build adjacency indexes and graph traversal utilities.
- Implement structural/semantic issues and strict/diagnostic eligibility.
- Implement typed predicates and ALL/ANY groups.
- Implement decision branch selection and compact explanations.
- Add unreachable, cycle, dead-end, missing-outcome, fallback, and duplicate-condition checks.

Acceptance:

- Boundary amount 500000 does not match `gt 500000`.
- Two true conditions produce `AMBIGUOUS_BRANCH` even when a fallback is present.
- Missing optional operands follow the documented semantics.
- Revision loops produce warnings, not an automatic claim that the design is unusable.
- Issue arrays are stable, actionable, and identify corresponding nodes/edges.

### Phase 3 — Deterministic simulation engine

Tasks:

- Implement traversal, outcome cursors, repeated visits, time accumulation, limits, and events.
- Implement strict and diagnostic run eligibility.
- Implement expectation evaluation and node/edge coverage helpers.
- Add deterministic-output tests and engine-version metadata.

Acceptance:

- All canonical demo paths and result states are correct.
- Missing rejection route blocks strict mode and yields a precise stopped diagnostic run.
- Loops terminate at the configured bound; an end reached on the last allowed step succeeds.
- Repeated task visits consume successive outcomes, with explicit exhaustion behavior.
- Same execution inputs produce equal deterministic event payloads.
- Configured processing minutes accumulate per actual task visit and never imply queue wait time.

### Phase 4 — Persistence, sessions, and owner isolation

Tasks:

- Implement Mongoose models and explicit indexes.
- Implement registration/login/logout/current-user and CSRF flow.
- Add cookie/proxy/security configuration, rate limits, structured logging, and error middleware.
- Implement workflow CRUD/archive, scenario CRUD, and atomic revision guards.
- Create dedicated integration-test database setup and cleanup with safety checks.

Acceptance:

- A user can register, log in, refresh, and log out.
- Requests without a valid CSRF token cannot mutate resources.
- User A cannot list/read/update/archive/export/run any resource belonging to User B, including nested IDs and guessed references.
- Two saves with the same expected revision produce one success and one conflict.
- Invalid account/DB errors do not leak credentials, stack traces, or another user's records.

### Phase 5 — Snapshots and run APIs

Tasks:

- Implement immutable snapshot creation/reuse and snapshot listing/read.
- Connect authoritative validation and engine execution to authorized API services.
- Persist resolved scenario copies, engine version, trace, metrics, and validation report.
- Implement run idempotency, history summaries, and full detail.
- Add suite API with explicit partial-result behavior and coverage.

Acceptance:

- Editing a draft or scenario after a run does not change its replay.
- Concurrent snapshot requests for one revision produce one immutable version document.
- A stale snapshot request returns 409 rather than capturing an unexpected revision.
- Retrying one run request key does not duplicate saved results; changing intent with that key returns 409.
- Database write failure returns an API failure, not an apparently saved success.
- Strict/diagnostic HTTP behavior matches Section 13.

### Phase 6 — Authentication shell and visual editor

Tasks:

- Build account forms, navigation, workflow list, template creation, archive view, and empty/loading/error states.
- Integrate React Flow custom nodes/handles/edges and the canonical graph adapters.
- Build inspector forms, input schema and roles editors, and structured rule UI.
- Implement explicit save, revision status, conflicts, bounded undo/redo, and unsaved-navigation handling.
- Render validation issues with graph focus/selection.

Acceptance:

- A user can build the equipment-purchase workflow from a blank draft without editing JSON.
- Save/reload retains positions, IDs, labels, routes, typed operands, and task configs.
- Invalid semantic drafts remain editable and saveable with visible validation issues.
- Deletion and outcome edits do not leave unintended orphan references in the domain payload.
- A save conflict preserves the user's current local work for review/download.

### Phase 7 — Scenarios, execution, and replay

Tasks:

- Build snapshot selection and scenario forms generated from field definitions.
- Add task-outcome sequence controls and optional expectations.
- Implement save → snapshot → run orchestration with loading/error handling.
- Add saved-run detail, trace list, graph highlighting, event inspection, and replay controls.
- Add run history and configured processing-time display.

Acceptance:

- A complete browser journey reproduces small/approved/rejected/stuck scenarios.
- Next/Previous/Play/Pause/Restart change only replay state and never add server runs.
- Historical replay uses its immutable graph, including old labels and positions.
- Multi-visit tasks and runtime stops remain understandable from the trace.
- A business rejection is visibly distinguished from an engine stop or failed expectation.

### Phase 8 — Suites, comparisons, transfers, and reports

Tasks:

- Add selected-scenario suite execution with per-item results and explicit incomplete items.
- Show distinct visited node/edge coverage and unvisited elements.
- Add two-run comparison with first divergence and changed assumptions.
- Add workflow JSON import/export, local-draft conflict export, run report export, and print styles.
- Add the repair-shop template and its expected scenarios.

Acceptance:

- A suite highlights a missing rejection path that an approval-only scenario does not exercise.
- Coverage denominator uses the exact selected snapshot, including unreachable elements with clear labeling.
- Run comparisons reveal changed inputs/options/engine versions before attributing differences to workflow changes.
- Export → import preserves the graph and executable behavior while creating new ownership/database identity.
- Reports include enough context to interpret the saved result without the live editor.

### Phase 9 — Release hardening and deployment preparation

Tasks:

- Complete targeted engine, API, component, and end-to-end checks.
- Audit validation/routing edge cases, authorization scope, cookie behavior, input limits, indexes, and secret handling.
- Test representative bounded large fixtures and document measurements.
- Verify responsive layouts, keyboard access, focus, error messages, print output, and production static serving.
- Add a production Docker build, safe seed command, CI checks, and deployment/runbook docs.
- Provide a short demo script and screenshots produced from the implemented app if documentation needs them.

Acceptance:

- Required release checks pass and unresolved material limitations are documented.
- A clean machine can follow README to start the app with a real MongoDB.
- A production build supports refresh on nested browser routes and keeps unknown `/api` requests as JSON 404s.
- Saved runs survive application restart; archived workflows retain read access to history.
- No required screen relies on canned runtime API responses.
- The final demo demonstrates both a working process and a discovered missing business rule.

## 19. Verification matrix

Prioritize meaningful behavior and failure cases. Avoid snapshot-only tests that merely mirror implementation markup.

### Domain cases

| Area | Required cases |
| --- | --- |
| Types | Numeric strings rejected, false distinct from missing, NaN/Infinity rejected |
| Conditions | Every operator; nested ALL/ANY; missing optional fields; enum mismatch |
| Decisions | One match, no match, fallback, multiple matches, reordered edges |
| Graphs | Missing/multiple starts, missing ends, unreachable nodes, cycles, dangling references |
| Tasks | Single auto outcome; supplied outcome; missing route; missing sequence; exhaustion; repeat visit |
| Bounds | End on final step; next entry over limit; forced computation deadline; trace budget |
| Results | Rejection completion; diagnostic stop; expectation pass/fail; processing-time accumulation |
| Serialization | Round-trip, canonical hashing, unsupported format, unsafe import keys |

### API integration cases

- Real MongoDB tests for unique indexes, revision races, snapshot immutability, run idempotency, and ownership. Do not substitute only mocked repositories for these checks.
- Use a disposable database explicitly designated by `TEST_MONGODB_URI`; test cleanup refuses a URI/database that is not clearly test-only.
- Two-user isolation across every nested resource class.
- CSRF/login/logout/session regeneration and stale-session behavior.
- Malformed IDs, missing records, archived mutation attempts, oversized bodies, and invalid pagination cursors.
- Scenario modified after original run; retried original key still returns original saved run.
- Expected duplicate-key errors mapped correctly; unexpected database errors remain failures.
- Suite partial success, compatibility failures, and timeout-before-next-item behavior.

### Browser journeys

1. Register → instantiate purchase template → create/select scenario → run → inspect trace.
2. Blank workflow → add nodes/edges/rules → save → reload → execute.
3. High amount rejection → remove rejection edge → save/snapshot → strict blocked → diagnostic stopped with node focus.
4. Two tabs editing one workflow → one stale save conflict without silent loss.
5. Snapshot A run → edit draft/scenario → snapshot B run → compare → reopen A unchanged.
6. Export/import → same expected route under same engine and options.
7. Log out → old protected URL and API requests denied.

### Root release scripts

Implement and document:

```bash
npm ci
npm run lint
npm run test:domain
npm run test:server
npm run test:client
npm run build
npm run test:e2e
```

`test:server` and E2E need their documented test MongoDB/session environment. CI must create that environment rather than silently skipping integration coverage. Add root convenience scripts `dev`, `start`, `seed:demo`, and `db:indexes` as needed.

## 20. Local configuration and setup

### Server example environment

```dotenv
NODE_ENV=development
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/flowlab
SESSION_SECRET=replace_with_a_long_random_secret
APP_ORIGIN=http://localhost:5173
TRUST_PROXY_HOPS=0
LOG_LEVEL=info
SIMULATION_MAX_STEPS=500
```

`.env.example` contains placeholders only. Validate secret length at startup; reject the sample placeholder in production. Keep the server environment file out of git.

### Client configuration

Use relative API path `/api/v1`; the Vite development proxy forwards to port 5000. A frontend environment variable is unnecessary for the default same-origin setup. Never expose the MongoDB URI or session secret to the client.

### Developer setup sequence

1. Install the documented Node 24 patch and npm version.
2. Copy environment examples into ignored local files and generate a real session secret.
3. Start local MongoDB with Compose, or provide a reachable development MongoDB URI.
4. Run `npm ci`, create indexes, and start the app.
5. Register a local account. Run the explicit demo-seed command for that owner if desired.

MongoDB may be local or remotely hosted; it must be reachable from the backend. Do not use browser access to determine whether the server can connect. Avoid storing database credentials in client configuration.

### Seed command

- Seed templates from tracked JSON fixtures.
- Require an explicit target user email/ID that already exists; do not create predictable public credentials.
- Demo seeding is idempotent for its named sample workflows and does not delete unrelated user data.
- Refuse production seeding unless an explicit documented environment override is supplied by an authorized operator.
- Seed strict-valid samples and clearly named diagnostic variants with expectations.

## 21. Deployment plan

### Default topology: one application origin

- Build React into static assets.
- Serve `/api/v1` with Express and the React build from the same Node service.
- Use an external persistent MongoDB or a managed persistent deployment; do not rely on a container's ephemeral filesystem for database storage.
- Terminate HTTPS at the platform/reverse proxy, pass correct forwarded headers, and configure proxy trust and Secure cookies accordingly.

This is the reference deployment for reliable session-cookie behavior. A separate frontend host can be added later after its routing and cookie model are designed explicitly.

### Build/start requirements

- Multi-stage Docker build with the tested Node major, `npm ci`, frontend build, and production dependencies.
- The final image must include the shared domain package and frontend build; npm workspace symlinks must resolve in the final filesystem.
- Non-root application user where supported, explicit health endpoint, graceful SIGTERM handling, and bounded shutdown of HTTP/DB resources.
- Register API routes and API 404 handling before the SPA fallback. Use the installed Express major's supported catch-all syntax.
- Root `npm start` starts the production server without the Vite development server.
- Document index creation as a release step; do not depend on uncontrolled production auto-index creation.
- Configure MongoDB network access/TLS and session-store persistence. Keep connection details private.
- Provide backup/restore instructions for workflows, snapshots, scenarios, runs, and sessions as appropriate; verify a restore in a safe environment.

### Release smoke checks

- Register/login over HTTPS and reload without losing session.
- Create/save/snapshot/run and reopen history after a server restart.
- Refresh a nested route directly.
- Verify unowned resource access fails and cookies are Secure/HttpOnly as intended.
- Confirm a missing rejection route produces the same diagnostic explanation as local development.
- Verify readiness becomes unhealthy when the database is unavailable; do not expose connection secrets in the health response.

No specific hosting price, free-tier quota, or platform availability is assumed. Verify the chosen provider's current constraints when deployment is requested.

## 22. Optional roadmap after version 1

### A. Richer analysis

- Compare graph changes directly between snapshots.
- Add scenario generation for selected numeric boundaries, explicitly labeled as suggested test cases.
- Introduce more precise overlapping-rule analysis for a deliberately limited subset of the rule language.
- Add a resumable immutable suite manifest if suites need stronger retry guarantees.

### B. Time and capacity simulation

This is a separate engine model, not an adjustment to version 1's duration sum.

- Model request arrivals, role/resource capacity, task service durations, queues, working calendars, and an event priority queue.
- Define resource acquisition/release and tie-breaking at equal timestamps.
- Make the random seed explicit when using distributions; record all parameters and engine version.
- Separate simulated queue waiting, processing time, and total turnaround.
- Validate against simple hand-calculable fixtures before presenting aggregate percentiles.
- State assumptions beside estimates. Do not call synthetic estimates guaranteed real-world predictions.
- Add worker execution/polling only when measured workloads justify it.

### C. AI assistance

- Convert a natural-language process description into a proposed graph and suggested scenarios.
- Treat output as untrusted draft JSON through the same schema and semantic validator.
- Require user review before replacing a current draft.
- Keep deterministic execution independent of the model.
- Make AI optional, keep API keys server-side, and explain which user content is sent externally.
- Use existing structured engine explanations for results; never let model text replace authoritative branch outcomes.

### D. Collaboration and operational execution

- Design organization membership, resource permissions, and sharing separately from business-role labels.
- Add live approvals/webhooks only with a new security and durable execution design: side-effect idempotency, retries, authorization, audit trails, and failure recovery.
- Do not market the prototype as a BPMN-compliant or production workflow execution platform without implementing and testing those contracts.

## 23. Final definition of done

Version 1 is ready when a new user can:

1. Sign in and create a process from a blank canvas or template.
2. Define typed inputs, task roles/outcomes, and safe routing conditions.
3. Save and reload without losing graph state or silently overwriting another edit.
4. Understand validation issues and navigate to the relevant elements.
5. Snapshot an exact draft revision.
6. Run realistic scenarios against that snapshot and understand every selected branch.
7. Discover a missing rejection route through strict validation and diagnostic execution.
8. Replay, compare, and export historical results after later edits.
9. Share a printable report or workflow JSON without exposing account/session secrets.
10. Run the documented checks and deploy the application using a real persistent MongoDB.

The central demonstration is: **a business rule is missing, FlowLab reveals exactly which scenario exposes it, and the user fixes the design and verifies the new behavior.**

## 24. Official technical references

Consult the documentation matching the installed versions. The following official pages were checked while preparing this plan; most of the product contracts above are deliberate FlowLab design decisions, not features supplied automatically by these libraries.

- [Node.js release support](https://nodejs.org/en/about/previous-releases) — runtime support baseline.
- [Vite getting started](https://vite.dev/guide/) — scaffolding and runtime prerequisites.
- [React Flow quick start](https://reactflow.dev/learn) — current package, stylesheet, canvas sizing, and core integration.
- [Express security practices](https://expressjs.com/en/advanced/best-practice-security/) — production HTTP safeguards.
- [Express session middleware](https://expressjs.com/en/resources/middleware/session/) — session and cookie configuration; persistent store requirement.
- [MongoDB atomicity and transactions](https://www.mongodb.com/docs/manual/core/write-operations-atomicity/) — single-document atomic updates and revision guards.
- [Mongoose schemas](https://mongoosejs.com/docs/guide.html) — schema definitions, embedded data, and persistence configuration.

