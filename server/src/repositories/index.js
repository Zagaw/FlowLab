import { fail } from '../middleware/errors.js';
import { Workflow, Version, Scenario, Run } from '../models/index.js';
/** Owner and parent scope are constructed here, never accepted from a request body. */
export function repository(ownerId) {
  const required = async (query) => {
    const doc = await query.lean();
    if (!doc) fail(404, 'NOT_FOUND', 'Resource unavailable.');
    return doc;
  };
  const workflow = (id) => required(Workflow.findOne({ _id: id, ownerId }));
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
    version: (w, id) => child(Version, w, id),
    scenario: (w, id) => child(Scenario, w, id),
    run: (w, id) => child(Run, w, id),
  };
}
