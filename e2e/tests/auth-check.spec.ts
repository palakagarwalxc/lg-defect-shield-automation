import { test, expect } from '../auth/fixtures';
import { ROLES, Role, credentialsFor } from '../auth/roles';

for (const role of Object.keys(ROLES) as Role[]) {
  test(`${ROLES[role].label} opens the dashboard already signed in @smoke`, async ({ asRole }) => {
    test.skip(!credentialsFor(role), `${ROLES[role].label} has no account in e2e/.env`);
    const page = await asRole(role);
    await page.goto('/dashboard');
    await expect(page).not.toHaveURL(/\/auth\/login/);
  });
}
