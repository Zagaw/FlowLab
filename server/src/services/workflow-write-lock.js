const pendingWrites = new Map();

/** Serialize writes for one workflow in the supported single API process. */
export async function withWorkflowWriteLock(ownerId, workflowId, action) {
  const key = `${String(ownerId).toLowerCase()}:${String(workflowId).toLowerCase()}`;
  const previous = pendingWrites.get(key) ?? Promise.resolve();
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  pendingWrites.set(key, gate);
  await previous;
  try {
    return await action();
  } finally {
    release();
    if (pendingWrites.get(key) === gate) pendingWrites.delete(key);
  }
}
