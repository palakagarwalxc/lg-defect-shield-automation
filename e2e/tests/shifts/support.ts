import { APIResponse, Page, expect } from '@playwright/test';
import { inflateRawSync } from 'node:zlib';

export const SHIFTS_API = '/api/v1/core/shifts';

/** Test lines on dev, ILN Noida, product xl-e2e-1208-P3. Never a REF/ILN production line. */
export const LINES = {
  /** Dedicated to Shifts automation (created 2026-12-16). */
  auto: 996,
  /** xl-e2e-1209-L8: the only line of Access ID ACC-0038. */
  l8: 298,
  /** xl-e2e-1209-L2: outside ACC-0038. */
  l2: 290,
  /** QA Sft Line: kept Inactive. */
  inactive: 995,
} as const;

/** Shared Jojang dummy shift on L8 with recorded entries; tests never change it. */
export const JOJANG_SHIFT_ID = 86;

/** A shift on L2 the Access-ID user must not reach. */
export const L2_SHIFT_ID = 129;

export type Shift = {
  id: number;
  title: string;
  plantId: number;
  lineId: number;
  lineName: string;
  plantName: string;
  productName?: string;
  startTime: string;
  endTime: string;
  isActive: boolean;
  modifiedBy: string | null;
};

export type ShiftBody = { lineId: number; title: string; startTime: string; endTime: string };

/** Upper case keeps title case from changing it; letters and digits only, as the name rule allows. */
export const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`.toUpperCase();

let counter = 0;
export const shiftName = (label = '') => `QA Auto ${RUN} ${++counter}${label ? ` ${label}` : ''}`.slice(0, 50);

/** Requests as the page's signed-in user, with the XSRF header the API needs on writes. */
export async function shiftsApi(page: Page) {
  const token = (await page.context().cookies()).find((c) => c.name === 'XSRF-TOKEN')?.value ?? '';
  const headers = { 'X-XSRF-TOKEN': decodeURIComponent(token) };
  return {
    list: (query = '', pageNumber = 1) => page.request.get(`${SHIFTS_API}?pageNumber=${pageNumber}&pageSize=100${query}`),
    get: (id: number) => page.request.get(`${SHIFTS_API}/${id}`),
    add: (body: ShiftBody) => page.request.post(SHIFTS_API, { data: body, headers }),
    edit: (id: number, body: ShiftBody) => page.request.put(`${SHIFTS_API}/${id}`, { data: body, headers }),
    setActive: (id: number, isActive: boolean) => page.request.patch(`${SHIFTS_API}/${id}/status`, { data: { isActive }, headers }),
    lineOptions: () => page.request.get('/api/v1/core/lookups/dropdown?lookup=Line'),
    download: (query = '') => page.request.get(`${SHIFTS_API}/download${query ? `?${query}` : ''}`),
  };
}

/** The list's totalCount for a filter query (without the leading "&"). */
export async function shiftTotal(api: ShiftsApi, query = ''): Promise<number> {
  const res = await api.list(query ? `&${query}` : '');
  expect(res.status(), `GET ${SHIFTS_API}?${query}`).toBe(200);
  return (await res.json()).data.totalCount;
}

/** Data rows in the first sheet of an .xlsx (header row not counted). */
export function xlsxDataRows(file: Buffer): number {
  for (let at = 0; file.readUInt32LE(at) === 0x04034b50;) {
    const method = file.readUInt16LE(at + 8);
    const size = file.readUInt32LE(at + 18);
    const nameLength = file.readUInt16LE(at + 26);
    const extraLength = file.readUInt16LE(at + 28);
    const name = file.subarray(at + 30, at + 30 + nameLength).toString();
    const start = at + 30 + nameLength + extraLength;
    if (name === 'xl/worksheets/sheet1.xml') {
      const raw = file.subarray(start, start + size);
      const xml = (method === 8 ? inflateRawSync(raw) : raw).toString();
      return (xml.match(/<(?:x:)?row[ >]/g) ?? []).length - 1;
    }
    at = start + size;
  }
  throw new Error('No xl/worksheets/sheet1.xml in the file');
}

export type ShiftsApi = Awaited<ReturnType<typeof shiftsApi>>;

export async function message(res: APIResponse): Promise<string> {
  return (await res.json().catch(() => ({}))).message ?? '';
}

/** Every shift the user can see, read page by page (test runs add many, so one page is not enough). */
export async function listShifts(api: ShiftsApi, query = ''): Promise<Shift[]> {
  const shifts: Shift[] = [];
  for (let pageNumber = 1; ; pageNumber++) {
    const res = await api.list(query, pageNumber);
    expect(res.status(), `GET ${SHIFTS_API}${query} page ${pageNumber}`).toBe(200);
    const { data } = await res.json();
    shifts.push(...data.items);
    if (pageNumber >= data.totalPages) return shifts;
  }
}

/** The shift with this name, found by search (the add response carries no id). */
export async function findShift(api: ShiftsApi, title: string): Promise<Shift> {
  const found = (await listShifts(api, `&search=${encodeURIComponent(title)}`))
    .filter((s) => s.title.toLowerCase() === title.toLowerCase());
  expect(found, `one shift named ${title}`).toHaveLength(1);
  return found[0];
}

/** Adds a shift, expects 201, and records its id for clean-up. */
export async function addShift(api: ShiftsApi, created: number[], body: ShiftBody): Promise<Shift> {
  const res = await api.add(body);
  expect(res.status(), await message(res)).toBe(201);
  const shift = await findShift(api, body.title);
  created.push(shift.id);
  return shift;
}

/** Deactivates every shift a test made, so the next run's times are free (inactive shifts do not block overlap). */
export async function deactivateAll(api: ShiftsApi, ids: number[]): Promise<void> {
  for (const id of ids.splice(0)) await api.setActive(id, false);
}
