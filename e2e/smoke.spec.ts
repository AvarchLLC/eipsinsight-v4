import { test, expect } from '@playwright/test';

test.describe('EIPsInsight smoke suite', () => {
  test('home page loads without fatal errors', async ({ page }) => {
    const res = await page.goto('/');
    expect(res?.status()).toBeLessThan(400);
    await expect(page.locator('body')).toBeVisible();
  });

  test('standards and insights pages render', async ({ page }) => {
    test.setTimeout(60_000);
    for (const route of ['/standards', '/insights', '/insights/weekly']) {
      const res = await page.goto(route, { waitUntil: 'domcontentloaded' });
      expect(res?.status()).toBeLessThan(400);
      await expect(page.locator('body')).toBeVisible();
    }
  });

  test('historical numbering notice renders on EIP-1047', async ({ page }) => {
    test.setTimeout(45_000);
    await page.goto('/eip/1047', { waitUntil: 'domcontentloaded' });
    const masthead = page.locator('#proposal-overview');
    await expect(masthead.getByText(/Consolidated into ERC-1046/i)).toBeVisible({ timeout: 30_000 });
    await expect(masthead.getByText(/Excluded from proposal counts/i)).toBeVisible();
  });
});
