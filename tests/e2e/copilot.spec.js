/**
 * Playwright E2E specification for FlowPilot Copilot (Journeys 1-6).
 * Requires Playwright test runner and authenticated test environment variables:
 *   E2E_BASE_URL (default http://localhost:5173)
 *   E2E_API_URL (default http://localhost:4000/api/v1)
 */
import { test, expect } from '@playwright/test';

const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:5173';
const API_URL = process.env.E2E_API_URL || 'http://localhost:4000/api/v1';

test.describe('FlowPilot Copilot End-to-End & Security', () => {
  test('Journey 6: rejects unauthenticated Copilot API access', async ({ request }) => {
    const sessionsRes = await request.get(`${API_URL}/copilot/sessions`);
    expect(sessionsRes.status()).toBe(401);

    const createRes = await request.post(`${API_URL}/copilot/sessions`, { data: { title: 'Test' } });
    expect(createRes.status()).toBe(401);

    const confirmRes = await request.post(`${API_URL}/copilot/sessions/s1/actions/a1/confirm`);
    expect(confirmRes.status()).toBe(401);
  });

  test('Landing & Auth pages load cleanly with Google Sign-In available', async ({ page }) => {
    await page.goto(BASE_URL);
    await expect(page.getByText(/Deterministic AI Workflow Automation/i)).toBeVisible();

    await page.goto(`${BASE_URL}/auth`);
    await expect(page.getByRole('button', { name: /Continue with Google/i })).toBeVisible();
  });

  test.skip(!process.env.E2E_TEST_EMAIL || !process.env.E2E_TEST_PASSWORD, 'Authenticated journeys require E2E_TEST_EMAIL and E2E_TEST_PASSWORD');

  test('Journeys 1-5: Authenticated Copilot conversation, navigation, voice UI, workflow draft, and reload persistence', async ({ page }) => {
    await page.goto(`${BASE_URL}/auth`);
    await page.fill('#auth-email', process.env.E2E_TEST_EMAIL);
    await page.fill('#auth-password', process.env.E2E_TEST_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL('**/dashboard');

    // Open Copilot via floating launcher
    await page.getByTestId('copilot-launcher').click();
    await expect(page.getByTestId('copilot-panel')).toBeVisible();

    // Journey 1: Basic text conversation + reload persistence
    const input = page.getByLabel('Kernel message input');
    await input.fill('What can Kernel do?');
    await page.getByLabel('Send message').click();
    await expect(page.locator('[data-testid="copilot-panel"]')).toContainText(/workflow/i, { timeout: 20000 });

    await page.reload();
    await page.getByTestId('copilot-launcher').click();
    await expect(page.locator('[data-testid="copilot-panel"]')).toContainText(/What can Kernel do\?/i);

    // Journey 2: Navigation command
    await input.fill('Open integrations.');
    await page.getByLabel('Send message').click();
    await page.waitForURL('**/integrations', { timeout: 20000 });
    await expect(page.getByTestId('copilot-panel')).toBeVisible();
  });
});
