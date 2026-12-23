import { requireUser } from '../../../lib/auth/session';
import { withApi } from '../../../lib/http';
import { findBarangays, findRegionPlaces, findRegions } from '../../../prisma/helper/place';

/** Choices for the address dropdowns: all regions, ?region= its provinces and cities, ?city= its barangays. */
export const GET = withApi(async (req) => {
  await requireUser();
  const query = new URL(req.url).searchParams;
  const city = query.get('city');
  if (city) return Response.json({ barangays: await findBarangays(city) });
  const region = query.get('region');
  if (region) return Response.json(await findRegionPlaces(region));
  return Response.json({ regions: await findRegions() });
});
