import { Page, Response } from '@playwright/test';
import { ROLES, Role, credentialsFor } from './roles';

/** Signs in through the login page. Never logs the password. */
export async function loginAs(page: Page, role: Role): Promise<void> {
  const creds = credentialsFor(role);
  if (!creds) throw new Error(`${ROLES[role].envPrefix}_USER / _PASS not set in .env`);

  await page.goto('/auth/login');
  await page.getByLabel('Employee ID').fill(creds.user);
  await page.getByLabel('Password', { exact: false }).first().fill(creds.pass);
  const loginResponse: Promise<Response | null> = page
    .waitForResponse((r) => r.request().method() === 'POST' && /\/auth\/login/.test(r.url()), { timeout: 20_000 })
    .catch(() => null);
  const failed: string[] = [];
  page.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 400) failed.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  await page.getByRole('button', { name: 'Sign in' }).click();
  const response = await loginResponse;

  await page.waitForURL((url) => !url.pathname.startsWith('/auth/'), { timeout: 60_000 }).catch(async () => {
    let server = 'no login request was seen';
    if (response) {
      const body = response.ok() ? '' : (await response.text().catch(() => '')).slice(0, 300);
      server = `${new URL(response.url()).pathname} answered ${response.status()} ${body}`.trim();
    }
    const after = failed.length ? ` Failed calls after sign-in: ${failed.slice(0, 8).join(', ')}` : ' No API call failed after sign-in.';
    throw new Error(`${ROLES[role].label} did not get past the login page. Server: ${server}.${after} Page: ${page.url()}`);
  });
}

/** Signs out through the header's Account menu, confirms the "Sign out?" dialog, and waits for the login page. */
export async function logout(page: Page): Promise<void> {
  await page.getByRole('button', { name: /Account menu/ }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await page.getByText('Sign out?').waitFor();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.waitForURL(/\/auth\/login/, { timeout: 20_000 });
}

/**
 * Switches the browser to another user. Dev keeps the session in shared cookies and
 * sends a signed-in user away from /auth/login, so the current user must sign out first.
 */
export async function switchUser(page: Page, role: Role): Promise<void> {
  if ((await currentRole(page)) !== null) {
    await page.goto('/dashboard');
    await logout(page);
  }
  await loginAs(page, role);
}

/** The signed-in user's role name from /auth/me, or null when nobody is signed in. */
export async function currentRole(page: Page): Promise<string | null> {
  const res = await page.request.get('/api/v1/identity/auth/me');
  if (!res.ok()) return null;
  const body = await res.json();
  return body?.data?.roleName ?? null;
}
