import { test, expect } from '@playwright/test';

test('public landing explains real examples and sends new visitors to registration', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Design the process.');
  await expect(page).toHaveURL('/');
  await expect(page.getByText('Illustrative template preview', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/landing-desktop.png', fullPage: true });
  let writes = 0;
  page.on('request', (r) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(r.method())) writes++;
  });
  const examples = page.getByRole('group', { name: 'Example scenario' });
  for (const [name, result] of [
    ['Approved', 'Completed · approved'],
    ['Rejected', 'Completed · rejected'],
    ['Missing route', 'Stopped · missing route'],
  ]) {
    await examples.getByRole('button', { name, exact: true }).click();
    await expect(page.getByRole('status')).toContainText(result);
  }
  await expect(page.getByRole('status')).toContainText('MISSING_OUTCOME_ROUTE');
  expect(writes).toBe(0);
  await page
    .locator('summary')
    .filter({ hasText: 'Does FlowLab perform live business actions?' })
    .click();
  await expect(page.getByText(/Live approvals, emails, payments/)).toBeVisible();
  await page.getByRole('link', { name: 'Start designing', exact: true }).click();
  await expect(page).toHaveURL('/register');
});

test('signed-in visitors can return home and reopen their private workspace', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Name', { exact: true }).fill('Landing tester');
  await page.getByLabel('Email address').fill(`landing-${crypto.randomUUID()}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill('landing-test-password');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page).toHaveURL('/workflows');
  await page.goto('/');
  await expect(
    page.getByRole('banner').getByRole('link', { name: 'Open workspace', exact: true }),
  ).toBeVisible();
  await page.getByRole('banner').getByRole('link', { name: 'Open workspace', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Workflows', exact: true })).toBeVisible();
});

test('landing is usable on narrow screens and keeps protected routes private', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  await nav.getByRole('link', { name: 'Templates', exact: true }).click();
  await expect(page).toHaveURL(/#templates$/);
  await expect(page.getByRole('button', { name: 'Menu', exact: true })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  );
  await page.goto('/');
  await page.screenshot({ path: 'test-results/landing-mobile.png', fullPage: true });
  await page.setViewportSize({ width: 320, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  );
  await page.goto('/workflows');
  await expect(page).toHaveURL('/login');
  await page.getByRole('link', { name: 'FlowLab', exact: true }).click();
  await expect(page).toHaveURL('/');
});
