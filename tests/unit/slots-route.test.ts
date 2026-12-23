import { beforeEach, describe, expect, it, vi } from 'vitest';

const listSlots = vi.fn();
vi.mock('../../lib/db', () => ({ prisma: {} }));
vi.mock('../../lib/orders/slots', () => ({ listSlots: (...args: unknown[]) => listSlots(...args) }));

import { GET } from '../../app/api/orders/slots/route';

const BRANCH = '0192f0a0-0000-7000-8000-000000000002';
const get = (query: string) => GET(new Request(`http://localhost/api/orders/slots?${query}`), {});

describe('/api/orders/slots', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listSlots.mockResolvedValue([]);
  });

  it('is public and lists the slots of a branch', async () => {
    const res = await get(`branchId=${BRANCH}&fulfillment=pickup`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ slots: [] });
    expect(listSlots).toHaveBeenCalledWith(BRANCH, 'pickup', expect.any(Date));
  });

  it.each(['fulfillment=pickup', `branchId=${BRANCH}&fulfillment=drone`, 'branchId=x&fulfillment=pickup'])('refuses %s', async (query) => {
    expect((await get(query)).status).toBe(400);
    expect(listSlots).not.toHaveBeenCalled();
  });
});
