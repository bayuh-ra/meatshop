import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../lib/http';

const requireCustomer = vi.fn();
const findMyAccount = vi.fn();
vi.mock('../../lib/auth/session', () => ({ requireCustomer: () => requireCustomer() }));
vi.mock('../../lib/db', () => ({ prisma: {} }));
vi.mock('../../prisma/helper/customer', () => ({ findMyAccount: (id: string) => findMyAccount(id) }));

import { GET } from '../../app/api/account/me/route';

const ACTOR = { id: 'user-1', userType: 'customer' };
const address = {
  id: 'a1',
  label: 'Home',
  streetAddress: 'Purok 3',
  barangayName: 'Aplaya',
  cityName: 'Digos City',
  provinceName: 'Davao del Sur',
  postalCode: '8002',
  landmark: null,
  latitude: '6.749700',
  longitude: '125.357200',
  isDefault: true,
};
const row = {
  id: 'cust-1',
  firstName: 'Maria',
  lastName: 'Santos',
  mobile: '+639171234567',
  createdAt: new Date('2026-01-02T00:00:00Z'),
  user: { username: 'maria', email: 'maria@example.test' },
  addresses: [address],
};
const get = () => GET(new Request('http://localhost/x'), {});

describe('/api/account/me', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireCustomer.mockResolvedValue(ACTOR);
    findMyAccount.mockResolvedValue(row);
  });

  it("answers the logged-in customer's own saved details", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(findMyAccount).toHaveBeenCalledWith('user-1');
    expect(await res.json()).toEqual({
      account: {
        id: 'cust-1',
        firstName: 'Maria',
        lastName: 'Santos',
        username: 'maria',
        email: 'maria@example.test',
        mobile: '+639171234567',
        createdAt: '2026-01-02T00:00:00.000Z',
        addresses: [
          {
            id: 'a1',
            label: 'Home',
            line: 'Purok 3, Aplaya, Digos City, Davao del Sur, 8002',
            landmark: null,
            lat: 6.7497,
            lng: 125.3572,
            isDefault: true,
          },
        ],
      },
    });
  });

  it.each([
    [401, 'UNAUTHENTICATED'],
    [403, 'FORBIDDEN'],
  ])('answers %i and loads nothing when the login check fails', async (status, code) => {
    requireCustomer.mockRejectedValue(new HttpError(status, code));
    expect((await get()).status).toBe(status);
    expect(findMyAccount).not.toHaveBeenCalled();
  });

  it('answers 404 when the login has no customer record', async () => {
    findMyAccount.mockResolvedValue(null);
    expect((await get()).status).toBe(404);
  });
});
