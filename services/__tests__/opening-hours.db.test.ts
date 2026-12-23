// The per-day opening-hours schedule of a branch, against a real Postgres (the Neon "test" branch).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import { openingHoursSchema, type OpeningDay } from '../../schema/opening-hours';
import { getOpeningHours, saveOpeningHours } from '../opening-hours';

const STAMP = Date.now().toString();
const CODE = `OH${STAMP.slice(-6)}`;
let branchId: string;
let storageId: string;

const session = (userType: SessionUser['userType'], roleScope: SessionUser['roleScope'] = null): SessionUser =>
  ({ id: '00000000-0000-4000-8000-0000000000aa', email: '', userType, status: 'active', roleId: null, branchId: null, roleScope });
const admin = session('super_admin');

const week = (over: Partial<OpeningDay> = {}): OpeningDay[] =>
  [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, closed: weekday === 0, open: '08:00', close: '18:00', ...over }));

beforeAll(async () => {
  const branch = (code: string, type: 'store' | 'storage') =>
    prisma.branch.create({ data: { code, name: `ZZ hours ${code}`, type, phone: '09170000000', status: 'active', deliveryEnabled: true, pickupEnabled: true }, select: { id: true } });
  branchId = (await branch(`${CODE}B`, 'store')).id;
  storageId = (await branch(`${CODE}S`, 'storage')).id;
});
beforeEach(async () => { await prisma.branchHours.deleteMany({ where: { branchId } }); });
afterAll(async () => {
  await prisma.branch.deleteMany({ where: { id: { in: [branchId, storageId] } } });
  await prisma.$disconnect();
});

describe('opening hours', () => {
  it('is empty until a schedule is saved', async () => {
    expect(await getOpeningHours(branchId)).toEqual([]);
  });

  it('saves seven days, sorted, and a second save replaces them', async () => {
    await saveOpeningHours(admin, branchId, { days: week().reverse() });
    expect(await getOpeningHours(branchId)).toEqual(week());
    await saveOpeningHours(admin, branchId, { days: week({ open: '09:30', close: '00:00' }) });
    expect(await getOpeningHours(branchId)).toEqual(week({ open: '09:30', close: '00:00' }));
    expect(await prisma.branchHours.count({ where: { branchId } })).toBe(7);
  });

  it.each([
    ['closing before opening', week({ open: '18:00', close: '08:00' })],
    ['closing when it opens', week({ open: '08:00', close: '08:00' })],
    ['a missing day', week().slice(1)],
    ['a day listed twice', week().map((d) => ({ ...d, weekday: d.weekday === 6 ? 5 : d.weekday }))],
    ['a time that does not exist', week({ open: '25:00' })],
  ])('refuses %s', (_name, days) => {
    expect(openingHoursSchema.safeParse({ days }).success).toBe(false);
  });

  it('is changed only by an all-branches admin', async () => {
    await expect(saveOpeningHours(session('branch_staff', 'own_branch'), branchId, { days: week() })).rejects.toMatchObject({ status: 403 });
    expect(await getOpeningHours(branchId)).toEqual([]);
  });

  it('refuses a storage location and an unknown branch', async () => {
    await expect(saveOpeningHours(admin, storageId, { days: week() })).rejects.toMatchObject({ status: 404 });
    await expect(saveOpeningHours(admin, '00000000-0000-4000-8000-0000000000bb', { days: week() })).rejects.toMatchObject({ status: 404 });
  });
});
