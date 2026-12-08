import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prisma, h, calls } = vi.hoisted(() => {
  const calls: string[] = [];
  const track =
    <T>(name: string, impl?: (...a: unknown[]) => T) =>
    (...a: unknown[]) => {
      calls.push(name);
      return impl?.(...a);
    };
  return {
    calls,
    prisma: { $transaction: (fn: (tx: unknown) => unknown) => fn('tx') },
    h: {
      findCuts: vi.fn(),
      findCutById: vi.fn(),
      findCutByName: vi.fn(),
      findTopLevelCategoryIds: vi.fn(),
      insertCut: vi.fn(),
      updateCutRow: vi.fn(),
      setCutCategories: vi.fn(),
      lockCutNames: vi.fn(),
      lockCutRow: vi.fn(),
      deleteCutRow: vi.fn(),
      track,
    },
  };
});
vi.mock('../../lib/db', () => ({ prisma }));
vi.mock('../../prisma/helper/cut', () => h);

import { createCut, deleteCut, listCuts, updateCut } from '../../services/cuts';
import { cutSchema, updateCutSchema } from '../../schema/cut';
import { HttpError } from '../../lib/http';
import type { SessionUser } from '../../lib/auth/session';

const actor: SessionUser = {
  id: 'actor',
  email: 'a@x.com',
  userType: 'admin',
  status: 'active',
  roleId: 'r-sa',
  branchId: null,
  roleScope: 'all_branches',
};
const C1 = '0196f0a0-0000-7000-8000-000000000001';
const C2 = '0196f0a0-0000-7000-8000-000000000002';
const input = (o: Record<string, unknown> = {}) => cutSchema.parse({ name: 'Sliced', feeType: 'per_kg', fee: 20, prepMins: 5, categoryIds: [C1], ...o });
const stored = (o: Record<string, unknown> = {}) => ({ id: 'x', name: 'Sliced', feeType: 'per_kg', feeCents: 2000, _count: { orderItems: 0 }, ...o });

async function failure(p: Promise<unknown>): Promise<HttpError> {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(HttpError);
  return err as HttpError;
}

beforeEach(() => {
  vi.clearAllMocks();
  calls.length = 0;
  h.lockCutNames.mockImplementation(h.track('lockCutNames'));
  h.lockCutRow.mockImplementation(h.track('lockCutRow'));
  h.findCutByName.mockImplementation(h.track('findCutByName', () => null));
  h.findCutById.mockImplementation(h.track('findCutById', () => stored()));
  h.findTopLevelCategoryIds.mockImplementation(async (ids: string[]) => ids);
  h.insertCut.mockResolvedValue({ id: 'new', code: '0001' });
  h.updateCutRow.mockResolvedValue({ id: 'x' });
  h.deleteCutRow.mockResolvedValue({ id: 'x' });
});

describe('listCuts', () => {
  it('list maps rows to CutRow', async () => {
    h.findCuts.mockResolvedValue([
      {
        id: 'x',
        code: '0001',
        name: 'Sliced',
        instructions: null,
        feeType: 'per_kg',
        feeCents: 2000,
        prepMins: 5,
        isActive: true,
        createdAt: new Date('2026-12-09T01:00:00Z'),
        updatedAt: new Date('2026-12-09T02:00:00Z'),
        createdBy: { name: 'Bea', role: { name: 'Super Admin' } },
        updatedBy: null,
        categories: [
          { category: { id: C2, name: 'Pork', isActive: false } },
          { category: { id: C1, name: 'Chicken', isActive: true } },
        ],
      },
    ]);
    expect(await listCuts()).toEqual([
      {
        id: 'x',
        code: '0001',
        name: 'Sliced',
        instructions: null,
        feeType: 'per_kg',
        feeCents: 2000,
        prepMins: 5,
        isActive: true,
        categories: [
          { id: C1, name: 'Chicken', showInApp: true },
          { id: C2, name: 'Pork', showInApp: false },
        ],
        createdAt: '2026-12-09T01:00:00.000Z',
        updatedAt: '2026-12-09T02:00:00.000Z',
        createdByName: 'Super Admin · Bea',
        updatedByName: null,
      },
    ]);
  });
});

describe('createCut', () => {
  it('create stores cents and audit ids', async () => {
    await expect(createCut(actor, input({ fee: 12.5 }))).resolves.toEqual({ id: 'new', code: '0001' });
    const data = h.insertCut.mock.calls[0][0];
    expect(data).toMatchObject({ name: 'Sliced', feeType: 'per_kg', feeCents: 1250, prepMins: 5, isActive: true, createdById: 'actor', updatedById: 'actor' });
    expect(data).not.toHaveProperty('code');
    expect(h.setCutCategories).toHaveBeenCalledWith('new', [C1], 'tx');
  });
  it('free ignores a leftover amount', async () => {
    await createCut(actor, input({ feeType: 'free', fee: 20 }));
    expect(h.insertCut.mock.calls[0][0]).toMatchObject({ feeType: 'free', feeCents: 0 });
  });
  it('name check runs after the lock (create)', async () => {
    await createCut(actor, input());
    expect(calls.indexOf('lockCutNames')).toBeGreaterThanOrEqual(0);
    expect(calls.indexOf('lockCutNames')).toBeLessThan(calls.indexOf('findCutByName'));
  });
  it('duplicate name is 409 and quotes the saved name', async () => {
    h.findCutByName.mockResolvedValue({ id: 'other', name: 'Sliced' });
    const err = await failure(createCut(actor, input({ name: 'sliced' })));
    expect(err.status).toBe(409);
    expect(err.message).toBe('A cut named Sliced already exists');
    expect(err.fields).toEqual({ name: ['A cut named Sliced already exists'] });
  });
  it('rejects a subcategory or unknown category', async () => {
    h.findTopLevelCategoryIds.mockResolvedValue([C1]);
    const err = await failure(createCut(actor, input({ categoryIds: [C1, C2] })));
    expect(err.status).toBe(400);
    expect(err.fields).toEqual({ categoryIds: ['A ticked category was deleted or moved under another. Refresh the page.'] });
    expect(h.insertCut).not.toHaveBeenCalled();
  });
});

describe('updateCut', () => {
  const upd = (o: Record<string, unknown>) => updateCutSchema.parse(o);

  it('update sets updatedById and stores cents', async () => {
    await updateCut(actor, 'x', upd({ fee: 30, prepMins: 0 }));
    expect(h.updateCutRow).toHaveBeenCalledWith('x', { feeCents: 3000, prepMins: 0, updatedById: 'actor' }, 'tx');
  });
  it('update locks the row before reading it', async () => {
    await updateCut(actor, 'x', upd({ fee: 30 }));
    expect(calls.indexOf('lockCutRow')).toBeGreaterThanOrEqual(0);
    expect(calls.indexOf('lockCutRow')).toBeLessThan(calls.indexOf('findCutById'));
  });
  it('update merges fee rules with the stored row (amount 0 on per_kg)', async () => {
    const err = await failure(updateCut(actor, 'x', upd({ fee: 0 })));
    expect(err.fields).toEqual({ fee: ['Enter the add-on amount, or choose Free'] });
  });
  it('update merges fee rules with the stored row (free → per_kg without amount)', async () => {
    h.findCutById.mockResolvedValue(stored({ feeType: 'free', feeCents: 0 }));
    const err = await failure(updateCut(actor, 'x', upd({ feeType: 'per_kg' })));
    expect(err.fields).toEqual({ fee: ['Enter the add-on amount, or choose Free'] });
  });
  it('switching to free stores 0', async () => {
    await updateCut(actor, 'x', upd({ feeType: 'free' }));
    expect(h.updateCutRow.mock.calls[0][1]).toMatchObject({ feeType: 'free', feeCents: 0 });
  });
  it('name check runs after the lock (rename)', async () => {
    await updateCut(actor, 'x', upd({ name: 'Thin sliced' }));
    expect(calls.indexOf('lockCutNames')).toBeLessThan(calls.indexOf('findCutByName'));
    expect(h.findCutByName).toHaveBeenCalledWith('Thin sliced', 'x', 'tx');
  });
  it('update replaces categories only when sent', async () => {
    await updateCut(actor, 'x', upd({ name: 'Thin sliced' }));
    expect(h.setCutCategories).not.toHaveBeenCalled();
    await updateCut(actor, 'x', upd({ categoryIds: [C2] }));
    expect(h.setCutCategories).toHaveBeenCalledWith('x', [C2], 'tx');
  });
  it('update of a missing cut is 404', async () => {
    h.findCutById.mockResolvedValue(null);
    const err = await failure(updateCut(actor, 'x', upd({ name: 'A' })));
    expect(err.status).toBe(404);
    expect(err.message).toBe('This cut was deleted, maybe in another tab.');
  });
});

describe('deleteCut', () => {
  it('delete used on orders is 409 (plural)', async () => {
    h.findCutById.mockResolvedValue(stored({ _count: { orderItems: 3 } }));
    const err = await failure(deleteCut('x'));
    expect(err.status).toBe(409);
    expect(err.code).toBe('IN_USE');
    expect(err.message).toBe('Used on 3 orders. Turn it off instead.');
    expect(h.deleteCutRow).not.toHaveBeenCalled();
  });
  it('delete used on one order is 409 (singular)', async () => {
    h.findCutById.mockResolvedValue(stored({ _count: { orderItems: 1 } }));
    expect((await failure(deleteCut('x'))).message).toBe('Used on 1 order. Turn it off instead.');
  });
  it('delete locks the row before counting', async () => {
    await deleteCut('x');
    expect(calls.indexOf('lockCutRow')).toBeLessThan(calls.indexOf('findCutById'));
  });
  it('unused delete removes the row', async () => {
    await expect(deleteCut('x')).resolves.toEqual({ id: 'x' });
    expect(h.deleteCutRow).toHaveBeenCalledWith('x', 'tx');
  });
  it('missing id is 404', async () => {
    h.findCutById.mockResolvedValue(null);
    expect((await failure(deleteCut('x'))).status).toBe(404);
  });
});
