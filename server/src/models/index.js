import mongoose from 'mongoose';
const { Schema } = mongoose;
const embedded = (shape) => new Schema(shape, { _id: false, strict: 'throw', minimize: false });
const role = embedded({ id: String, name: String });
const field = embedded({
  key: String,
  label: String,
  type: String,
  required: Boolean,
  integer: Boolean,
  min: Number,
  max: Number,
  minLength: Number,
  maxLength: Number,
  options: { type: [String], default: undefined },
});
const node = embedded({
  id: String,
  type: String,
  label: String,
  position: embedded({ x: Number, y: Number }),
  config: embedded({
    roleId: String,
    outcomes: { type: [String], default: undefined },
    durationMinutes: Number,
    outcome: String,
  }),
});
// AST is explicitly contract-parsed before persistence; Mixed retains the bounded recursive shape.
const edge = embedded({
  id: String,
  source: String,
  target: String,
  label: String,
  routing: embedded({ type: String, outcome: String, condition: Schema.Types.Mixed }),
});
const definition = embedded({
  formatVersion: Number,
  name: String,
  description: String,
  roles: [role],
  inputFields: [field],
  nodes: [node],
  edges: [edge],
});
const ownerId = { type: Schema.Types.ObjectId, required: true, index: false };
const options = embedded({ mode: String, maxSteps: Number });
const scenarioFields = {
  name: String,
  description: String,
  inputs: Schema.Types.Mixed,
  taskOutcomes: Schema.Types.Mixed,
  expectation: Schema.Types.Mixed,
};
const model = (name, shape, indexes = [], immutable = false) => {
  const schema = new Schema(shape, {
    timestamps: immutable ? { createdAt: true, updatedAt: false } : true,
    strict: 'throw',
    autoIndex: false,
    minimize: false,
  });
  indexes.forEach(([keys, opts]) => schema.index(keys, opts));
  return mongoose.model(name, schema);
};
export const User = model(
  'User',
  {
    name: String,
    email: { type: String, required: true },
    passwordHash: { type: String, required: true, select: false },
  },
  [[{ email: 1 }, { unique: true }]],
);
export const Workflow = model(
  'Workflow',
  {
    ownerId,
    definition,
    draftRevision: { type: Number, default: 1 },
    archivedAt: { type: Date, default: null },
    deletingAt: { type: Date, default: null },
    seedKey: String,
  },
  [
    [{ ownerId: 1, archivedAt: 1, updatedAt: -1, _id: -1 }, {}],
    [
      { ownerId: 1, seedKey: 1 },
      { unique: true, partialFilterExpression: { seedKey: { $type: 'string' } } },
    ],
  ],
);
export const Version = model(
  'WorkflowVersion',
  {
    ownerId,
    workflowId: { type: Schema.Types.ObjectId, required: true },
    sourceDraftRevision: Number,
    definition,
    snapshotHash: String,
    validationReport: Schema.Types.Mixed,
    validatorVersion: String,
  },
  [
    [{ workflowId: 1, sourceDraftRevision: 1 }, { unique: true }],
    [{ ownerId: 1, workflowId: 1, createdAt: -1, _id: -1 }, {}],
  ],
  true,
);
export const Scenario = model(
  'Scenario',
  {
    ownerId,
    workflowId: { type: Schema.Types.ObjectId, required: true },
    ...scenarioFields,
    revision: { type: Number, default: 1 },
  },
  [[{ ownerId: 1, workflowId: 1, updatedAt: -1, _id: -1 }, {}]],
);
export const Run = model(
  'SimulationRun',
  {
    ownerId,
    workflowId: Schema.Types.ObjectId,
    versionId: Schema.Types.ObjectId,
    scenarioId: Schema.Types.ObjectId,
    scenarioSnapshot: embedded({ ...scenarioFields, revision: Number }),
    options,
    snapshotHash: String,
    engineVersion: String,
    validationReport: Schema.Types.Mixed,
    status: String,
    businessOutcome: { type: String, default: null },
    termination: Schema.Types.Mixed,
    events: [Schema.Types.Mixed],
    metrics: Schema.Types.Mixed,
    warnings: [Schema.Types.Mixed],
    expectationResult: String,
    finishedAt: Date,
    requestKey: String,
    requestPayloadHash: String,
    requestIntent: Schema.Types.Mixed,
  },
  [
    [{ ownerId: 1, workflowId: 1, createdAt: -1, _id: -1 }, {}],
    [{ ownerId: 1, versionId: 1, createdAt: -1 }, {}],
    [{ ownerId: 1, requestKey: 1 }, { unique: true }],
  ],
  true,
);
// Provider-attempt counters only; no prompts, answers or generated user content.
export const AiUsage = model(
  'AiUsage',
  {
    key: { type: String, required: true },
    count: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
  },
  [
    [{ key: 1 }, { unique: true }],
    [{ expiresAt: 1 }, { expireAfterSeconds: 0 }],
  ],
);
export const models = [User, Workflow, Version, Scenario, Run, AiUsage];
export async function createIndexes() {
  for (const m of models) await m.createIndexes();
}
