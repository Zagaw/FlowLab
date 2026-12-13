import { it, expect } from 'vitest';
import { largeDefinition } from '../fixtures/large.js';
import { simulate, validateWorkflow, LIMITS } from '../src/index.js';
it('executes a strict-valid 100-node/300-edge fixture', () => {
  const definition = largeDefinition();
  expect(validateWorkflow(definition).canRunStrict).toBe(true);
  const r = simulate({
    definition,
    scenario: { name: 'Large', inputs: { x: 0 }, taskOutcomes: {} },
  });
  expect(r.status).toBe('completed');
  expect(r.events).toHaveLength(100);
  expect(r.metrics.configuredProcessingMinutes).toBe(97);
});
it('never exceeds the serialized result budget on a dense repeating trace', () => {
  const definition = largeDefinition();
  definition.edges.find((e) => e.id === 'chain1').target = 'n1';
  const r = simulate(
    {
      definition,
      scenario: { name: 'Trace bound', inputs: { x: 0 }, taskOutcomes: {} },
      options: { mode: 'diagnostic', maxSteps: 500 },
    },
    { now: () => 0 },
  );
  expect(r.termination.code).toBe('TRACE_LIMIT_EXCEEDED');
  expect(Buffer.byteLength(JSON.stringify(r))).toBeLessThanOrEqual(LIMITS.traceBytes);
  expect(r.metrics.stepCount).toBe(r.events.length);
});
