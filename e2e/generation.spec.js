import { test, expect } from '@playwright/test';
import { purchase } from '@flowlab/domain/fixtures';
import { validateWorkflow } from '@flowlab/domain';

async function account(page) {
  await page.goto('/register');
  await page.getByLabel('Name', { exact: true }).fill('Generation reviewer');
  await page.getByLabel('Email address').fill(`generation-${crypto.randomUUID()}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill('generation-e2e-password');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await page.getByRole('link', { name: 'Generate from description', exact: true }).click();
  await expect(page).toHaveURL('/workflows/generate');
}
test('generation handles missing configuration and narrow Myanmar input without creating workflows', async ({
  page,
}) => {
  await account(page);
  await expect(page.getByText(/Ask the administrator to configure/)).toBeVisible();
  await page.getByRole('button', { name: 'မြန်မာ', exact: true }).click();
  await expect(page.getByLabel('Process description')).toContainText('၃');
  await page.getByLabel('Generated labels and explanations').selectOption('my');
  await expect(page.getByRole('button', { name: 'Generate workflow', exact: true })).toBeDisabled();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  );
  await page.screenshot({ path: 'test-results/generation-mobile.png', fullPage: true });
  await page.getByRole('link', { name: 'Back to workflows', exact: true }).click();
  await expect(page.getByText('Your first process starts here')).toBeVisible();
});
test('generation routes require a private account', async ({ page }) => {
  await page.goto('/workflows/generate');
  await expect(page).toHaveURL('/login');
});

// Controlled provider responses exercise the browser's review UX. Acceptance, saves,
// snapshots and simulation below use the real API/MongoDB. Live provider quality is
// independently checked by npm run test:ai:live, never silently replaced in the app.
async function controlledProvider(page, resolve) {
  await page.route('**/api/v1/workflow-generations/status', (route) =>
    route.fulfill({
      json: {
        data: {
          configured: true,
          model: 'controlled-free-provider:free',
          remaining: 10,
          resetAt: '2026-12-16T00:00:00Z',
        },
      },
    }),
  );
  await page.route(/\/api\/v1\/workflow-generations$/, resolve);
}
const ready = () => ({
  status: 'ready',
  summary: 'Equipment purchase proposal',
  questions: [],
  assumptions: ['Review the configured durations.'],
  definition: purchase,
  validationReport: validateWorkflow(purchase),
});
test('reviewed generation opens the real editable canvas, survives saving, and runs a real scenario', async ({
  page,
}) => {
  await controlledProvider(page, (route) => route.fulfill({ json: { data: ready() } }));
  await account(page);
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await page
    .getByLabel('Process description')
    .fill(
      'An employee requests equipment with amount, department and requestTitle. Above 500000 MMK, Manager reviews and approves or rejects the request. Approved requests and amounts at or below 500000 go to Finance, then end approved. Rejected requests end rejected. Manager review takes 30 minutes and Finance takes 20 minutes.',
    );
  await page.getByLabel(/I understand that my description/).check();
  await page.getByRole('button', { name: 'Generate workflow', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Equipment purchase', exact: true }),
  ).toBeVisible();
  await expect(page.locator('.react-flow__node')).toHaveCount(6);
  await expect(page.getByRole('button', { name: 'Create workflow and edit' })).toBeDisabled();
  await page.screenshot({ path: 'test-results/generation-preview.png', fullPage: true });
  await page.getByLabel(/I reviewed the rules/).check();
  await page.getByRole('button', { name: 'Create workflow and edit' }).click();
  await expect(page).toHaveURL(/\/workflows\/[a-f\d]+\/edit$/);
  const id = page.url().match(/workflows\/([^/]+)/)[1];
  await page.getByLabel('Workflow name').fill('Generated purchase edited manually');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.save-state')).toHaveText('Saved revision 2');
  for (const n of await page.locator('.react-flow__node').all()) await expect(n).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Workflow name')).toHaveValue('Generated purchase edited manually');
  await page.getByRole('button', { name: 'Create snapshot', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Snapshot Revision' })).toBeVisible();
  const result = await page.evaluate(async (workflowId) => {
    const csrf = (await (await fetch('/api/v1/auth/csrf')).json()).data.csrfToken;
    const post = async (path, body, key) =>
      (
        await (
          await fetch(`/api/v1${path}`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-CSRF-Token': csrf,
              ...(key ? { 'Idempotency-Key': key } : {}),
            },
            body: JSON.stringify(body),
          })
        ).json()
      ).data;
    const versions = (await (await fetch(`/api/v1/workflows/${workflowId}/versions`)).json()).data
      .items;
    const scenario = await post(`/workflows/${workflowId}/scenarios`, {
      name: 'Independent rejection',
      description: '',
      inputs: { amount: 1200000, department: 'development', requestTitle: 'Laptop' },
      taskOutcomes: { manager: ['rejected'] },
      expectation: { status: 'completed', businessOutcome: 'rejected' },
    });
    return post(
      `/workflows/${workflowId}/runs`,
      { versionId: versions[0]._id, scenarioId: scenario._id },
      crypto.randomUUID(),
    );
  }, id);
  expect(result.status).toBe('completed');
  expect(result.businessOutcome).toBe('rejected');
});
test('Myanmar clarification round trip and rate-limit retry preserve user input without automatic creation', async ({
  page,
}) => {
  let count = 0;
  await controlledProvider(page, async (route) => {
    const body = route.request().postDataJSON();
    count++;
    if (count === 1)
      return route.fulfill({
        status: 429,
        json: { error: { code: 'AI_RATE_LIMITED', message: 'Free provider busy' } },
      });
    if (count === 2)
      return route.fulfill({
        json: {
          data: {
            status: 'needs_clarification',
            summary: 'စည်းမျဉ်းကို ရှင်းပြပါ',
            questions: ['ခွင့်ရက် မည်မျှကျော်လျှင် စစ်ဆေးမည်နည်း။'],
            definition: null,
            assumptions: [],
          },
        },
      });
    expect(body.answers[0].answer).toBe('၃ ရက်ထက်ကျော်လျှင်');
    expect(body.language).toBe('my');
    return route.fulfill({ json: { data: ready() } });
  });
  await account(page);
  await page.getByRole('button', { name: 'မြန်မာ', exact: true }).click();
  const description = await page.getByLabel('Process description').inputValue();
  await page.getByLabel('Generated labels and explanations').selectOption('my');
  await page.getByLabel(/I understand that my description/).check();
  await page.getByRole('button', { name: 'Generate workflow', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('AI_RATE_LIMITED');
  await expect(page.getByLabel('Process description')).toHaveValue(description);
  await page.getByRole('button', { name: 'Generate workflow', exact: true }).click();
  await page.getByLabel('ခွင့်ရက် မည်မျှကျော်လျှင် စစ်ဆေးမည်နည်း။').fill('၃ ရက်ထက်ကျော်လျှင်');
  await page.getByRole('button', { name: 'Generate with answers' }).click();
  await expect(page.getByRole('button', { name: 'Create workflow and edit' })).toBeVisible();
  await page.getByRole('link', { name: 'Back to workflows', exact: true }).click();
  await expect(page.getByText('Your first process starts here')).toBeVisible();
});
