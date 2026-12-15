import { test, expect } from '@playwright/test';
async function register(page) {
  await page.goto('/register');
  await page.getByLabel('Name', { exact: true }).fill('FlowLab Tester');
  await page.getByLabel('Email address').fill(`e2e-${crypto.randomUUID()}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill('e2e-password-at-least-12');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Workflows', exact: true })).toBeVisible();
}
async function json(page, path, method = 'GET', body, key) {
  return page.evaluate(
    async ({ path, method, body, key }) => {
      const token =
        method === 'GET' ? null : (await (await fetch('/api/v1/auth/csrf')).json()).data.csrfToken;
      const r = await fetch(`/api/v1${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'X-CSRF-Token': token } : {}),
          ...(key ? { 'Idempotency-Key': key } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: r.status, ...(await r.json()) };
    },
    { path, method, body, key },
  );
}
async function template(page) {
  await register(page);
  await page.getByRole('button', { name: /Equipment purchase/ }).click();
  await expect(page).toHaveURL(/\/edit$/);
  return page.url().match(/workflows\/([^/]+)/)[1];
}
async function snapshot(page) {
  await page.getByRole('button', { name: 'Create snapshot', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Snapshot Revision' })).toBeVisible();
}

async function expectCanvasVisible(page, count) {
  const nodes = page.locator('.react-flow__node');
  await expect(nodes).toHaveCount(count);
  for (let i = 0; i < count; i++) await expect(nodes.nth(i)).toBeVisible();
}

test('canvas remains visible after repeated saves and node edits without refreshing', async ({
  page,
}) => {
  const id = await template(page);
  await expectCanvasVisible(page, 6);
  await expect(page.locator('.react-flow__edge')).toHaveCount(6);
  // Record even transient hiding of already measured nodes; a later refresh/re-measure
  // must not conceal the save-time regression from an auto-waiting visibility assertion.
  await page.evaluate(() => {
    const ids = new Set(
      [...document.querySelectorAll('.react-flow__node')].map((n) => n.dataset.id),
    );
    window.hiddenCanvasNodes = new Set();
    new MutationObserver((records) => {
      for (const r of records)
        if (
          r.target.matches('.react-flow__node') &&
          ids.has(r.target.dataset.id) &&
          (r.target.style.visibility === 'hidden' || r.oldValue?.includes('visibility: hidden'))
        )
          window.hiddenCanvasNodes.add(r.target.dataset.id);
    }).observe(document.querySelector('.react-flow__nodes'), {
      attributes: true,
      attributeFilter: ['style'],
      attributeOldValue: true,
      subtree: true,
    });
  });
  await page.getByRole('button', { name: 'Zoom Out', exact: true }).click();
  const viewport = page.locator('.react-flow__viewport');
  for (let i = 0; i < 3; i++) {
    await page.getByLabel('Workflow name').fill(`Canvas save regression ${i}`);
    const transform = await viewport.getAttribute('style');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.locator('.save-state')).toHaveText(`Saved revision ${i + 2}`);
    await expectCanvasVisible(page, 6);
    await expect(page.locator('.react-flow__edge')).toHaveCount(6);
    expect(await viewport.getAttribute('style')).toBe(transform);
    expect(await page.evaluate(() => [...window.hiddenCanvasNodes])).toEqual([]);
  }
  await page.getByRole('button', { name: 'Validate', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Validation:' })).toBeVisible();
  await expectCanvasVisible(page, 6);
  await snapshot(page);
  await expectCanvasVisible(page, 6);
  await page.getByRole('button', { name: '+ task', exact: true }).click();
  await expectCanvasVisible(page, 7);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.save-state')).toHaveText('Saved revision 5');
  await expectCanvasVisible(page, 7);
  await expect(page.locator('.react-flow__edge')).toHaveCount(6);
  const saved = (await json(page, `/workflows/${id}`)).data;
  expect(saved.definition.nodes).toHaveLength(7);
  for (const node of saved.definition.nodes)
    for (const key of ['measured', 'width', 'height', 'selected', 'dragging', 'data'])
      expect(node).not.toHaveProperty(key);
  await page.reload();
  await expectCanvasVisible(page, 7);
});
test('canonical small, approved and rejected journeys; saved replay and print', async ({
  page,
}) => {
  const id = await template(page);
  await snapshot(page);
  await page.getByLabel('Scenario', { exact: true }).selectOption({ label: 'Small purchase' });
  await page.getByRole('button', { name: 'Run current design', exact: true }).click();
  await expect(page.locator('.result')).toHaveText('Completed — approved');
  await expectCanvasVisible(page, 6);
  const before = (await json(page, `/workflows/${id}/runs`)).data.items.length;
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Event 2 of 4')).toBeVisible();
  await expectCanvasVisible(page, 6);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('button', { name: 'Previous', exact: true }).click();
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  expect((await json(page, `/workflows/${id}/runs`)).data.items.length).toBe(before);
  await page.screenshot({ path: 'test-results/purchase-replay.png', fullPage: true });
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByText('Snapshot SHA-256:')).toBeVisible();
  await page.emulateMedia({ media: 'screen' });
  for (const [name, outcome] of [
    ['Above limit approved', 'approved'],
    ['Above limit rejected', 'rejected'],
  ]) {
    await page.goto(`/workflows/${id}/scenarios`);
    await page
      .locator('article')
      .filter({ has: page.getByText(name, { exact: true }) })
      .getByRole('button', { name: 'Run scenario', exact: true })
      .click();
    await expect(page.locator('.result')).toHaveText(`Completed — ${outcome}`);
    await expect(page.getByText('passed', { exact: true })).toBeVisible();
  }
});
test('missing rejection discovered in strict and diagnostic modes', async ({ page }) => {
  const id = await template(page);
  await page.getByText('Accessible node & connection list').click();
  await page
    .getByRole('button', { name: 'Rejected · Manager review → Rejected', exact: true })
    .click();
  await page.getByRole('button', { name: 'Delete edge', exact: true }).click();
  await page
    .getByLabel('Scenario', { exact: true })
    .selectOption({ label: 'Above limit rejected' });
  await page.getByRole('button', { name: 'Run current design', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('WORKFLOW_BLOCKED');
  await page.getByLabel('Mode', { exact: true }).selectOption('diagnostic');
  await page.getByRole('button', { name: 'Run current design', exact: true }).click();
  await expect(page.locator('.result')).toHaveText('Stopped — MISSING_OUTCOME_ROUTE');
  await expect(page.locator('.trace-event').last()).toContainText('Manager review');
  expect((await json(page, `/workflows/${id}/runs`)).data.items).toHaveLength(1);
});
test('two tabs preserve a stale local draft and offer a concrete download', async ({
  page,
  context,
}) => {
  const id = await template(page);
  const second = await context.newPage();
  await second.goto(`/workflows/${id}/edit`);
  await expect(second.getByLabel('Workflow name')).toHaveValue('Equipment purchase');
  await page.getByLabel('Workflow name').fill('First tab');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.save-state')).toContainText('Saved revision 2');
  await second.getByLabel('Workflow name').fill('Second tab local copy');
  await second.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(second.getByRole('alert')).toContainText('REVISION_CONFLICT');
  await expect(second.getByLabel('Workflow name')).toHaveValue('Second tab local copy');
  const download = second.waitForEvent('download');
  await second.getByRole('button', { name: 'Download local copy', exact: true }).click();
  expect((await download).suggestedFilename()).toBe('flowlab-local-draft.json');
  await second.close();
});
test('snapshot/scenario edits leave history immutable; compare, transfer and logout', async ({
  page,
}) => {
  const id = await template(page);
  await snapshot(page);
  const versions = (await json(page, `/workflows/${id}/versions`)).data.items;
  const scenarios = (await json(page, `/workflows/${id}/scenarios`)).data.items;
  const s = scenarios.find((s) => s.name === 'Above limit rejected');
  const first = (
    await json(
      page,
      `/workflows/${id}/runs`,
      'POST',
      { versionId: versions[0]._id, scenarioId: s._id },
      crypto.randomUUID(),
    )
  ).data;
  await page.getByLabel('Workflow name').fill('Changed purchase label');
  await snapshot(page);
  const latest = (await json(page, `/workflows/${id}/versions`)).data.items[0];
  const scenario = {
    name: s.name,
    description: s.description,
    inputs: s.inputs,
    taskOutcomes: { manager: ['approved'] },
    expectation: { status: 'completed', businessOutcome: 'approved' },
  };
  await json(page, `/workflows/${id}/scenarios/${s._id}`, 'PUT', {
    expectedRevision: s.revision,
    scenario,
  });
  const second = (
    await json(
      page,
      `/workflows/${id}/runs`,
      'POST',
      { versionId: latest._id, scenarioId: s._id },
      crypto.randomUUID(),
    )
  ).data;
  await page.goto(`/workflows/${id}/compare?left=${first._id}&right=${second._id}`);
  await expect(page.getByText('scenarioSnapshot', { exact: true })).toBeVisible();
  await expect(page.getByText(/First route divergence: event/)).toBeVisible();
  await page.goto(`/workflows/${id}/runs/${first._id}`);
  await expect(page.locator('.result')).toHaveText('Completed — rejected');
  const exported = (await json(page, `/workflows/${id}/versions/${versions[0]._id}/export`)).data;
  const imported = (await json(page, '/workflows/import', 'POST', exported)).data;
  expect(imported.definition.name).toBe('Equipment purchase');
  const iv = (
    await json(page, `/workflows/${imported._id}/versions`, 'POST', { expectedRevision: 1 })
  ).data;
  const is = (
    await json(page, `/workflows/${imported._id}/scenarios`, 'POST', {
      name: s.name,
      description: s.description,
      inputs: s.inputs,
      taskOutcomes: s.taskOutcomes,
      expectation: s.expectation,
    })
  ).data;
  const ir = (
    await json(
      page,
      `/workflows/${imported._id}/runs`,
      'POST',
      { versionId: iv._id, scenarioId: is._id },
      crypto.randomUUID(),
    )
  ).data;
  expect(ir.events).toEqual(first.events);
  await page.getByRole('button', { name: 'Log out', exact: true }).click();
  await expect(page).toHaveURL('/login');
  await page.goto(`/workflows/${id}/runs/${first._id}`);
  await expect(page).toHaveURL('/login');
  expect((await json(page, `/workflows/${id}/runs`)).status).toBe(401);
});
test('blank canvas builds and reloads an executable process without JSON editing', async ({
  page,
}) => {
  test.setTimeout(120000);
  await register(page);
  await page.getByRole('button', { name: '+ Blank workflow', exact: true }).click();
  await page.getByRole('button', { name: 'Inputs & roles' }).click();
  await page.getByLabel('New role name').fill('Finance');
  await page.getByRole('button', { name: 'Add role', exact: true }).click();
  await page.getByRole('button', { name: 'Add input field', exact: true }).click();
  await page.getByLabel('Field key', { exact: true }).fill('amount');
  await page.getByLabel('Field label', { exact: true }).fill('Amount');
  await page.getByLabel('Type', { exact: true }).selectOption('number');
  await page.getByRole('button', { name: 'Apply field', exact: true }).click();
  for (const [type, label] of [
    ['start', 'Request submitted'],
    ['task', 'Finance processing'],
    ['end', 'Approved'],
  ]) {
    await page.getByRole('button', { name: `+ ${type}`, exact: true }).click();
    await page.getByLabel('Node label', { exact: true }).fill(label);
    if (type === 'task')
      await page.getByLabel('Business role', { exact: true }).selectOption({ label: 'Finance' });
    if (type === 'end') await page.getByLabel('Business outcome', { exact: true }).fill('approved');
    await page.getByRole('button', { name: 'Apply node', exact: true }).click();
  }
  await page.getByText('Accessible node & connection list').click();
  for (const [from, to] of [
    ['Request submitted', 'Finance processing'],
    ['Finance processing', 'Approved'],
  ]) {
    await page.getByLabel('Connect from', { exact: true }).selectOption({ label: from });
    await page.getByLabel('Connect to', { exact: true }).selectOption({ label: to });
    await page.getByRole('button', { name: 'Add connection', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.save-state')).toContainText('Saved revision 2');
  await page.reload();
  await expect(page.getByLabel('Workflow name')).toHaveValue('Untitled process');
  await snapshot(page);
  await page.getByRole('link', { name: 'Scenarios', exact: true }).click();
  await page.getByRole('button', { name: 'New scenario', exact: true }).click();
  await page.getByLabel('Scenario name', { exact: true }).fill('Blank design sample');
  await page.getByLabel('Amount', { exact: true }).fill('42');
  await page.getByRole('button', { name: 'Save scenario', exact: true }).click();
  await page.getByRole('button', { name: 'Run scenario', exact: true }).click();
  await expect(page.locator('.result')).toHaveText('Completed — approved');
});
test('mobile review remains usable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await template(page);
  await expect(
    page.getByRole('heading', { name: 'Equipment purchase', exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
  ).toBe(true);
  await page.screenshot({ path: 'test-results/mobile-editor.png', fullPage: true });
});

test('full equipment purchase can be authored using structured controls', async ({ page }) => {
  test.setTimeout(120000);
  await register(page);
  await page.getByRole('button', { name: '+ Blank workflow', exact: true }).click();
  await page.getByRole('button', { name: 'Inputs & roles' }).click();
  for (const role of ['Manager', 'Finance']) {
    await page.getByLabel('New role name').fill(role);
    await page.getByRole('button', { name: 'Add role', exact: true }).click();
  }
  for (const [key, label, type] of [
    ['amount', 'Amount (MMK)', 'number'],
    ['department', 'Department', 'enum'],
    ['requestTitle', 'Request title', 'string'],
  ]) {
    await page.getByRole('button', { name: 'Add input field', exact: true }).click();
    await page.getByLabel('Field key', { exact: true }).fill(key);
    await page.getByLabel('Field label', { exact: true }).fill(label);
    await page.getByLabel('Type', { exact: true }).selectOption(type);
    if (type === 'number') {
      await page.getByLabel('Integer', { exact: true }).check();
      await page.getByLabel('min', { exact: true }).fill('0');
      await page.getByLabel('max', { exact: true }).fill('1000000000000');
    }
    if (type === 'enum')
      await page.getByLabel('Options, separated by commas').fill('development, operations, sales');
    if (type === 'string') await page.getByLabel('minLength', { exact: true }).fill('1');
    await page.getByRole('button', { name: 'Apply field', exact: true }).click();
  }
  for (const [type, label, role, outcome] of [
    ['start', 'Request submitted'],
    ['decision', 'Above manager limit?'],
    ['task', 'Manager review', 'Manager'],
    ['task', 'Finance processing', 'Finance'],
    ['end', 'Approved', null, 'approved'],
    ['end', 'Rejected', null, 'rejected'],
  ]) {
    await page.getByRole('button', { name: `+ ${type}`, exact: true }).click();
    await page.getByLabel('Node label', { exact: true }).fill(label);
    if (type === 'task') {
      await page.getByLabel('Business role', { exact: true }).selectOption({ label: role });
      await page
        .getByLabel('Duration (minutes)', { exact: true })
        .fill(role === 'Manager' ? '30' : '20');
      if (role === 'Manager') {
        await page.getByLabel('Outcome 1', { exact: true }).fill('approved');
        await page.getByRole('button', { name: 'Add outcome', exact: true }).click();
        await page.getByLabel('Outcome 2', { exact: true }).fill('rejected');
      }
    }
    if (type === 'end') await page.getByLabel('Business outcome', { exact: true }).fill(outcome);
    await page.getByRole('button', { name: 'Apply node', exact: true }).click();
  }
  await page.getByText('Accessible node & connection list').click();
  for (const [from, to, route] of [
    ['Request submitted', 'Above manager limit?'],
    ['Above manager limit?', 'Manager review', 'condition'],
    ['Above manager limit?', 'Finance processing', 'fallback'],
    ['Manager review', 'Finance processing'],
    ['Manager review', 'Rejected', 'rejected'],
    ['Finance processing', 'Approved'],
  ]) {
    await page.getByLabel('Connect from', { exact: true }).selectOption({ label: from });
    await page.getByLabel('Connect to', { exact: true }).selectOption({ label: to });
    await page.getByRole('button', { name: 'Add connection', exact: true }).click();
    if (route === 'condition') {
      await page.getByLabel('Operator', { exact: true }).selectOption('gt');
      await page.getByLabel('Operand', { exact: true }).fill('500000');
    }
    if (route === 'fallback')
      await page.getByLabel('Routing', { exact: true }).selectOption('fallback');
    if (route === 'rejected')
      await page.getByLabel('Task outcome', { exact: true }).selectOption('rejected');
    await page.getByRole('button', { name: 'Apply connection', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.save-state')).toContainText('Saved revision 2');
  await page.reload();
  await snapshot(page);
  await page.getByRole('link', { name: 'Scenarios', exact: true }).click();
  await page.getByRole('button', { name: 'New scenario', exact: true }).click();
  await page.getByLabel('Scenario name', { exact: true }).fill('Authored rejection');
  await page.getByLabel('Amount (MMK)', { exact: true }).fill('1200000');
  await page.getByLabel('Department', { exact: true }).selectOption('development');
  await page.getByLabel('Request title', { exact: true }).fill('Laptop purchase');
  const manager = page.getByRole('group', { name: 'Manager review', exact: true });
  await manager.getByRole('checkbox', { name: 'Supply ordered sequence' }).check();
  await manager.getByRole('button', { name: 'Add visit outcome' }).click();
  await page.getByLabel('Manager review visit 1').selectOption('rejected');
  await page.getByRole('button', { name: 'Save scenario', exact: true }).click();
  await page.getByRole('button', { name: 'Run scenario', exact: true }).click();
  await expect(page.locator('.result')).toHaveText('Completed — rejected');
  await expect(page.getByText('30 minutes', { exact: true })).toBeVisible();
});

test('suite UI reports exact-snapshot coverage', async ({ page }) => {
  const id = await template(page);
  await snapshot(page);
  await page.goto(`/workflows/${id}/scenarios`);
  await page.getByLabel('Select Above limit approved', { exact: true }).check();
  await page.getByLabel('Select Above limit rejected', { exact: true }).check();
  await page.getByRole('button', { name: 'Run selected suite (2/10)', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Suite results/ })).toBeVisible();
  await expect(page.getByText('Nodes 6/6 (100%) · Edges 5/6 (83%)', { exact: true })).toBeVisible();
  await expect(page.getByText('Unvisited edges: e-check-finance', { exact: true })).toBeVisible();
});

test('unfinished rule edits block saving and fixing a missing route creates a fresh run intent', async ({
  page,
}) => {
  const id = await template(page);
  await page.getByText('Accessible node & connection list').click();
  await page
    .getByRole('button', {
      name: 'Above limit · Above manager limit? → Manager review',
      exact: true,
    })
    .click();
  await page.getByLabel('Operand', { exact: true }).fill('');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Apply or cancel unfinished');
  expect((await json(page, `/workflows/${id}`)).data.draftRevision).toBe(1);
  await page.getByRole('button', { name: 'Cancel connection edits', exact: true }).click();
  await page
    .getByRole('button', { name: 'Rejected · Manager review → Rejected', exact: true })
    .click();
  await page.getByRole('button', { name: 'Delete edge', exact: true }).click();
  await page
    .getByLabel('Scenario', { exact: true })
    .selectOption({ label: 'Above limit rejected' });
  await page.getByRole('button', { name: 'Run current design', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('WORKFLOW_BLOCKED');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await page.getByRole('button', { name: 'Run current design', exact: true }).click();
  await expect(page.locator('.result')).toHaveText('Completed — rejected');
});

test('permanent deletion confirms its scope, supports cancellation, and works in active and archived lists', async ({
  page,
}) => {
  const id = await template(page);
  await snapshot(page);
  await page.getByLabel('Scenario', { exact: true }).selectOption({ label: 'Small purchase' });
  await page.getByRole('button', { name: 'Run current design', exact: true }).click();
  await expect(page.locator('.result')).toHaveText('Completed — approved');
  const versions = (await json(page, `/workflows/${id}/versions`)).data.items;
  const scenarios = (await json(page, `/workflows/${id}/scenarios`)).data.items;
  const runs = (await json(page, `/workflows/${id}/runs`)).data.items;
  const copy = (await json(page, `/workflows/${id}/duplicate`, 'POST', {})).data;
  await page.getByRole('link', { name: 'My workflows', exact: true }).click();
  const target = page
    .locator('article.workflow-card')
    .filter({ has: page.getByRole('heading', { name: 'Equipment purchase', exact: true }) });
  let deleteRequests = 0;
  page.on('request', (r) => {
    if (r.method() === 'DELETE' && new URL(r.url()).pathname === `/api/v1/workflows/${id}`)
      deleteRequests++;
  });
  page.once('dialog', async (dialog) => {
    expect(dialog.type()).toBe('confirm');
    expect(dialog.message()).toContain('Equipment purchase');
    for (const text of ['snapshots', 'scenarios', 'run history', 'cannot be undone'])
      expect(dialog.message()).toContain(text);
    await dialog.dismiss();
  });
  await target.getByRole('button', { name: 'Delete permanently', exact: true }).click();
  await expect(target).toBeVisible();
  expect(deleteRequests).toBe(0);
  expect((await json(page, `/workflows/${id}`)).status).toBe(200);
  page.once('dialog', (dialog) => dialog.accept());
  await target.getByRole('button', { name: 'Delete permanently', exact: true }).click();
  await expect(target).toHaveCount(0);
  await expect(page.getByRole('status')).toContainText('permanently deleted');
  for (const path of [
    `/workflows/${id}`,
    `/workflows/${id}/versions/${versions[0]._id}`,
    `/workflows/${id}/scenarios/${scenarios[0]._id}`,
    `/workflows/${id}/runs/${runs[0]._id}`,
  ])
    expect((await json(page, path)).status).toBe(404);
  expect(deleteRequests).toBe(1);
  const remaining = page
    .locator('article.workflow-card')
    .filter({ has: page.getByRole('heading', { name: 'Equipment purchase (copy)', exact: true }) });
  await expect(remaining).toBeVisible();
  await remaining.getByRole('button', { name: 'Archive', exact: true }).click();
  await expect(remaining).toHaveCount(0);
  await page.getByRole('button', { name: 'Archived', exact: true }).click();
  await expect(remaining).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept());
  await remaining.getByRole('button', { name: 'Delete permanently', exact: true }).click();
  await expect(remaining).toHaveCount(0);
  expect((await json(page, `/workflows/${copy._id}`)).status).toBe(404);
  expect((await json(page, '/templates')).data).toHaveLength(2);
});
