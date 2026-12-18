// The shop-wide amount over which a delivery waits for approval. Only all-branch admins may change it.
import type { SessionUser } from '../../lib/auth/session';
import { HttpError } from '../../lib/http';
import { APPROVAL_LIMIT_KEY, DEFAULT_APPROVAL_LIMIT_CENTS } from '../../lib/receiving-approval';
import { findShopSetting, saveShopSetting } from '../../prisma/helper/setting';
import { approvalLimitSchema, type ApprovalLimitInput } from '../../schema/inventory';
import { SCOPE_RANK, actorRank } from '../access/shared';

export async function getApprovalLimitCents(): Promise<number> {
  const saved = await findShopSetting(APPROVAL_LIMIT_KEY);
  return typeof saved === 'number' && Number.isInteger(saved) && saved >= 0 ? saved : DEFAULT_APPROVAL_LIMIT_CENTS;
}

export async function saveApprovalLimit(actor: SessionUser, input: ApprovalLimitInput): Promise<{ limitCents: number }> {
  if (actorRank(actor) < SCOPE_RANK.all_branches) throw new HttpError(403, 'FORBIDDEN', 'Only Admins can change the approval limit');
  const { limit } = approvalLimitSchema.parse(input);
  const limitCents = limit * 100;
  await saveShopSetting(APPROVAL_LIMIT_KEY, limitCents, actor.id);
  return { limitCents };
}
