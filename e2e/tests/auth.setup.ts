import fs from 'node:fs';
import { test as setup } from '@playwright/test';
import { loginAs } from '../auth/login';
import { AUTH_DIR, ROLES, Role, credentialsFor, storageFile } from '../auth/roles';

fs.mkdirSync(AUTH_DIR, { recursive: true });

for (const role of Object.keys(ROLES) as Role[]) {
  setup(`sign in as ${ROLES[role].label}`, async ({ page }) => {
    setup.skip(!credentialsFor(role), `${ROLES[role].envPrefix}_USER / _PASS not set in .env`);
    await loginAs(page, role);
    await page.context().storageState({ path: storageFile(role), indexedDB: true });
  });
}
