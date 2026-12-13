import { test, expect } from '@playwright/test';

const unique = () => `e2e_${Date.now()}_${Math.random().toString(36).slice(2, 7)}@example.com`;

async function signUp(page, email = unique()) {
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/); // unauthenticated users are redirected
  await page.getByRole('link', { name: 'Create an account' }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('password123');
  await page.getByRole('button', { name: 'Register' }).click();
  await expect(page.getByText('No holdings yet')).toBeVisible();
  return email;
}

async function addHolding(page, query, symbol, qty = '10', price = '3500') {
  await page.getByLabel('Company or symbol').fill(query);
  await page.getByRole('button', { name: new RegExp(`^${symbol}\\b`) }).click();
  await page.getByLabel('Quantity').fill(qty);
  await page.getByLabel('Avg buy price (₹)').fill(price);
  await page.getByRole('button', { name: 'Add holding' }).click();
}

test('register, add a holding, see sample metrics, news, and remove it', async ({ page }) => {
  await signUp(page);

  await expect(page.getByText('sample data')).toBeVisible();
  await addHolding(page, 'tata', 'TCS');

  const row = page.getByRole('row', { name: /TCS/ });
  await expect(row).toBeVisible();
  await expect(row.getByRole('cell').nth(5)).not.toHaveText('–'); // PE computed from sample statements

  await row.getByRole('link', { name: 'TCS' }).click();
  await expect(page.getByRole('heading', { name: 'TCS' })).toBeVisible();
  for (const label of ['PE', 'P/B', 'ROE', 'ROCE', 'Revenue growth', 'Profit margin']) {
    await expect(page.locator('.stat', { hasText: label })).toBeVisible();
  }
  await expect(page.getByText('Revenue and net profit')).toBeVisible();
  await expect(page.getByRole('link', { name: /\[Sample\]/ }).first()).toBeVisible();

  await page.getByRole('link', { name: '← Portfolio' }).click();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('row', { name: /TCS/ }).getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByText('No holdings yet')).toBeVisible();
});

test('rejects duplicate holdings with a clear message', async ({ page }) => {
  await signUp(page);
  await addHolding(page, 'infy', 'INFY', '5', '1400');
  await expect(page.getByRole('row', { name: /INFY/ })).toBeVisible();
  await addHolding(page, 'infy', 'INFY', '1', '1');
  await expect(page.getByRole('alert')).toContainText('already exists');
});

test('Live option is disabled until a live provider is configured', async ({ page }) => {
  await signUp(page);
  await expect(page.getByRole('button', { name: 'Sample' })).toHaveClass(/active/);
  await expect(page.getByRole('button', { name: /Live/ })).toBeDisabled();
});

test('login errors, sign out, and sign back in', async ({ page }) => {
  const email = await signUp(page);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);

  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('wrongpassword');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toContainText('Invalid email or password');

  await page.getByLabel('Password').fill('password123');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('No holdings yet')).toBeVisible();
});

test("a stock page for a symbol you don't hold shows an error, not data", async ({ page }) => {
  await signUp(page);
  await page.goto('/stock/TCS');
  await expect(page.getByText('Stock not in your portfolio')).toBeVisible();
});
