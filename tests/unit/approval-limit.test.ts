import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ findShopSetting: vi.fn(), saveShopSetting: vi.fn() }));
vi.mock('../../lib/db', () => ({ prisma: {} }));
vi.mock('../../prisma/helper/setting', () => ({ findShopSetting: h.findShopSetting, saveShopSetting: h.saveShopSetting }));

import { DEFAULT_APPROVAL_LIMIT_CENTS, limitPeso, needsApproval, receiveRule } from '../../lib/receiving-approval';
import { getApprovalLimitCents, saveApprovalLimit } from '../../services/inventory/approval-limit';
import type { SessionUser } from '../../lib/auth/session';

const admin = { id: 'a', userType: 'admin', status: 'active', roleScope: 'all_branches', branchId: null } as unknown as SessionUser;
const staff = { id: 's', userType: 'branch_staff', status: 'active', roleScope: 'own_branch', branchId: 'b' } as unknown as SessionUser;

describe('needsApproval', () => {
  it('waits only when the total is over the limit', () => {
    expect(needsApproval(2_000_000, 2_000_000)).toBe(false);
    expect(needsApproval(2_000_001, 2_000_000)).toBe(true);
    expect(needsApproval(1, 0)).toBe(true);
    // 0 means every delivery waits, even a free one.
    expect(needsApproval(0, 0)).toBe(true);
  });
});

describe('approval limit', () => {
  beforeEach(() => vi.clearAllMocks());

  it('defaults to ₱20,000 when nothing is saved or the saved value is broken', async () => {
    expect(DEFAULT_APPROVAL_LIMIT_CENTS).toBe(2_000_000);
    h.findShopSetting.mockResolvedValue(null);
    expect(await getApprovalLimitCents()).toBe(2_000_000);
    h.findShopSetting.mockResolvedValue('lots');
    expect(await getApprovalLimitCents()).toBe(2_000_000);
    h.findShopSetting.mockResolvedValue(-5);
    expect(await getApprovalLimitCents()).toBe(2_000_000);
  });

  it('reads a saved limit', async () => {
    h.findShopSetting.mockResolvedValue(2_500_000);
    expect(await getApprovalLimitCents()).toBe(2_500_000);
  });

  it('saves whole pesos as cents for an all-branches admin', async () => {
    expect(await saveApprovalLimit(admin, { limit: '25000' })).toEqual({ limitCents: 2_500_000 });
    expect(h.saveShopSetting).toHaveBeenCalledWith('receiving_approval_over_cents', 2_500_000, 'a');
    expect(await saveApprovalLimit(admin, { limit: '0' })).toEqual({ limitCents: 0 });
  });

  it('refuses branch staff', async () => {
    await expect(saveApprovalLimit(staff, { limit: '25000' })).rejects.toMatchObject({ status: 403 });
    expect(h.saveShopSetting).not.toHaveBeenCalled();
  });

  it('refuses amounts that are not whole pesos from 0 to 10,000,000', async () => {
    for (const limit of ['-1', '10000001', '1.5', '', 'abc']) {
      await expect(saveApprovalLimit(admin, { limit })).rejects.toMatchObject({ name: 'ZodError' });
    }
    expect(h.saveShopSetting).not.toHaveBeenCalled();
  });
});

describe('limit copy', () => {
  it('shows whole pesos without decimals', () => {
    expect(limitPeso(2_000_000)).toBe('₱20,000');
    expect(limitPeso(0)).toBe('₱0');
  });
  it('the Receive page rule line follows the total', () => {
    expect(receiveRule(2_000_000, 2_000_000)).toBe('Up to ₱20,000: stock is added right away.');
    expect(receiveRule(2_000_001, 2_000_000)).toBe('Over ₱20,000: saved for approval, stock is added once approved.');
  });
});
