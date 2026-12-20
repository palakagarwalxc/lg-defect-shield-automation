import { test, expect } from '@playwright/test';
import { currentRole, loginAs, logout, switchUser } from '../../auth/login';
import { credentialsFor } from '../../auth/roles';

// Fresh sign-ins in their own browser context: signing out here never touches the saved sessions.
test.describe('switching users in one browser @regression', () => {
  // Same-user sign-ins at the same moment get 409 CONFLICT on dev, so these run one at a time.
  test.describe.configure({ mode: 'serial', timeout: 90_000 });
  test.skip(!credentialsFor('superadmin') || !credentialsFor('plantadmin'), 'needs Super Admin and Plant Admin in .env');

  test('a signed-in user opening the login page is sent back to the dashboard', async ({ browser }) => {
    const context = await browser.newContext();
    const tab1 = await context.newPage();
    await loginAs(tab1, 'superadmin');

    const tab2 = await context.newPage();
    await tab2.goto('/auth/login');
    await expect(tab2).toHaveURL(/\/dashboard/);
    await context.close();
  });

  test('signing out in one tab signs out every tab of that browser', async ({ browser }) => {
    const context = await browser.newContext();
    const tab1 = await context.newPage();
    await loginAs(tab1, 'superadmin');
    const tab2 = await context.newPage();
    await tab2.goto('/dashboard');
    await expect(tab2).toHaveURL(/\/dashboard/);

    await logout(tab2);

    expect(await currentRole(tab1)).toBeNull();
    await tab1.reload();
    await expect(tab1).toHaveURL(/\/auth\/login/);
    await context.close();
  });

  test('after the first user signs out, a second user signs in and every tab becomes that user', async ({ browser }) => {
    const context = await browser.newContext();
    const tab1 = await context.newPage();
    await loginAs(tab1, 'superadmin');
    const firstRole = await currentRole(tab1);
    expect(firstRole).not.toBeNull();

    const tab2 = await context.newPage();
    await switchUser(tab2, 'plantadmin');
    const secondRole = await currentRole(tab2);
    expect(secondRole).not.toBeNull();
    expect(secondRole).not.toBe(firstRole);

    await tab1.reload();
    await expect(tab1).not.toHaveURL(/\/auth\/login/);
    expect(await currentRole(tab1)).toBe(secondRole);
    console.log(`switched from role "${firstRole}" to role "${secondRole}"`);
    await context.close();
  });
});
