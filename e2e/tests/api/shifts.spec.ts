import { Page } from '@playwright/test';
import { test, expect } from '../../auth/fixtures';
import { storageFile } from '../../auth/roles';
import {
  JOJANG_SHIFT_ID, L2_SHIFT_ID, LINES, ShiftsApi,
  addShift, deactivateAll, findShift, listShifts, message, shiftName, shiftTotal, shiftsApi, xlsxDataRows,
} from '../shifts/support';

// One file, one line (QA Auto Line): tests run in order so their times never collide.
test.describe.configure({ mode: 'serial' });

const NAME_CHARS = 'Shift name can contain only letters, numbers, spaces, hyphens and brackets.';
const TOO_LONG = 'A shift cannot last longer than 12 hours.';
const INACTIVE_LINE = 'Select an active line.';
const NOT_FOUND = 'The shift was not found.';

let created: number[] = [];
let admin: ShiftsApi;

// QA Auto Line belongs to these tests only: clear anything an interrupted run left active.
test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext({ storageState: storageFile('superadmin') });
  const api = await shiftsApi(await context.newPage());
  const leftover = (await listShifts(api, `&lineIds=${LINES.auto}`)).filter((s) => s.lineId === LINES.auto && s.isActive);
  await deactivateAll(api, leftover.map((s) => s.id));
  await context.close();
});

test.beforeEach(async ({ asRole }) => {
  created = [];
  admin = await shiftsApi(await asRole('superadmin'));
});

test.afterEach(async () => {
  await deactivateAll(admin, created);
});

const on = (lineId: number, startTime: string, endTime: string, title = shiftName()) => ({ lineId, title, startTime, endTime });

test('AUT_001 Super Admin adds a shift and it is listed Active with its line, plant and product', {
  tag: ['@LGCDS-51', '@LGCDS-54', '@regression', '@smoke'],
  annotation: { type: 'covers', description: 'LGCDS-54, handoff Add, AUT_001' },
}, async () => {
  const body = on(LINES.auto, '08:00', '16:00');

  const res = await admin.add(body);
  const shift = await findShift(admin, body.title);
  created.push(shift.id);

  expect(res.status()).toBe(201);
  expect(await message(res)).toBe('Shift added successfully.');
  expect(shift).toMatchObject({
    lineId: LINES.auto, lineName: 'QA Auto Line', plantName: 'ILN Noida', productName: 'xl-e2e-1208-P3',
    startTime: '08:00', endTime: '16:00', isActive: true,
  });
  expect(shift.modifiedBy).toBeTruthy();
});

test('AUT_002 Shift name rules: empty, 1 character, 51 characters and other characters are refused', {
  tag: ['@LGCDS-51', '@LGCDS-54', '@regression'],
  annotation: { type: 'covers', description: 'LGCDS-54 name rules, handoff 422 table, AUT_002' },
}, async () => {
  const cases: [string, string][] = [
    ['', 'Enter a shift name.'],
    ['A', 'Shift name must be at least 2 characters.'],
    ['Q'.repeat(51), 'Shift name can be up to 50 characters.'],
    ['Shift@1', NAME_CHARS],
  ];

  for (const [title, expected] of cases) {
    const res = await admin.add(on(LINES.auto, '08:00', '09:00', title));
    expect(res.status(), `name "${title}"`).toBe(422);
    expect(await message(res)).toBe(expected);
  }
});

test('AUT_003 Same start and end time is refused', {
  tag: ['@LGCDS-51', '@LGCDS-54', '@regression'],
  annotation: { type: 'covers', description: 'LGCDS-54 time rules, AUT_003' },
}, async () => {
  const res = await admin.add(on(LINES.auto, '09:00', '09:00'));

  expect(res.status()).toBe(400);
  expect(await message(res)).toBe('The start and end time of a shift cannot be the same.');
});

test('AUT_004 Shifts over 12 hours are refused and an overnight shift of exactly 12 hours saves', {
  tag: ['@LGCDS-51', '@LGCDS-54', '@regression'],
  annotation: { type: 'covers', description: 'LGCDS-54 12-hour rule, LGCDS-146, AUT_004' },
}, async () => {
  for (const [start, end] of [['08:00', '21:00'], ['20:00', '09:00'], ['09:00', '21:05']]) {
    const res = await admin.add(on(LINES.auto, start, end));
    expect(res.status(), `${start}–${end}`).toBe(400);
    expect(await message(res)).toBe(TOO_LONG);
  }

  const overnight = await addShift(admin, created, on(LINES.auto, '21:00', '09:00'));

  expect(overnight).toMatchObject({ startTime: '21:00', endTime: '09:00', isActive: true });
});

test('AUT_005 A lower-case name is saved in title case', {
  tag: ['@LGCDS-51', '@LGCDS-458', '@regression'],
  annotation: { type: 'covers', description: 'LGCDS-458, AUT_005' },
}, async () => {
  const typed = shiftName('case').toLowerCase();

  const shift = await addShift(admin, created, on(LINES.auto, '08:00', '09:00', typed));

  expect(shift.title).toBe(typed.replace(/\b\w/g, (c) => c.toUpperCase()));
});

test('AUT_006 A name already used in the plant is refused, in any case and when that shift is Inactive', {
  tag: ['@LGCDS-51', '@LGCDS-54', '@regression'],
  annotation: { type: 'covers', description: 'LGCDS-54 unique name, handoff 409, AUT_006' },
}, async () => {
  const first = await addShift(admin, created, on(LINES.auto, '08:00', '09:00'));
  const duplicate = 'A shift with this name already exists in ILN Noida. Enter a different name.';

  const sameCase = await admin.add(on(LINES.l2, '18:00', '19:00', first.title.toLowerCase()));
  expect(sameCase.status()).toBe(409);
  expect(await message(sameCase)).toBe(duplicate);

  expect((await admin.setActive(first.id, false)).status()).toBe(200);
  const againInactive = await admin.add(on(LINES.auto, '10:00', '11:00', first.title));
  expect(againInactive.status()).toBe(409);
  expect(await message(againInactive)).toBe(duplicate);
});

test('AUT_007 Touching shifts on a line save and an overlapping one is refused naming the other shift', {
  tag: ['@LGCDS-51', '@regression'],
  annotation: { type: 'covers', description: 'LGCDS-51 no overlap, handoff 409, AUT_007' },
}, async () => {
  const day = await addShift(admin, created, on(LINES.auto, '09:00', '21:00'));
  await addShift(admin, created, on(LINES.auto, '21:00', '09:00'));
  // Overlaps only the day shift, so the message can name one shift.
  const clash = on(LINES.auto, '19:00', '20:30');

  const res = await admin.add(clash);

  expect(res.status()).toBe(409);
  expect(await message(res)).toBe(
    `${clash.title} overlaps ${day.title} on line QA Auto Line · xl-e2e-1208-P3. Change the time or choose another line.`,
  );
});

test('AUT_008 Edit refuses a taken name, over 12 hours and an overlap, and saves nothing', {
  tag: ['@LGCDS-51', '@LGCDS-55', '@regression'],
  annotation: { type: 'covers', description: 'LGCDS-55 edit rules, AUT_008' },
}, async () => {
  const a = await addShift(admin, created, on(LINES.auto, '08:00', '10:00'));
  const b = await addShift(admin, created, on(LINES.auto, '12:00', '14:00'));
  const bBody = on(LINES.auto, '12:00', '14:00', b.title);

  const rename = await admin.edit(b.id, { ...bBody, title: a.title });
  const long = await admin.edit(b.id, { ...bBody, startTime: '12:00', endTime: '01:00' });
  const overlap = await admin.edit(b.id, { ...bBody, startTime: '09:00' });

  expect(rename.status()).toBe(409);
  expect(long.status()).toBe(400);
  expect(await message(long)).toBe(TOO_LONG);
  expect(overlap.status()).toBe(409);
  expect(await findShift(admin, b.title)).toMatchObject({ startTime: '12:00', endTime: '14:00' });
});

test('AUT_009 An Inactive shift can be edited and stays Inactive', {
  tag: ['@LGCDS-51', '@LGCDS-55', '@regression'],
  annotation: { type: 'covers', description: 'LGCDS-55, AUT_009' },
}, async () => {
  const shift = await addShift(admin, created, on(LINES.auto, '08:00', '10:00'));
  await admin.setActive(shift.id, false);

  const res = await admin.edit(shift.id, on(LINES.auto, '08:00', '11:00', shift.title));

  expect(res.status()).toBe(200);
  expect(await message(res)).toBe('Shift updated successfully.');
  expect(await findShift(admin, shift.title)).toMatchObject({ endTime: '11:00', isActive: false });
});

test('AUT_010 Deactivate and activate a shift', {
  tag: ['@LGCDS-51', '@LGCDS-56', '@regression'],
  annotation: { type: 'covers', description: 'LGCDS-56, AUT_010' },
}, async () => {
  const shift = await addShift(admin, created, on(LINES.auto, '08:00', '10:00'));

  const off = await admin.setActive(shift.id, false);
  expect(off.status()).toBe(200);
  expect(await message(off)).toBe('Shift disabled successfully.');
  expect((await findShift(admin, shift.title)).isActive).toBe(false);

  const back = await admin.setActive(shift.id, true);
  expect(back.status()).toBe(200);
  expect((await findShift(admin, shift.title)).isActive).toBe(true);
});

test('AUT_011 Activating a shift that would overlap an active one is refused', {
  tag: ['@LGCDS-51', '@LGCDS-56', '@regression'],
  annotation: { type: 'covers', description: 'LGCDS-56, handoff status 409, AUT_011' },
}, async () => {
  const old = await addShift(admin, created, on(LINES.auto, '08:00', '12:00'));
  await admin.setActive(old.id, false);
  await addShift(admin, created, on(LINES.auto, '10:00', '14:00'));

  const res = await admin.setActive(old.id, true);

  expect(res.status()).toBe(409);
  expect((await findShift(admin, old.title)).isActive).toBe(false);
});

test('AUT_012 A shift cannot be added on an inactive or unknown line', {
  tag: ['@LGCDS-51', '@LGCDS-54', '@regression'],
  annotation: { type: 'covers', description: 'handoff 400 line, AUT_012' },
}, async () => {
  for (const lineId of [LINES.inactive, 999_999]) {
    const res = await admin.add(on(lineId, '08:00', '09:00'));
    expect(res.status(), `line ${lineId}`).toBe(400);
    expect(await message(res)).toBe(INACTIVE_LINE);
  }
  const options = (await (await admin.lineOptions()).json()).data as { id: number }[];
  expect(options.map((o) => o.id)).not.toContain(LINES.inactive);
});

test('AUT_013 The line of a shift with Jojang entries cannot change', {
  tag: ['@LGCDS-51', '@LGCDS-55', '@regression'],
  annotation: { type: 'covers', description: 'handoff line change rule, AUT_013' },
}, async () => {
  const before = (await (await admin.get(JOJANG_SHIFT_ID)).json()).data;

  const res = await admin.edit(JOJANG_SHIFT_ID, {
    lineId: LINES.l2, title: before.title, startTime: before.startTime, endTime: before.endTime,
  });

  expect(res.status()).toBe(409);
  expect(await message(res)).toBe("Line can't be changed because Jojang entries were recorded for this shift.");
  expect((await (await admin.get(JOJANG_SHIFT_ID)).json()).data.lineId).toBe(before.lineId);
});

test('AUT_014 Plant Admin works only in their own plant', {
  tag: ['@LGCDS-51', '@LGCDS-53', '@regression'],
  annotation: { type: 'covers', description: 'LGCDS-53 Plant Admin scope, AUT_014' },
}, async ({ asRole }) => {
  const pa = await shiftsApi(await asRole('plantadmin'));
  const own = await listShifts(pa);
  const ownPlant = own[0].plantId;
  const other = (await listShifts(admin)).find((s) => s.plantId !== ownPlant);
  const otherLine = ((await (await admin.lineOptions()).json()).data as { id: number; plantId: number }[])
    .find((l) => l.plantId !== ownPlant);
  expect(other, 'a shift in another plant').toBeTruthy();
  expect(otherLine, 'a line in another plant').toBeTruthy();

  expect(new Set(own.map((s) => s.plantId))).toEqual(new Set([ownPlant]));
  const get = await pa.get(other!.id);
  expect(get.status()).toBe(404);
  expect(await message(get)).toBe(NOT_FOUND);
  const filter = await pa.list(`&plantIds=${other!.plantId}`);
  expect(filter.status()).toBe(403);
  expect(await message(filter)).toBe('You can only work with your own plant.');
  const add = await pa.add(on(otherLine!.id, '08:00', '09:00'));
  expect(add.status()).toBe(400);
  expect(await message(add)).toBe(INACTIVE_LINE);
});

test('AUT_015 A user with one Access ID sees and changes only shifts of its line', {
  tag: ['@LGCDS-51', '@regression'],
  annotation: { type: 'covers', description: 'LGCDS-51 Access ID scope, AUT_015' },
}, async ({ asRole }) => {
  const user = await shiftsApi(await asRole('qasft'));

  const visible = await listShifts(user);
  expect(visible.length).toBeGreaterThan(0);
  expect(new Set(visible.map((s) => s.lineId))).toEqual(new Set([LINES.l8]));
  const options = (await (await user.lineOptions()).json()).data as { id: number }[];
  expect(options.map((o) => o.id)).toEqual([LINES.l8]);

  for (const res of [await user.get(L2_SHIFT_ID), await user.setActive(L2_SHIFT_ID, false)]) {
    expect(res.status()).toBe(404);
    expect(await message(res)).toBe(NOT_FOUND);
  }
  const addL2 = await user.add(on(LINES.l2, '18:00', '19:00'));
  expect(addL2.status()).toBe(400);
  expect(await message(addL2)).toBe(INACTIVE_LINE);

  const mine = await addShift(user, created, on(LINES.l8, '13:00', '14:00'));
  expect((await user.edit(mine.id, on(LINES.l8, '13:00', '14:30', mine.title))).status()).toBe(200);
  const move = await user.edit(mine.id, on(LINES.l2, '13:00', '14:30', mine.title));
  expect(move.status()).toBe(400);
  expect(await message(move)).toBe(INACTIVE_LINE);
});

test('AUT_016 A user without the Shifts permission gets 403 on every Shifts call', {
  tag: ['@LGCDS-51', '@regression'],
  annotation: { type: 'covers', description: 'LGCDS-53 access, AUT_016' },
}, async ({ asRole }) => {
  const page: Page = await asRole('lmt');
  const user = await shiftsApi(page);

  for (const res of [await user.list(), await user.add(on(LINES.l8, '18:00', '19:00')), await user.setActive(L2_SHIFT_ID, false)]) {
    expect(res.status()).toBe(403);
    expect(await message(res)).toBe('You do not have permission to perform this action.');
  }
});

test('AUT_033 The Shifts export holds every matching shift, never one page', {
  tag: ['@LGCDS-51', '@LGCDS-53', '@regression'],
  annotation: { type: 'covers', description: 'list-exports handoff 2026-11-30, TC_SFT_015-017, AUT_033' },
}, async () => {
  const filters = ['', 'search=QA%20Auto', 'isActive=false', 'plantIds=1', `lineIds=${LINES.auto}`];

  for (const query of filters) {
    const total = await shiftTotal(admin, query);
    const res = await admin.download(query);
    expect(res.status(), `download ?${query}`).toBe(200);
    expect(res.headers()['content-type']).toContain('spreadsheetml');
    expect(xlsxDataRows(await res.body()), `rows for ?${query}`).toBe(total);
  }

  // Paging in the query string is ignored: page 2 of 10 still gives the whole list.
  const all = await shiftTotal(admin);
  expect(all).toBeGreaterThan(10);
  const paged = await admin.download('pageNumber=2&pageSize=10');
  expect(xlsxDataRows(await paged.body())).toBe(all);
});

test('AUT_030 Times off the 5-minute step are refused (LGCDS-535)', {
  tag: ['@LGCDS-51', '@LGCDS-535', '@regression'],
  annotation: [
    { type: 'covers', description: 'LGCDS-54 5-minute steps, AUT_030' },
    { type: 'issue', description: 'LGCDS-535 open: dev saves 09:03' },
  ],
}, async () => {
  const body = on(LINES.auto, '09:03', '10:00');
  const res = await admin.add(body);
  if (res.status() === 201) created.push((await findShift(admin, body.title)).id);

  expect(res.status()).toBe(400);
});
