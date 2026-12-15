import { Router } from 'express';
import { z } from 'zod';
import {
  parse,
  parseDefinition,
  parseScenario,
  validateWorkflow,
  VALIDATOR_VERSION,
  hash,
  importWorkflow,
  exportWorkflow,
} from '@flowlab/domain';
import { templates, blankDefinition } from '@flowlab/domain/fixtures';
import { Workflow, Version, Scenario, Run } from '../models/index.js';
import { repository } from '../repositories/index.js';
import { ExecutionService, deleteScenario } from '../services/execution.js';
import { deleteWorkflow } from '../services/workflows.js';
import { withWorkflowWriteLock } from '../services/workflow-write-lock.js';
import { fail } from '../middleware/errors.js';
import { page } from '../middleware/pagination.js';
const oid = z.string().regex(/^[a-f\d]{24}$/i);
const revision = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const uuid = z.string().uuid();
export function resourceRoutes(config, simulationLimiter, executionDependencies) {
  const router = Router();
  const writeRoute = (method, path, ...handlers) => {
    const action = handlers.pop();
    router[method](path, ...handlers, (req, res) =>
      withWorkflowWriteLock(req.repo.ownerId, req.params.id, () => action(req, res)),
    );
  };
  router.use(['/workflows', '/templates'], (req, _res, next) => {
    if (!req.session.userId) fail(401, 'AUTH_REQUIRED', 'Please sign in.');
    req.repo = repository(req.session.userId);
    next();
  });
  for (const name of ['id', 'versionId', 'scenarioId', 'runId'])
    router.param(name, (req, _res, next, value) => {
      parse(oid, value);
      next();
    });
  router.get('/templates', (_req, res) =>
    res.ok(
      Object.entries(templates).map(([key, t]) => ({
        key,
        name: t.definition.name,
        description: t.definition.description,
      })),
    ),
  );
  router.post('/templates/:key/instantiate', async (req, res) => {
    const t = templates[req.params.key];
    if (!t || !Object.hasOwn(templates, req.params.key))
      fail(404, 'NOT_FOUND', 'Template unavailable.');
    parse(z.object({}).strict(), req.body ?? {});
    const w = new Workflow({ ownerId: req.repo.ownerId, definition: t.definition });
    await withWorkflowWriteLock(req.repo.ownerId, w._id, async () => {
      await w.save();
      await Scenario.insertMany(
        t.scenarios.map((s) => ({ ...s, ownerId: req.repo.ownerId, workflowId: w._id })),
      );
    });
    res.status(201).ok(w);
  });
  router.post('/workflows/import', async (req, res) => {
    const definition = importWorkflow(req.body);
    res.status(201).ok(await Workflow.create({ ownerId: req.repo.ownerId, definition }));
  });
  router.get('/workflows', async (req, res) => {
    if (req.query.archived !== undefined && !['true', 'false'].includes(req.query.archived))
      fail(400, 'INVALID_QUERY', 'archived must be true or false.');
    res.ok(
      await page(
        Workflow,
        {
          ownerId: req.repo.ownerId,
          archivedAt: req.query.archived === 'true' ? { $ne: null } : null,
        },
        req.query,
        'updatedAt',
        '-definition.nodes -definition.edges -definition.inputFields -definition.roles',
      ),
    );
  });
  router.post('/workflows', async (req, res) => {
    const { definition } = parse(
      z.object({ definition: z.unknown().optional() }).strict(),
      req.body,
    );
    res.status(201).ok(
      await Workflow.create({
        ownerId: req.repo.ownerId,
        definition: parseDefinition(definition ?? blankDefinition()),
      }),
    );
  });
  router.get('/workflows/:id', async (req, res) => res.ok(await req.repo.workflow(req.params.id)));
  writeRoute('delete', '/workflows/:id', async (req, res) => {
    const { expectedRevision } = parse(z.object({ expectedRevision: revision }).strict(), req.body);
    res.ok(await deleteWorkflow(req.repo, req.params.id, expectedRevision));
  });
  const conflict = async (req) => {
    const w = await req.repo.workflow(req.params.id);
    if (w.archivedAt) fail(409, 'WORKFLOW_ARCHIVED', 'Restore the workflow before making changes.');
    fail(409, 'REVISION_CONFLICT', 'A newer draft has been saved. Reload before replacing it.', {
      currentRevision: w.draftRevision,
    });
  };
  writeRoute('put', '/workflows/:id/draft', async (req, res) => {
    const { expectedRevision, definition } = parse(
      z.object({ expectedRevision: revision, definition: z.unknown() }).strict(),
      req.body,
    );
    const d = parseDefinition(definition);
    const w = await Workflow.findOneAndUpdate(
      {
        _id: req.params.id,
        ownerId: req.repo.ownerId,
        archivedAt: null,
        deletingAt: null,
        draftRevision: expectedRevision,
      },
      { $set: { definition: d }, $inc: { draftRevision: 1 } },
      { returnDocument: 'after' },
    ).lean();
    if (!w) await conflict(req);
    res.ok(w);
  });
  writeRoute('post', '/workflows/:id/validate', async (req, res) => {
    const w = await req.repo.workflow(req.params.id);
    const data = parse(z.object({ definition: z.unknown().optional() }).strict(), req.body ?? {});
    res.ok(validateWorkflow(data.definition ?? w.definition));
  });
  writeRoute('post', '/workflows/:id/duplicate', async (req, res) => {
    parse(z.object({}).strict(), req.body ?? {});
    const source = await req.repo.workflow(req.params.id);
    const definition = structuredClone(source.definition);
    definition.name = `${definition.name.slice(0, 110)} (copy)`;
    res.status(201).ok(await Workflow.create({ ownerId: req.repo.ownerId, definition }));
  });
  writeRoute('patch', '/workflows/:id/archive', async (req, res) => {
    const data = parse(
      z.object({ archived: z.boolean(), expectedRevision: revision }).strict(),
      req.body,
    );
    const w = await Workflow.findOneAndUpdate(
      {
        _id: req.params.id,
        ownerId: req.repo.ownerId,
        draftRevision: data.expectedRevision,
        deletingAt: null,
      },
      { $set: { archivedAt: data.archived ? new Date() : null }, $inc: { draftRevision: 1 } },
      { returnDocument: 'after' },
    ).lean();
    if (!w) {
      const current = await req.repo.workflow(req.params.id);
      fail(409, 'REVISION_CONFLICT', 'Archive state has changed.', {
        currentRevision: current.draftRevision,
      });
    }
    res.ok(w);
  });
  writeRoute('post', '/workflows/:id/versions', async (req, res) => {
    const { expectedRevision } = parse(z.object({ expectedRevision: revision }).strict(), req.body);
    const w = await req.repo.active(req.params.id);
    if (w.draftRevision !== expectedRevision)
      fail(409, 'REVISION_CONFLICT', 'Snapshot revision is stale.', {
        currentRevision: w.draftRevision,
      });
    const snapshotHash = await hash(w.definition);
    let version,
      reused = false;
    try {
      version = (
        await Version.create({
          workflowId: w._id,
          ownerId: req.repo.ownerId,
          sourceDraftRevision: expectedRevision,
          definition: w.definition,
          snapshotHash,
          validationReport: validateWorkflow(w.definition),
          validatorVersion: VALIDATOR_VERSION,
        })
      ).toObject();
    } catch (err) {
      if (err.code !== 11000 || !err.keyPattern?.sourceDraftRevision) throw err;
      version = await Version.findOne({
        workflowId: w._id,
        ownerId: req.repo.ownerId,
        sourceDraftRevision: expectedRevision,
      }).lean();
      if (!version || version.snapshotHash !== snapshotHash)
        throw new Error('Snapshot integrity mismatch', { cause: err });
      reused = true;
    }
    res.status(reused ? 200 : 201).ok(version);
  });
  router.get('/workflows/:id/versions', async (req, res) => {
    await req.repo.workflow(req.params.id);
    res.ok(
      await page(
        Version,
        { ownerId: req.repo.ownerId, workflowId: req.params.id },
        req.query,
        'createdAt',
        '-definition',
      ),
    );
  });
  router.get('/workflows/:id/versions/:versionId', async (req, res) => {
    await req.repo.workflow(req.params.id);
    res.ok(await req.repo.version(req.params.id, req.params.versionId));
  });
  router.get('/workflows/:id/versions/:versionId/export', async (req, res) => {
    await req.repo.workflow(req.params.id);
    res.ok(
      exportWorkflow((await req.repo.version(req.params.id, req.params.versionId)).definition),
    );
  });
  router.get('/workflows/:id/scenarios', async (req, res) => {
    await req.repo.workflow(req.params.id);
    res.ok(
      await page(
        Scenario,
        { ownerId: req.repo.ownerId, workflowId: req.params.id },
        req.query,
        'updatedAt',
      ),
    );
  });
  writeRoute('post', '/workflows/:id/scenarios', async (req, res) => {
    await req.repo.active(req.params.id);
    const data = parseScenario(req.body);
    res
      .status(201)
      .ok(await Scenario.create({ ...data, ownerId: req.repo.ownerId, workflowId: req.params.id }));
  });
  router.get('/workflows/:id/scenarios/:scenarioId', async (req, res) => {
    await req.repo.workflow(req.params.id);
    res.ok(await req.repo.scenario(req.params.id, req.params.scenarioId));
  });
  writeRoute('put', '/workflows/:id/scenarios/:scenarioId', async (req, res) => {
    await req.repo.active(req.params.id);
    const { expectedRevision, scenario } = parse(
      z.object({ expectedRevision: revision, scenario: z.unknown() }).strict(),
      req.body,
    );
    const data = parseScenario(scenario);
    const s = await Scenario.findOneAndUpdate(
      {
        _id: req.params.scenarioId,
        ownerId: req.repo.ownerId,
        workflowId: req.params.id,
        revision: expectedRevision,
      },
      { $set: data, $inc: { revision: 1 } },
      { returnDocument: 'after' },
    ).lean();
    if (!s) {
      const current = await req.repo.scenario(req.params.id, req.params.scenarioId);
      fail(409, 'REVISION_CONFLICT', 'Scenario changed. Reload before saving.', {
        currentRevision: current.revision,
      });
    }
    res.ok(s);
  });
  writeRoute('delete', '/workflows/:id/scenarios/:scenarioId', async (req, res) => {
    await deleteScenario(req.repo, req.params.id, req.params.scenarioId);
    res.ok({ deleted: true });
  });
  const runBody = z
    .object({ versionId: oid, scenarioId: oid, options: z.unknown().optional() })
    .strict();
  writeRoute('post', '/workflows/:id/runs', simulationLimiter, async (req, res) => {
    const body = parse(runBody, req.body);
    const key = parse(uuid, req.get('Idempotency-Key'));
    await req.repo.workflow(req.params.id);
    const result = await new ExecutionService(req.repo, config, executionDependencies).execute(
      req.params.id,
      body,
      key,
    );
    res.status(result.reused ? 200 : 201).ok(result.run);
  });
  writeRoute('post', '/workflows/:id/run-suite', simulationLimiter, async (req, res) => {
    const body = parse(
      z
        .object({
          versionId: oid,
          scenarioIds: z
            .array(oid)
            .min(1)
            .max(10)
            .refine((a) => new Set(a).size === a.length),
          options: z.unknown().optional(),
        })
        .strict(),
      req.body,
    );
    const key = parse(uuid, req.get('Idempotency-Key'));
    res.ok(
      await new ExecutionService(req.repo, config, executionDependencies).suite(
        req.params.id,
        body,
        key,
      ),
    );
  });
  router.get('/workflows/:id/runs', async (req, res) => {
    await req.repo.workflow(req.params.id);
    const filter = { ownerId: req.repo.ownerId, workflowId: req.params.id };
    if (req.query.versionId) {
      parse(oid, req.query.versionId);
      await req.repo.version(req.params.id, req.query.versionId);
      filter.versionId = req.query.versionId;
    }
    res.ok(
      await page(
        Run,
        filter,
        req.query,
        'createdAt',
        '-events -scenarioSnapshot.inputs -scenarioSnapshot.taskOutcomes -validationReport -requestPayloadHash -requestIntent',
      ),
    );
  });
  router.get('/workflows/:id/runs/:runId', async (req, res) => {
    await req.repo.workflow(req.params.id);
    res.ok(await req.repo.run(req.params.id, req.params.runId));
  });
  router.get('/workflows/:id/runs/:runId/export', async (req, res) => {
    await req.repo.workflow(req.params.id);
    const run = await req.repo.run(req.params.id, req.params.runId);
    const version = await req.repo.version(req.params.id, run.versionId);
    const {
      ownerId: _owner,
      requestIntent: _intent,
      requestKey: _key,
      requestPayloadHash: _hash,
      ...report
    } = run;
    res.ok({
      kind: 'flowlab.run-report',
      formatVersion: 1,
      exportedAt: new Date().toISOString(),
      definition: version.definition,
      run: report,
    });
  });
  return router;
}
