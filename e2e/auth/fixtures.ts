import { test as base, expect, Page } from '@playwright/test';
import { Role, storageFile } from './roles';

type Fixtures = { asRole: (role: Role) => Promise<Page> };

/**
 * asRole opens a page already signed in as the role, from the session the setup saved.
 * Each role gets its own browser context, so roles never share cookies and no sign-out is needed.
 * Never call logout() on these pages: signing out could end the saved session for every test.
 */
export const test = base.extend<Fixtures>({
  asRole: async ({ browser }, use) => {
    const contexts: Awaited<ReturnType<typeof browser.newContext>>[] = [];
    await use(async (role) => {
      const context = await browser.newContext({ storageState: storageFile(role) });
      contexts.push(context);
      return context.newPage();
    });
    await Promise.all(contexts.map((c) => c.close()));
  },
});

export { expect };
