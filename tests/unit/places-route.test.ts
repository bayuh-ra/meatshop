import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../lib/http';

const requireUser = vi.fn();
const helper = vi.hoisted(() => ({ findRegions: vi.fn(), findRegionPlaces: vi.fn(), findBarangays: vi.fn() }));
vi.mock('../../lib/auth/session', () => ({ requireUser: () => requireUser() }));
vi.mock('../../prisma/helper/place', () => helper);

import { GET } from '../../app/api/places/route';

const get = async (query = '') => GET(new Request(`http://localhost/api/places${query}`), undefined);

describe('/api/places', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireUser.mockResolvedValue({ id: 'u' });
    helper.findRegions.mockResolvedValue([{ code: '11', name: 'Region XI' }]);
    helper.findRegionPlaces.mockResolvedValue({ provinces: [], cities: [] });
    helper.findBarangays.mockResolvedValue([{ code: '1', name: 'Aplaya' }]);
  });

  it('lists regions, then the places of a region, then the barangays of a city', async () => {
    expect(await (await get()).json()).toEqual({ regions: [{ code: '11', name: 'Region XI' }] });
    expect(await (await get('?region=1100000000')).json()).toEqual({ provinces: [], cities: [] });
    expect(helper.findRegionPlaces).toHaveBeenCalledWith('1100000000');
    expect(await (await get('?city=1102403000')).json()).toEqual({ barangays: [{ code: '1', name: 'Aplaya' }] });
    expect(helper.findBarangays).toHaveBeenCalledWith('1102403000');
  });

  it('needs a login', async () => {
    requireUser.mockRejectedValue(new HttpError(401, 'UNAUTHENTICATED'));
    expect((await get()).status).toBe(401);
    expect(helper.findRegions).not.toHaveBeenCalled();
  });
});
