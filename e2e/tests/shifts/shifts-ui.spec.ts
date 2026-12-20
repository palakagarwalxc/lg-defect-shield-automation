import { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { test, expect } from '../../auth/fixtures';
import { storageFile } from '../../auth/roles';
import {
  LINES, SHIFTS_API, ShiftsApi, addShift, deactivateAll, findShift, listShifts, shiftName, shiftsApi, xlsxDataRows,
} from './support';

// These run on line L8 between 10:00 and 12:00, which the API spec never uses; in order, so slots never collide.
test.describe.configure({ mode: 'serial' });

const L8_OPTION = 'xl-e2e-1209-L8 · xl-e2e-1208-P3 · ILN Noida';

let created: number[] = [];
let admin: ShiftsApi;
let page: Page;

// Clear any active test shift an interrupted run left on L8; only these tests use the "QA Auto" names there.
test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext({ storageState: storageFile('superadmin') });
  const api = await shiftsApi(await context.newPage());
  const leftover = (await listShifts(api, `&lineIds=${LINES.l8}&search=QA Auto`))
    .filter((s) => s.lineId === LINES.l8 && s.isActive && s.title.startsWith('QA Auto'));
  await deactivateAll(api, leftover.map((s) => s.id));
  await context.close();
});

test.beforeEach(async ({ asRole }) => {
  created = [];
  page = await asRole('superadmin');
  admin = await shiftsApi(page);
  await page.goto('/masters/shifts');
  // Dev's Shifts page sometimes takes over 5 s to load.
  await expect(page.getByRole('heading', { name: 'Shifts', level: 1 })).toBeVisible({ timeout: 15_000 });
});

test.afterEach(async () => {
  await deactivateAll(admin, created);
});

const toast = (text: string) => page.getByRole('status').filter({ hasText: text });
const dialog = (title: string) => page.getByRole('dialog').filter({ hasText: title });
const search = () => page.getByRole('searchbox', { name: 'Search shifts' });
const row = (title: string) => page.getByRole('row').filter({ hasText: title });

async function pickLine(option: string) {
  await page.getByRole('button', { name: /^Line \(required\)/ }).click();
  await page.getByRole('combobox', { name: 'Line', exact: true }).fill(option.split(' · ')[0]);
  await page.getByRole('option', { name: option }).click();
}

async function searchFor(text: string) {
  await search().fill(text);
  await expect(page.getByText(/Showing \d+–\d+ of \d+|No shifts found/)).toBeVisible();
}

test('AUT_020 Add a shift with the form and see it in the list', {
  tag: ['@LGCDS-51', '@LGCDS-54', '@regression', '@smoke'],
  annotation: { type: 'covers', description: 'LGCDS-54 add, AUT_020' },
}, async () => {
  const title = shiftName('ui');

  await pickLine(L8_OPTION);
  await page.getByRole('textbox', { name: 'Shift Title (required)' }).fill(title);
  await page.getByRole('textbox', { name: 'Start Time (required)' }).fill('10:00');
  await page.getByRole('textbox', { name: 'End Time (required)' }).fill('10:30');
  const saved = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith(SHIFTS_API));
  await page.getByRole('button', { name: 'Save Shift' }).click();
  if ((await saved).status() === 201) created.push((await findShift(admin, title)).id);

  await expect(toast('Shift added successfully.')).toBeVisible();
  await searchFor(title);
  await expect(row(title)).toContainText('xl-e2e-1209-L8');
  await expect(row(title)).toContainText('10:00 am');
  await expect(row(title)).toContainText('Active');
});

test('AUT_021 Saving an empty form shows a required message on every field', {
  tag: ['@LGCDS-51', '@LGCDS-54', '@regression'],
  annotation: { type: 'covers', description: 'LGCDS-54 required fields, AUT_021' },
}, async () => {
  await page.getByRole('button', { name: 'Save Shift' }).click();

  for (const text of ['Line is required.', 'Shift Title is required.', 'Start Time is required.', 'End Time is required.']) {
    await expect(page.getByText(text, { exact: true })).toBeVisible();
  }
});

test('AUT_022 Edit asks to save changes, and saving with no change says so', {
  tag: ['@LGCDS-51', '@LGCDS-55', '@regression'],
  annotation: { type: 'covers', description: 'LGCDS-55 edit, AUT_022' },
}, async () => {
  const shift = await addShift(admin, created, { lineId: LINES.l8, title: shiftName('edit'), startTime: '10:30', endTime: '11:00' });
  await searchFor(shift.title);

  await row(shift.title).getByRole('button', { name: `Edit ${shift.title}` }).click();
  await expect(page.getByRole('heading', { name: 'Edit shift' })).toBeVisible();
  await page.getByRole('button', { name: 'Update Shift' }).click();
  await expect(toast('No changes to save.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Add shift' })).toBeVisible();

  await row(shift.title).getByRole('button', { name: `Edit ${shift.title}` }).click();
  await page.getByRole('textbox', { name: 'End Time (required)' }).fill('11:15');
  await page.getByRole('button', { name: 'Update Shift' }).click();
  await dialog('Save changes?').getByRole('button', { name: 'Save changes' }).click();

  await expect(toast('Shift updated successfully.')).toBeVisible();
  expect((await findShift(admin, shift.title)).endTime).toBe('11:15');
});

test('AUT_023 Deactivate a shift from its row menu', {
  tag: ['@LGCDS-51', '@LGCDS-56', '@regression'],
  annotation: { type: 'covers', description: 'LGCDS-56 deactivate, AUT_023' },
}, async () => {
  const shift = await addShift(admin, created, { lineId: LINES.l8, title: shiftName('off'), startTime: '11:15', endTime: '11:45' });
  await searchFor(shift.title);

  await row(shift.title).getByRole('button', { name: `Actions for ${shift.title}` }).click();
  await page.getByText('Deactivate', { exact: true }).click();
  await expect(dialog('Deactivate shift?')).toContainText(`${shift.title} (ILN Noida, xl-e2e-1208-P3) will no longer be available for selection.`);
  await dialog('Deactivate shift?').getByRole('button', { name: 'Deactivate' }).click();

  await expect(toast('Shift disabled successfully.')).toBeVisible();
  await expect(row(shift.title)).toContainText('Inactive');
});

test('AUT_024 Search finds part of a name in any case, and no match offers Reset filters', {
  tag: ['@LGCDS-51', '@LGCDS-53', '@regression'],
  annotation: { type: 'covers', description: 'LGCDS-53 search, AUT_024' },
}, async () => {
  const shift = await addShift(admin, created, { lineId: LINES.l8, title: shiftName('find'), startTime: '11:45', endTime: '12:00' });
  const part = shift.title.split(' ').slice(2, 3)[0];

  await searchFor(`  ${part.toLowerCase()}  `);
  await expect(row(shift.title)).toBeVisible();

  await searchFor(`${part}zzz`);
  await expect(page.getByText('No shifts found')).toBeVisible();
  await page.getByRole('button', { name: 'Reset filters' }).click();
  await expect(search()).toHaveValue('');
  await expect(page.getByText(/Showing 1–\d+ of \d+/)).toBeVisible();
});

test('AUT_025 Status filter and pagination', {
  tag: ['@LGCDS-51', '@LGCDS-53', '@regression'],
  annotation: { type: 'covers', description: 'LGCDS-53 filters and pages, AUT_025' },
}, async () => {
  await page.getByRole('button', { name: /^Status All Status/ }).click();
  const filtered = page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes(`${SHIFTS_API}?`));
  await page.getByRole('option', { name: 'Inactive' }).click();
  // The total comes from the filtered list the screen asked for, not from whatever page was showing before.
  const total: number = (await (await filtered).json()).data.totalCount;
  await expect(page.getByText(`Showing 1–10 of ${total}`)).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Inactive', exact: true }).first()).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Active', exact: true })).toHaveCount(0);

  await expect(page.getByRole('button', { name: 'Previous page' })).toBeDisabled();
  const last = Math.ceil(total / 10);
  await page.getByRole('button', { name: `Page ${last}`, exact: true }).click();
  await expect(page.getByText(`Showing ${(last - 1) * 10 + 1}–${total} of ${total}`)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next page' })).toBeDisabled();
});

test('AUT_026 A user without the Shifts permission gets the access page', {
  tag: ['@LGCDS-51', '@LGCDS-53', '@regression'],
  annotation: { type: 'covers', description: 'LGCDS-53 access, AUT_026' },
}, async ({ asRole }) => {
  const user = await asRole('lmt');

  await user.goto('/masters/shifts');

  await expect(user.getByRole('heading', { name: /^You don.t have access to this page$/ })).toBeVisible();
  await expect(user.getByRole('link', { name: 'Shifts' })).toHaveCount(0);
});

test('AUT_032 Export holds every shift the list counts, from any page and with a search (LGCDS-606)', {
  tag: ['@LGCDS-51', '@LGCDS-53', '@LGCDS-606', '@regression'],
  annotation: [
    { type: 'covers', description: 'list-exports handoff 2026-11-30, TC_SFT_015-017, AUT_032' },
    { type: 'issue', description: 'LGCDS-606 open: the file holds only the page on screen' },
  ],
}, async () => {
  const footer = page.getByText(/Showing \d+–\d+ of \d+/);
  const listTotal = async () => Number((await footer.textContent())?.match(/of (\d+)/)?.[1]);
  const exportedRows = async () => {
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    return xlsxDataRows(readFileSync(await (await download).path()));
  };

  await expect(footer).toBeVisible();
  const total = await listTotal();
  expect(total).toBeGreaterThan(10);
  expect.soft(await exportedRows(), 'page 1').toBe(total);

  await page.getByRole('button', { name: 'Page 2', exact: true }).click();
  await expect(page.getByText(`Showing 11–20 of ${total}`)).toBeVisible();
  expect.soft(await exportedRows(), 'page 2').toBe(total);

  const searched = page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes(`${SHIFTS_API}?`) && r.url().includes('search=QA'));
  await search().fill('QA Auto');
  const filtered: number = (await (await searched).json()).data.totalCount;
  await expect(page.getByText(`of ${filtered}`)).toBeVisible();
  expect(filtered).toBeLessThan(total);
  expect.soft(await exportedRows(), 'search "QA Auto"').toBe(filtered);
});

test('AUT_031 Search over 50 characters shows a message (LGCDS-536)', {
  tag: ['@LGCDS-51', '@LGCDS-536', '@regression'],
  annotation: [
    { type: 'covers', description: 'LGCDS-53 search limit, AUT_031' },
    { type: 'issue', description: 'LGCDS-536 open: no message' },
  ],
}, async () => {
  await search().fill('Q'.repeat(51));

  await expect(page.getByText('Search can be up to 50 characters.')).toBeVisible();
});
