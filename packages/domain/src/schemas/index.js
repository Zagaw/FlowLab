import { z } from 'zod';

export const LIMITS = Object.freeze({
  nodes: 100,
  edges: 300,
  fields: 30,
  roles: 30,
  astDepth: 4,
  astItems: 32,
  maxSteps: 500,
  computeMs: 200,
  traceBytes: 4 * 1024 * 1024,
});
export const ENGINE_VERSION = '1.0.0';
export class DomainError extends Error {
  constructor(code, message, details = null, status = 400) {
    super(message);
    this.code = code;
    this.details = details;
    this.status = status;
  }
}
const reserved = new Set(['__proto__', 'prototype', 'constructor']);
/** Screen before recursive schema parsing, including inputs imported from JSON. */
export function screen(value) {
  const pending = [{ value, depth: 0 }];
  let count = 0;
  while (pending.length) {
    const { value: v, depth } = pending.pop();
    if (++count > 100000 || depth > 32)
      throw new DomainError('CONTRACT_INVALID', 'Payload nesting or size exceeds the safe limit.');
    if (typeof v === 'number' && (!Number.isFinite(v) || Math.abs(v) > Number.MAX_SAFE_INTEGER))
      throw new DomainError(
        'CONTRACT_INVALID',
        'Numbers must be finite and within the safe numeric range.',
      );
    if (v && typeof v === 'object') {
      if (
        !Array.isArray(v) &&
        Object.getPrototypeOf(v) !== Object.prototype &&
        Object.getPrototypeOf(v) !== null
      )
        throw new DomainError('CONTRACT_INVALID', 'Only plain JSON objects are supported.');
      for (const k of Object.keys(v)) {
        if (reserved.has(k))
          throw new DomainError('UNSAFE_KEY', `Reserved object key '${k}' is forbidden.`);
        pending.push({ value: v[k], depth: depth + 1 });
      }
    }
  }
}
const text = z.string().max(120);
const id = z
  .string()
  .min(1)
  .max(120)
  .refine((v) => !reserved.has(v), 'Reserved identifier');
const safeNumber = z.number().finite().min(-Number.MAX_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER);
const scalar = z.union([z.string().max(2000), safeNumber, z.boolean(), z.null()]);
const unique = (a) => new Set(a).size === a.length;
const strings = z.array(text.min(1)).max(10).refine(unique, 'Values must be distinct');
export const operators = Object.freeze({
  number: ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'exists', 'notExists'],
  string: ['eq', 'neq', 'contains', 'startsWith', 'exists', 'notExists'],
  enum: ['eq', 'neq', 'exists', 'notExists'],
  boolean: ['eq', 'neq', 'exists', 'notExists'],
});
export const conditionSchema = z.lazy(() =>
  z.discriminatedUnion('kind', [
    z
      .object({
        kind: z.literal('predicate'),
        field: id,
        operator: z.enum([...new Set(Object.values(operators).flat())]),
        value: scalar.optional(),
      })
      .strict(),
    z
      .object({
        kind: z.literal('group'),
        operator: z.enum(['all', 'any']),
        conditions: z.array(conditionSchema).min(1).max(32),
      })
      .strict(),
  ]),
);
const baseField = {
  key: z
    .string()
    .regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/)
    .refine((v) => !reserved.has(v)),
  label: text.min(1),
  required: z.boolean(),
};
const fieldSchema = z.discriminatedUnion('type', [
  z
    .object({
      ...baseField,
      type: z.literal('number'),
      integer: z.boolean().optional(),
      min: safeNumber.optional(),
      max: safeNumber.optional(),
    })
    .strict(),
  z
    .object({
      ...baseField,
      type: z.literal('string'),
      minLength: z.number().int().min(0).max(2000).optional(),
      maxLength: z.number().int().min(0).max(2000).optional(),
    })
    .strict(),
  z
    .object({
      ...baseField,
      type: z.literal('enum'),
      options: z.array(text.min(1)).min(1).max(50).refine(unique),
    })
    .strict(),
  z.object({ ...baseField, type: z.literal('boolean') }).strict(),
]);
const nodeBase = {
  id,
  label: text.min(1),
  position: z.object({ x: safeNumber, y: safeNumber }).strict(),
};
export const nodeSchema = z.discriminatedUnion('type', [
  z.object({ ...nodeBase, type: z.literal('start'), config: z.object({}).strict() }).strict(),
  z.object({ ...nodeBase, type: z.literal('decision'), config: z.object({}).strict() }).strict(),
  z
    .object({
      ...nodeBase,
      type: z.literal('task'),
      config: z
        .object({
          roleId: text,
          outcomes: strings,
          durationMinutes: z.number().int().min(0).max(1000000),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      ...nodeBase,
      type: z.literal('end'),
      config: z.object({ outcome: text.min(1) }).strict(),
    })
    .strict(),
]);
const routingSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('always') }).strict(),
  z.object({ type: z.literal('fallback') }).strict(),
  z.object({ type: z.literal('outcome'), outcome: text.min(1) }).strict(),
  z.object({ type: z.literal('condition'), condition: conditionSchema }).strict(),
]);
export const definitionSchema = z
  .object({
    formatVersion: z.literal(1),
    name: text.min(1),
    description: z.string().max(2000),
    roles: z.array(z.object({ id, name: text.min(1) }).strict()).max(30),
    inputFields: z.array(fieldSchema).max(30),
    nodes: z.array(nodeSchema).max(100),
    edges: z
      .array(z.object({ id, source: id, target: id, label: text, routing: routingSchema }).strict())
      .max(300),
  })
  .strict();
export const expectationSchema = z
  .object({
    status: z.enum(['completed', 'stopped']).optional(),
    businessOutcome: text.nullable().optional(),
    errorCode: text.nullable().optional(),
  })
  .strict();
export const scenarioSchema = z
  .object({
    name: text.min(1),
    description: z.string().max(2000).default(''),
    inputs: z.record(id, scalar),
    taskOutcomes: z.record(id, z.array(text.min(1)).max(500)),
    expectation: expectationSchema.nullable().optional(),
  })
  .strict();
export const optionsSchema = z
  .object({
    mode: z.enum(['strict', 'diagnostic']).default('strict'),
    maxSteps: z.number().int().min(1).max(500).default(200),
  })
  .strict();
export const issueSchema = z.object({
  code: id,
  severity: z.enum(['error', 'warning']),
  message: z.string(),
  nodeId: id.nullable(),
  edgeId: id.nullable(),
  path: z.string(),
  diagnosticRunnable: z.boolean(),
  suggestion: z.string(),
});
export const reportSchema = z.object({
  issues: z.array(issueSchema),
  errorCount: z.number().int(),
  warningCount: z.number().int(),
  canRunStrict: z.boolean(),
  canRunDiagnostic: z.boolean(),
});
/** Parse JSON contracts without coercion. DomainError is safe to expose to clients. */
export function parse(schema, value) {
  screen(value);
  const result = schema.safeParse(value);
  if (!result.success)
    throw new DomainError(
      'CONTRACT_INVALID',
      'Payload does not match the FlowLab contract.',
      result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  return result.data;
}
/** @returns {object} A contract-safe graph; semantic issues are handled separately. */
export function parseDefinition(value) {
  const d = parse(definitionSchema, value);
  for (const [items, key] of [
    [d.nodes, 'id'],
    [d.edges, 'id'],
    [d.roles, 'id'],
    [d.inputFields, 'key'],
  ])
    if (!unique(items.map((x) => x[key])))
      throw new DomainError('DUPLICATE_ID', `Duplicate ${key} in graph namespace.`);
  const nodes = new Set(d.nodes.map((n) => n.id));
  const fields = new Map(d.inputFields.map((f) => [f.key, f]));
  for (const f of d.inputFields)
    if (
      (f.min !== undefined && f.max !== undefined && f.min > f.max) ||
      (f.minLength !== undefined && f.maxLength !== undefined && f.minLength > f.maxLength)
    )
      throw new DomainError('CONTRACT_INVALID', 'Field minimum exceeds maximum.');
  for (const e of d.edges) {
    if (!nodes.has(e.source) || !nodes.has(e.target))
      throw new DomainError('DANGLING_EDGE', `Edge '${e.id}' has a missing endpoint.`);
    if (e.routing.type !== 'condition') continue;
    const pending = [{ c: e.routing.condition, depth: 1 }];
    let items = 0;
    while (pending.length) {
      const { c, depth } = pending.pop();
      if (++items > 32 || depth > 4)
        throw new DomainError('AST_LIMIT', 'Conditions allow depth 4 and 32 items per edge.');
      if (c.kind === 'group') pending.push(...c.conditions.map((c) => ({ c, depth: depth + 1 })));
      else {
        const existence = ['exists', 'notExists'].includes(c.operator);
        if (existence ? Object.hasOwn(c, 'value') : !Object.hasOwn(c, 'value') || c.value === null)
          throw new DomainError(
            'INVALID_OPERAND',
            'Existence operators have no operand; other predicates require one.',
          );
        const f = fields.get(c.field);
        if (f && !existence && typeof c.value !== (f.type === 'enum' ? 'string' : f.type))
          throw new DomainError('INVALID_OPERAND', `Operand for '${c.field}' must be ${f.type}.`);
      }
    }
  }
  return d;
}
export const parseScenario = (v) => parse(scenarioSchema, v);
export const parseOptions = (v = {}) => parse(optionsSchema, v);
/** Validate a safe scenario against one immutable graph and normalized options. */
export function validateScenario(d, s, options) {
  const issues = [];
  const add = (path, message) => issues.push({ path, message });
  const fields = new Map(d.inputFields.map((f) => [f.key, f]));
  for (const key of Object.keys(s.inputs))
    if (!fields.has(key)) add(`inputs.${key}`, 'Undeclared input field.');
  for (const f of d.inputFields) {
    const v = s.inputs[f.key];
    if (v === undefined || v === null) {
      if (f.required) add(`inputs.${f.key}`, 'Required input is missing.');
      continue;
    }
    if (typeof v !== (f.type === 'enum' ? 'string' : f.type)) {
      add(`inputs.${f.key}`, `Expected ${f.type}.`);
      continue;
    }
    if (
      f.type === 'number' &&
      ((f.integer && !Number.isSafeInteger(v)) ||
        (f.min !== undefined && v < f.min) ||
        (f.max !== undefined && v > f.max))
    )
      add(`inputs.${f.key}`, 'Number violates integer or range constraint.');
    if (f.type === 'string' && (v.length < (f.minLength ?? 0) || v.length > (f.maxLength ?? 2000)))
      add(`inputs.${f.key}`, 'Text length is outside its bounds.');
    if (f.type === 'enum' && !f.options.includes(v))
      add(`inputs.${f.key}`, 'Value is not a declared enum option.');
  }
  for (const [key, seq] of Object.entries(s.taskOutcomes)) {
    const n = d.nodes.find((n) => n.id === key && n.type === 'task');
    if (!n) add(`taskOutcomes.${key}`, 'Unknown task ID.');
    else if (seq.some((v) => !n.config.outcomes.includes(v)))
      add(`taskOutcomes.${key}`, 'Sequence contains an undeclared outcome.');
    if (seq.length > options.maxSteps) add(`taskOutcomes.${key}`, 'Sequence exceeds maxSteps.');
  }
  if (issues.length)
    throw new DomainError(
      'SCENARIO_INCOMPATIBLE',
      'Scenario is incompatible with the selected snapshot.',
      issues,
      422,
    );
  return s;
}
