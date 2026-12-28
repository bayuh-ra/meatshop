// Points the app's Prisma client at the Neon "test" branch before any app code loads.
import { config } from 'dotenv';

config({ path: '.env.local', quiet: true });
config({ path: '.env.test.local', override: true, quiet: true });

const PRODUCTION_ENDPOINT = 'ep-misty-credit-biqqi1z6';
const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error('TEST_DATABASE_URL is not set (.env.test.local). Real-database tests need the Neon "test" branch.');
if (url.includes(PRODUCTION_ENDPOINT)) throw new Error('TEST_DATABASE_URL points at production. Refusing to run.');

process.env.DATABASE_URL = url;
process.env.DIRECT_URL = url;
// Never send real email from tests: without a key, messages are printed to the console.
process.env.RESEND_API_KEY = '';
