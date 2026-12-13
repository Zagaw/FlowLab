import { describe, it, expect } from 'vitest';
import {
  purchase,
  purchaseScenarios,
  missingRejection,
  diagnosticScenario,
  repair,
  repairScenarios,
} from '../fixtures/index.js';
import {
  parseDefinition,
  parseScenario,
  parseOptions,
  validateScenario,
  validateWorkflow,
  evaluateCondition,
  simulate,
  hash,
  canonical,
  importWorkflow,
  exportWorkflow,
  coverage,
  compareRuns,
} from '../src/index.js';
const clone = () => structuredClone(purchase);
const run = (d = purchase, s = purchaseScenarios[0], o = {}, b) =>
  simulate({ definition: d, scenario: s, options: o }, b);
describe('safe domain contracts', () => {
  it('parses the exact canonical example and roundtrips', async () => {
    expect(parseDefinition(purchase)).toEqual(purchase);
    expect(importWorkflow(exportWorkflow(purchase))).toEqual(purchase);
    const reordered = Object.fromEntries(Object.entries(purchase).reverse());
    expect(await hash(purchase)).toBe(await hash(reordered));
    const d = clone();
    d.nodes[0].position.x++;
    expect(await hash(d)).not.toBe(await hash(purchase));
    expect(JSON.parse(canonical(purchase))).toEqual(purchase);
  });
  it.each(['format', 'duplicate', 'dangling', 'operator', 'unsafe', 'ast'])(
    'rejects %s',
    (kind) => {
      const d = clone();
      if (kind === 'format') d.formatVersion = 2;
      if (kind === 'duplicate') d.nodes.push(d.nodes[0]);
      if (kind === 'dangling') d.edges[0].target = 'absent';
      if (kind === 'operator') d.edges[1].routing.condition.operator = 'exec';
      if (kind === 'unsafe') d.nodes[0].position.x = Infinity;
      if (kind === 'ast') {
        let c = d.edges[1].routing.condition;
        for (let i = 0; i < 4; i++) c = { kind: 'group', operator: 'all', conditions: [c] };
        d.edges[1].routing.condition = c;
      }
      expect(() => parseDefinition(d)).toThrow();
    },
  );
  it('rejects reserved keys at every boundary and numeric strings', () => {
    expect(() =>
      parseScenario(JSON.parse('{"name":"bad","inputs":{"__proto__":1},"taskOutcomes":{}}')),
    ).toThrow();
    const s = structuredClone(purchaseScenarios[0]);
    s.inputs.amount = '200000';
    expect(() => validateScenario(purchase, parseScenario(s), parseOptions())).toThrow();
    for (const n of [NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      s.inputs.amount = n;
      expect(() => parseScenario(s)).toThrow();
    }
    expect(() => parseOptions({ maxSteps: 501 })).toThrow();
  });
});
describe('rules and validation', () => {
  it.each([
    ['eq', 5, 5, true],
    ['neq', 5, 6, true],
    ['gt', 5, 5, false],
    ['gte', 5, 5, true],
    ['lt', 4, 5, true],
    ['lte', 5, 5, true],
    ['contains', 'Hello', 'ell', true],
    ['startsWith', 'Hello', 'He', true],
    ['eq', false, false, true],
  ])('%s is typed', (operator, actual, value, result) => {
    expect(
      evaluateCondition({ kind: 'predicate', field: 'x', operator, value }, { x: actual }).result,
    ).toBe(result);
  });
  it('distinguishes false, empty and absent; ALL/ANY fully explain children', () => {
    for (const operator of ['eq', 'neq', 'gt', 'contains'])
      expect(
        evaluateCondition({ kind: 'predicate', field: 'x', operator, value: 3 }, {}).result,
      ).toBe(false);
    expect(
      evaluateCondition({ kind: 'predicate', field: 'x', operator: 'exists' }, { x: false }).result,
    ).toBe(true);
    expect(
      evaluateCondition({ kind: 'predicate', field: 'x', operator: 'exists' }, { x: '' }).result,
    ).toBe(true);
    expect(
      evaluateCondition({ kind: 'predicate', field: 'x', operator: 'notExists' }, { x: null })
        .result,
    ).toBe(true);
    const c = {
      kind: 'group',
      operator: 'any',
      conditions: [
        { kind: 'predicate', field: 'x', operator: 'exists' },
        {
          kind: 'group',
          operator: 'all',
          conditions: [{ kind: 'predicate', field: 'y', operator: 'notExists' }],
        },
      ],
    };
    expect(evaluateCondition(c, {}).children).toHaveLength(2);
  });
  it('sorts actionable reports and allows only documented diagnostics', () => {
    const r = validateWorkflow(missingRejection);
    expect(r.canRunStrict).toBe(false);
    expect(r.canRunDiagnostic).toBe(true);
    expect(r.issues.find((i) => i.code === 'MISSING_OUTCOME_ROUTE').nodeId).toBe('manager');
    const d = clone();
    d.nodes.push({ ...d.nodes[0], id: 'second' });
    expect(validateWorkflow(d).canRunDiagnostic).toBe(false);
  });
  it('never resolves ambiguity through edge order or fallback', () => {
    const d = clone();
    d.edges.push({ ...d.edges[1], id: 'other' });
    expect(run(d, purchaseScenarios[1], { mode: 'diagnostic' }).termination.code).toBe(
      'AMBIGUOUS_BRANCH',
    );
    d.edges.reverse();
    expect(run(d, purchaseScenarios[1], { mode: 'diagnostic' }).termination.code).toBe(
      'AMBIGUOUS_BRANCH',
    );
  });
  it('reports no-match and dead ends', () => {
    const d = clone();
    d.edges = d.edges.filter((e) => e.routing.type !== 'fallback');
    expect(run(d).termination.code).toBe('NO_MATCHING_BRANCH');
    d.edges = [];
    expect(run(d, purchaseScenarios[0], { mode: 'diagnostic' }).termination.code).toBe('DEAD_END');
  });
});
describe('simulation', () => {
  it.each(purchaseScenarios.map((s, i) => [s, i]))('reproduces $name', (s, i) => {
    const r = run(purchase, s);
    expect(r.status).toBe('completed');
    expect(r.expectationResult).toBe('passed');
    expect(r.events.map((e) => e.nodeId)).toEqual(
      i === 2
        ? ['start', 'amount-check', 'manager', 'rejected']
        : i === 1
          ? ['start', 'amount-check', 'manager', 'finance', 'approved']
          : ['start', 'amount-check', 'finance', 'approved'],
    );
    expect(r.metrics.configuredProcessingMinutes).toBe(i === 2 ? 30 : i === 1 ? 50 : 20);
    expect(r).toEqual(run(purchase, s));
  });
  it('strict blocks missing rejection; diagnostic commits stopped attempt', () => {
    expect(() => run(missingRejection, diagnosticScenario)).toThrow();
    const r = run(missingRejection, diagnosticScenario, { mode: 'diagnostic' });
    expect(r.termination.code).toBe('MISSING_OUTCOME_ROUTE');
    expect(r.expectationResult).toBe('passed');
    expect(r.events.at(-1).eventStatus).toBe('stopped');
    expect(r.metrics.configuredProcessingMinutes).toBe(30);
  });
  it('counts end on final entry and never invents an over-limit visit', () => {
    expect(run(purchase, purchaseScenarios[0], { maxSteps: 4 }).status).toBe('completed');
    const r = run(purchase, purchaseScenarios[0], { maxSteps: 3 });
    expect(r.termination.code).toBe('STEP_LIMIT_EXCEEDED');
    expect(r.events).toHaveLength(3);
    expect(r.metrics.stepCount).toBe(3);
  });
  it('consumes repeated outcomes and exhausts instead of repeating', () => {
    const d = clone();
    d.edges.find((e) => e.id === 'e-manager-finance').target = 'manager';
    const s = structuredClone(purchaseScenarios[1]);
    s.taskOutcomes.manager = ['approved', 'rejected'];
    const r = run(d, s);
    expect(r.events.filter((e) => e.nodeId === 'manager').map((e) => e.selectedOutcome)).toEqual([
      'approved',
      'rejected',
    ]);
    expect(r.metrics.configuredProcessingMinutes).toBe(60);
    s.taskOutcomes.manager = ['approved'];
    expect(run(d, s).termination.code).toBe('OUTCOME_SEQUENCE_EXHAUSTED');
    delete s.taskOutcomes.manager;
    expect(run(d, s).termination.code).toBe('MISSING_TASK_OUTCOME');
    s.taskOutcomes.manager = Array(10).fill('approved');
    expect(run(d, s, { maxSteps: 10 }).termination.code).toBe('STEP_LIMIT_EXCEEDED');
  });
  it('single-outcome tasks auto repeat, supplied arrays still exhaust', () => {
    const d = clone();
    d.edges.find((e) => e.id === 'e-finance-approved').target = 'finance';
    let r = run(d, purchaseScenarios[0], { mode: 'diagnostic', maxSteps: 7 });
    expect(r.termination.code).toBe('STEP_LIMIT_EXCEEDED');
    expect(r.metrics.configuredProcessingMinutes).toBe(100);
    const s = structuredClone(purchaseScenarios[0]);
    s.taskOutcomes.finance = ['completed'];
    r = run(d, s, { mode: 'diagnostic' });
    expect(r.termination.code).toBe('OUTCOME_SEQUENCE_EXHAUSTED');
    expect(r.metrics.configuredProcessingMinutes).toBe(40);
  });
  it('budgets atomically retain only committed events, including in rule evaluation', () => {
    let clock = 0;
    const r = run(purchase, purchaseScenarios[0], {}, { now: () => clock++, computeMs: 5 });
    expect(r.termination.code).toBe('COMPUTATION_LIMIT_EXCEEDED');
    expect(r.metrics.stepCount).toBe(r.events.length);
    expect(r.metrics.configuredProcessingMinutes).toBe(r.events.at(-1)?.elapsedMinutesAfter ?? 0);
    const t = run(purchase, purchaseScenarios[0], {}, { traceBytes: 8500 });
    expect(t.termination.code).toBe('TRACE_LIMIT_EXCEEDED');
    expect(t.events).toHaveLength(0);
    expect(t.metrics.visitedNodeIds).toEqual([]);
  });
  it('checks compatibility even for unused outcomes', () => {
    const s = structuredClone(purchaseScenarios[0]);
    s.taskOutcomes.fake = ['approved'];
    expect(() => run(purchase, s)).toThrow();
    s.taskOutcomes = { manager: ['rejected'] };
    expect(run(purchase, s).warnings[0].code).toBe('UNUSED_TASK_OUTCOMES');
  });
  it('covers exact snapshot and compares changed assumptions first', () => {
    const a = run(),
      b = run(purchase, purchaseScenarios[2]);
    expect(coverage(purchase, [a, b]).nodes.visited).toHaveLength(6);
    expect(coverage(purchase, [a]).nodes.unvisited).toContain('manager');
    expect(
      compareRuns(
        { ...a, scenarioSnapshot: purchaseScenarios[0], options: {} },
        { ...b, scenarioSnapshot: purchaseScenarios[2], options: {} },
      ).firstDivergence,
    ).toBe(2);
  });
  it.each(repairScenarios)('repair template: $name', (s) => {
    expect(validateWorkflow(repair).canRunStrict).toBe(true);
    expect(run(repair, s).expectationResult).toBe('passed');
  });
});
