// Locks and cascades in cuts, checked against a real Postgres (the Neon "test" branch).
// Everything created here is named "ZZ dbtest …" and removed in afterAll.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/db';
import { HttpError } from '../../lib/http';
import type { SessionUser } from '../../lib/auth/session';
import { createCut, listCuts } from '../../services/cuts';
import { createCategory, deleteCategory, updateCategory } from '../../services/categories';
import { categorySchema, updateCategorySchema } from '../../schema/category';
import { cutSchema } from '../../schema/cut';
import { findTopLevelCategoryIds, setCutCategories } from '../../prisma/helper/cut';
import { lockCategoryRow } from '../../prisma/helper/category';

const TAG = `ZZ dbtest ${Date.now()}`;
let actor: SessionUser;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** A promise plus a flag that turns true once it settles. */
function watch<T>(p: Promise<T>) {
  const w = { settled: false, result: p.then((v) => { w.settled = true; return v; }, (e: unknown) => { w.settled = true; throw e; }) };
  return w;
}
function gate() {
  let open!: () => void;
  const opened = new Promise<void>((r) => (open = r));
  return { opened, open };
}
async function failure(p: Promise<unknown>): Promise<HttpError> {
  const err = await p.then(() => null, (e: unknown) => e);
  expect(err).toBeInstanceOf(HttpError);
  return err as HttpError;
}

const newCategory = async (name: string) =>
  (await createCategory(actor, categorySchema.parse({ name: `${TAG} ${name}`, color: '#123456', showInApp: true, coldChainRequired: false }))).id;
const newCut = (name: string, categoryIds: string[]) =>
  createCut(actor, cutSchema.parse({ name: `${TAG} ${name}`, feeType: 'free', fee: '', prepMins: 0, categoryIds }));

beforeAll(async () => {
  const u = await prisma.user.findFirstOrThrow({ where: { userType: 'super_admin' }, select: { id: true, email: true, roleId: true } });
  actor = { id: u.id, email: u.email, userType: 'super_admin', status: 'active', roleId: u.roleId, branchId: null, roleScope: 'all_branches' };
});

afterAll(async () => {
  await prisma.cutOption.deleteMany({ where: { name: { startsWith: TAG } } });
  await prisma.category.deleteMany({ where: { name: { startsWith: TAG }, parentId: { not: null } } });
  await prisma.category.deleteMany({ where: { name: { startsWith: TAG } } });
  await prisma.$disconnect();
});

describe('cuts against a real database', () => {
  it('a category move waits for a cut save holding it, then refuses', async () => {
    const parent = await newCategory('Parent A');
    const target = await newCategory('Target A');
    const cut = await newCut('Race A', [parent]);
    const locked = gate();
    const release = gate();

    // A cut save that has checked the category (and holds it) but not yet linked it.
    const save = prisma.$transaction(async (tx) => {
      expect(await findTopLevelCategoryIds([target], tx)).toEqual([target]);
      locked.open();
      await release.opened;
      await setCutCategories(cut.id, [target], tx);
    });
    await locked.opened;

    const move = watch(updateCategory(actor, target, updateCategorySchema.parse({ parentId: parent })));
    await wait(800);
    expect(move.settled).toBe(false); // blocked by the cut save's lock

    release.open();
    await save;
    const err = await failure(move.result);
    expect(err.fields).toEqual({ parentId: ['Cuts are offered on it. Untick it in Cuts first.'] });
  });

  it('a cut save waits for a category move in progress, then refuses', async () => {
    const parent = await newCategory('Parent B');
    const target = await newCategory('Target B');
    const moved = gate();
    const release = gate();

    // A category move that holds its row and has changed the parent, not yet committed.
    const move = prisma.$transaction(async (tx) => {
      await lockCategoryRow(target, tx);
      await tx.category.update({ where: { id: target }, data: { parentId: parent } });
      moved.open();
      await release.opened;
    });
    await moved.opened;

    const save = watch(newCut('Race B', [target]));
    await wait(800);
    expect(save.settled).toBe(false); // waiting for the move

    release.open();
    await move;
    const err = await failure(save.result);
    expect(err.fields).toEqual({ categoryIds: ['A ticked category was deleted or moved under another. Refresh the page.'] });
  });

  it('two saves with the same name: one wins, the other gets 409', async () => {
    const cat = await newCategory('Names');
    const results = await Promise.allSettled([newCut('Twin', [cat]), newCut('twin', [cat])]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const lost = results.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect((lost.reason as HttpError).status).toBe(409);
  });

  it('deleting a category removes it from cuts and keeps the cut', async () => {
    const keep = await newCategory('Keep');
    const gone = await newCategory('Gone');
    const { id } = await newCut('Cascade', [keep, gone]);
    await deleteCategory(gone);
    const row = (await listCuts()).find((c) => c.id === id);
    expect(row?.categories.map((c) => c.id)).toEqual([keep]);
  });
});
