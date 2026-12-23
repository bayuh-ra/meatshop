import { requireRider } from '../../../../lib/auth/rider';
import { withApi } from '../../../../lib/http';
import { getEarnings } from '../../../../services/rider-app';

export const GET = withApi(async () => Response.json({ earnings: await getEarnings(await requireRider()) }));
