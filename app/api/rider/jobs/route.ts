import { requireRider } from '../../../../lib/auth/rider';
import { withApi } from '../../../../lib/http';
import { listMyJobs } from '../../../../services/rider-app';

export const GET = withApi(async () => Response.json({ jobs: await listMyJobs(await requireRider()) }));
