# Engine semantics 1.0.0

The framework-independent domain source exports safe schemas, graph indexes, workflow validation, structured rule evaluation, canonical JSON/SHA-256, simulation, expectations, distinct coverage and two-run comparison. It imports no React, Express or Mongoose code.

Contract errors reject unsafe graphs, duplicate IDs, dangling endpoints, unknown operators, mismatched operands, reserved keys, nonfinite/unsafe-range numbers, excessive ASTs and unsupported formats. Semantic errors keep drafts editable. Strict mode blocks every validation error; diagnostic mode allows only the Section 9 allowlist. Undefined field/operator semantics never execute.

Each decision evaluates every condition in stable edge-ID order. Exactly one match wins; fallback applies only with no matches. Multiple matches stop with `AMBIGUOUS_BRANCH`. Comparisons are case-sensitive. `exists` means an own non-null property; empty string and false exist. Every non-existence comparison, including `neq`, is false for absent/null optional values. ALL/ANY explanations evaluate all children.

Tasks consume supplied outcome arrays on successive visits. Unprovided single-outcome tasks choose that outcome every visit; supplied arrays still exhaust. Multi-outcome tasks reached without a sequence stop with `MISSING_TASK_OUTCOME`. Processing minutes accrue on every committed attempted task visit, including missing outcome/route failures. A business rejection is a completed business outcome, separately assessed by expectations.

Each node entry is tentative until its event, counters, outcome cursor and minutes commit together. maxSteps counts start, decisions and ends. An end on the final allowed entry succeeds; another required entry stops without inventing an event. A monotonic clock is checked between nodes and within AST evaluation (200 ms default). Incremental UTF-8 event accounting reserves bounded metadata room under the 4 MiB result limit. Deadline/trace interruptions preserve only prior complete entries. Controlled budget dependencies are test-only function parameters; HTTP users cannot disable budgets.

Normal same-input runs have identical deterministic payloads. IDs, timestamps and computation-limit variability are outside that guarantee. Saved replay renders persisted events and its immutable snapshot; replay controls never call execution. Re-execution uses the current engine and creates a new run; historical executable engine bundles are not promised.

Coverage includes distinct nodes/edges from completed and stopped saved runs, against the exact selected snapshot. Unreachable graph elements remain in the denominator and are labeled. Coverage expresses exercised routes, not correctness.
