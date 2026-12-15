import { fail } from '../middleware/errors.js';

/** Delete an owned workflow and all history; retain the marked parent if cleanup fails. */
export async function deleteWorkflow(repo, workflowId, expectedRevision) {
  const target = await repo.deletionTarget(workflowId);
  if (target.draftRevision !== expectedRevision)
    fail(
      409,
      'REVISION_CONFLICT',
      'This workflow changed. Review its latest revision before deleting.',
      {
        currentRevision: target.draftRevision,
      },
    );
  if (!(await repo.markDeleting(workflowId, expectedRevision)))
    fail(409, 'REVISION_CONFLICT', 'This workflow changed. Reload before deleting.');
  await repo.removeWorkflowRecords(workflowId);
  return { deleted: true };
}
