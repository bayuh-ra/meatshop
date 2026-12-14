// Public: remembers which branch a shopper browses (cookie shop_branch). No login needed.
import { NextResponse } from 'next/server';
import { HttpError, withApi } from '../../../../lib/http';
import { SHOP_BRANCH_COOKIE, shopBranchSchema } from '../../../../schema/shop';
import { listOfferedBranches } from '../../../../services/shop';

const ONE_YEAR = 60 * 60 * 24 * 365;

export const POST = withApi(async (req) => {
  const { branchId } = shopBranchSchema.parse(await req.json().catch(() => ({})));
  const offered = await listOfferedBranches();
  if (!offered.some((b) => b.id === branchId)) throw new HttpError(404, 'NOT_FOUND', 'Branch not found');
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SHOP_BRANCH_COOKIE, branchId, { maxAge: ONE_YEAR, path: '/', httpOnly: true, sameSite: 'lax' });
  return res;
});
