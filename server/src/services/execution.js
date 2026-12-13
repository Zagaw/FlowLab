import {
  canonical,
  hash,
  parseOptions,
  parseScenario,
  simulate,
  ENGINE_VERSION,
  coverage,
} from '@flowlab/domain';
import { Run, Scenario } from '../models/index.js';
import { fail } from '../middleware/errors.js';
export class ExecutionService {
  constructor(
    repo,
    config,
    { now = () => performance.now(), persist = (payload) => Run.create(payload) } = {},
  ) {
    this.repo = repo;
    this.config = config;
    this.now = now;
    this.persist = persist;
  }
  normalize(options) {
    const o = parseOptions(options);
    if (o.maxSteps > this.config.SIMULATION_MAX_STEPS)
      fail(400, 'STEP_OPTION_LIMIT', 'maxSteps exceeds this server configuration.');
    return o;
  }
  async execute(
    workflowId,
    { versionId, scenarioId, options },
    requestKey,
    { version, scenario } = {},
  ) {
    const r = this.repo;
    options = this.normalize(options);
    const requestIntent = {
      workflowId: String(workflowId),
      versionId: String(versionId),
      scenarioId: String(scenarioId),
      options,
    };
    const reuse = (existing) => {
      if (canonical(existing.requestIntent) !== canonical(requestIntent))
        fail(
          409,
          'IDEMPOTENCY_CONFLICT',
          'This request key was already used with different run intent.',
        );
      return { run: existing, reused: true };
    };
    const existing = await Run.findOne({ ownerId: r.ownerId, requestKey }).lean();
    if (existing) return reuse(existing);
    await r.active(workflowId);
    version ??= await r.version(workflowId, versionId);
    scenario ??= await r.scenario(workflowId, scenarioId);
    const scenarioSnapshot = {
      ...parseScenario({
        name: scenario.name,
        description: scenario.description,
        inputs: scenario.inputs,
        taskOutcomes: scenario.taskOutcomes,
        expectation: scenario.expectation,
      }),
      revision: scenario.revision,
    };
    const requestPayloadHash = await hash({
      requestIntent,
      scenarioSnapshot,
      engineVersion: ENGINE_VERSION,
      snapshotHash: version.snapshotHash,
    });
    const { revision: _revision, ...scenarioPayload } = scenarioSnapshot;
    const result = simulate({ definition: version.definition, scenario: scenarioPayload, options });
    const payload = {
      ownerId: r.ownerId,
      workflowId,
      versionId,
      scenarioId,
      scenarioSnapshot,
      options,
      snapshotHash: version.snapshotHash,
      requestKey,
      requestIntent,
      requestPayloadHash,
      ...result,
      finishedAt: new Date(),
    };
    try {
      const saved = await this.persist(payload);
      return { run: saved.toObject(), reused: false };
    } catch (err) {
      if (err.code === 11000 && err.keyPattern?.requestKey) {
        const winner = await Run.findOne({ ownerId: r.ownerId, requestKey }).lean();
        if (winner) return reuse(winner);
      }
      throw err;
    }
  }
  async suite(workflowId, { versionId, scenarioIds, options }, key) {
    const deadline = this.now() + 2000;
    options = this.normalize(options);
    await this.repo.active(workflowId);
    const version = await this.repo.version(workflowId, versionId);
    const scenarios = await Promise.all(
      scenarioIds.map((id) => this.repo.scenario(workflowId, id)),
    );
    const items = [],
      runs = [];
    for (const scenario of scenarios) {
      if (this.now() >= deadline) {
        items.push({
          scenarioId: scenario._id,
          status: 'not_started',
          message: 'Suite deadline reached; retry with the same suite key.',
        });
        continue;
      }
      try {
        const { run, reused } = await this.execute(
          workflowId,
          { versionId, scenarioId: String(scenario._id), options },
          `${key}:${scenario._id}`,
          { version, scenario },
        );
        runs.push(run);
        items.push({
          scenarioId: scenario._id,
          scenarioRevision: run.scenarioSnapshot.revision,
          status: 'saved',
          runId: run._id,
          result: run.status,
          businessOutcome: run.businessOutcome,
          termination: run.termination,
          expectationResult: run.expectationResult,
          reused,
        });
      } catch (err) {
        items.push({
          scenarioId: scenario._id,
          scenarioRevision: scenario.revision,
          status: 'error',
          error: {
            code: err.code ?? 'INTERNAL_ERROR',
            message: err.status ? err.message : 'Run could not be saved.',
          },
        });
      }
    }
    return {
      items,
      partial: items.some((i) => i.status !== 'saved'),
      coverage: coverage(version.definition, runs),
    };
  }
}
export async function deleteScenario(repo, workflowId, id) {
  await repo.active(workflowId);
  await repo.scenario(workflowId, id);
  await Scenario.deleteOne({ _id: id, ownerId: repo.ownerId, workflowId });
}
