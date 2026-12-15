import { describe, it, expect } from 'vitest';
import {
  generationRequestSchema,
  parseGenerationOutput,
  generationSystemPrompt,
  layoutGeneratedDefinition,
} from '../src/generation/index.js';
import { parse, simulate, validateWorkflow } from '../src/index.js';
import { purchase, purchaseScenarios, repair } from '../fixtures/index.js';

const response = (definition = purchase) => ({
  status: 'ready',
  summary: 'Equipment purchase proposal',
  assumptions: [],
  questions: [],
  definition: {
    ...structuredClone(definition),
    nodes: definition.nodes.map(({ position: _position, ...n }) => structuredClone(n)),
  },
});
describe('untrusted workflow proposals', () => {
  it('reuses v1 contracts, lays out a proposal and preserves deterministic outcomes and stable IDs', () => {
    const d = parseGenerationOutput(JSON.stringify(response())).definition;
    expect(d.nodes.map((n) => n.id)).toEqual(purchase.nodes.map((n) => n.id));
    expect(new Set(d.nodes.map((n) => `${n.position.x},${n.position.y}`)).size).toBe(
      d.nodes.length,
    );
    for (const scenario of purchaseScenarios) {
      expect(simulate({ definition: d, scenario }).events).toEqual(
        simulate({ definition: purchase, scenario }).events,
      );
    }
    expect(layoutGeneratedDefinition(d)).toEqual(d);
  });
  it('preserves Myanmar labels and numeric predicate types with strict versus inclusive boundaries', () => {
    const raw = response();
    raw.definition.name = 'ခွင့်လျှောက်လွှာ';
    raw.definition.nodes[1].label = '၃ ရက်ထက် ကျော်ပါသလား';
    raw.definition.edges[1].routing.condition.value = 3;
    const d = parseGenerationOutput(JSON.stringify(raw), { language: 'my' }).definition;
    expect(d.name).toBe(raw.definition.name);
    const base = purchaseScenarios[0];
    expect(
      simulate({ definition: d, scenario: { ...base, inputs: { ...base.inputs, amount: 3 } } })
        .status,
    ).toBe('completed');
    const r = simulate({
      definition: d,
      scenario: {
        ...base,
        inputs: { ...base.inputs, amount: 4 },
        taskOutcomes: { manager: ['rejected'] },
      },
    });
    expect(r.businessOutcome).toBe('rejected');
  });
  it('rejects missing routes, invalid roles, dangling references and extra ownership metadata', () => {
    for (const mutate of [
      (p) => p.definition.edges.pop(),
      (p) => {
        p.definition.nodes.find((n) => n.type === 'task').config.roleId = 'unknown';
      },
      (p) => {
        p.definition.edges[0].target = 'missing';
      },
      (p) => {
        p.definition.ownerId = 'attacker';
      },
      (p) => {
        p.definition.nodes[0].position = { x: 1, y: 2 };
      },
    ]) {
      const p = response();
      mutate(p);
      expect(() => parseGenerationOutput(JSON.stringify(p))).toThrow();
    }
    expect(() => parseGenerationOutput('{"__proto__":{}}')).toThrow('Reserved');
    expect(() => parseGenerationOutput('Here is your workflow {}')).toThrow('JSON');
  });
  it('keeps clarification/unsupported responses separate from usable definitions', () => {
    const p = {
      status: 'needs_clarification',
      summary: 'သတ်မှတ်ချက် လိုအပ်သည်',
      assumptions: [],
      questions: ['ခွင့်ရက် မည်မျှကျော်လျှင် စစ်ဆေးမည်နည်း။'],
      definition: null,
    };
    expect(parseGenerationOutput(JSON.stringify(p)).validationReport).toBeNull();
    expect(() => parseGenerationOutput(JSON.stringify({ ...p, questions: [] }))).toThrow();
    expect(
      parseGenerationOutput(JSON.stringify({ ...p, status: 'unsupported', questions: [] })).status,
    ).toBe('unsupported');
  });
  it('rejects entirely English labels and summary when Myanmar output was requested', () => {
    expect(() => parseGenerationOutput(JSON.stringify(response()), { language: 'my' })).toThrow(
      'Myanmar',
    );
    expect(() =>
      parseGenerationOutput(JSON.stringify(response()), {
        language: 'auto',
        description: 'မြန်မာ လုပ်ငန်းစဉ်',
      }),
    ).toThrow('Myanmar');
  });
  it('lays out revision loops without changing validation or mutating source', () => {
    const original = JSON.stringify(repair),
      d = parseGenerationOutput(JSON.stringify(response(repair))).definition;
    expect(validateWorkflow(d).canRunStrict).toBe(true);
    expect(JSON.stringify(repair)).toBe(original);
    for (const n of d.nodes) expect(Number.isFinite(n.position.x + n.position.y)).toBe(true);
  });
  it('requires external-processing consent, bounded descriptions and answers', () => {
    const r = {
      description: 'An employee submits a request to a manager.',
      language: 'auto',
      consent: true,
    };
    expect(parse(generationRequestSchema, r).answers).toEqual([]);
    for (const change of [
      { consent: false },
      { description: 'short' },
      { description: 'x'.repeat(6001) },
      { language: 'xx' },
      { answers: [{ question: 'Threshold?', answer: '' }] },
    ])
      expect(() => parse(generationRequestSchema, { ...r, ...change })).toThrow();
    expect(generationSystemPrompt()).toContain('Myanmar');
  });
});
