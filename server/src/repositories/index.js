import { fail } from '../middleware/errors.js';
import { Workflow, Version, Scenario, Run } from '../models/index.js';
/** Owner and parent scope are constructed here, never accepted from a request body. */
export function repository(ownerId) {
  const required = async (query) => {
    const doc = await query.lean();
    if (!doc) fail(404, 'NOT_FOUND', 'Resource unavailable.');
    return doc;
  };
  const deletionTarget = (id) => required(Workflow.findOne({ _id: id, ownerId }));
  const workflow = async (id) => {
    const w = await deletionTarget(id);
    if (w.deletingAt)
      fail(
        409,
        'WORKFLOW_DELETING',
        'Deletion is incomplete. Retry permanent deletion from the workflow list.',
      );
    return w;
  };
  const active = async (id) => {
    const w = await workflow(id);
    if (w.archivedAt) fail(409, 'WORKFLOW_ARCHIVED', 'Restore the workflow before making changes.');
    return w;
  };
  const child = (Model, workflowId, id) =>
    required(Model.findOne({ _id: id, workflowId, ownerId }));
  return {
    ownerId,
    workflow,
    active,
    deletionTarget,
    markDeleting: (id, expectedRevision) =>
      Workflow.findOneAndUpdate(
        { _id: id, ownerId, draftRevision: expectedRevision },
        { $set: { deletingAt: new Date() } },
        { returnDocument: 'after' },
      ).lean(),
    removeWorkflowRecords: async (workflowId) => {
      const scope = { ownerId, workflowId };
      await Run.deleteMany(scope);
      await Scenario.deleteMany(scope);
      await Version.deleteMany(scope);
      const result = await Workflow.deleteOne({
        _id: workflowId,
        ownerId,
        deletingAt: { $ne: null },
      });
      if (result.deletedCount !== 1) throw new Error('Workflow deletion did not complete.');
    },
    version: (w, id) => child(Version, w, id),
    scenario: (w, id) => child(Scenario, w, id),
    run: (w, id) => child(Run, w, id),
  };
}
