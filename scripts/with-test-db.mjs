// Runs a command against the Neon "test" branch instead of the app's database:
//   node scripts/with-test-db.mjs <command…>
// Reads TEST_DATABASE_URL (and the e2e admin) from .env.test.local and refuses the production endpoint.
import { spawn } from 'node:child_process';
import { config } from 'dotenv';

config({ path: '.env.test.local', quiet: true });
const PRODUCTION_ENDPOINT = 'ep-misty-credit-biqqi1z6';
const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error('TEST_DATABASE_URL is not set (.env.test.local).');
if (url.includes(PRODUCTION_ENDPOINT)) throw new Error('TEST_DATABASE_URL points at production. Refusing to run.');

// RESEND_API_KEY is emptied so test runs never send real emails (they are logged to the console instead).
// Next.js keeps a variable that is already set, even an empty one, over the value in .env.local.
const env = { ...process.env, DATABASE_URL: url, DIRECT_URL: url, RESEND_API_KEY: '', SUPER_ADMIN_EMAIL: process.env.E2E_ADMIN_EMAIL, SUPER_ADMIN_USERNAME: process.env.E2E_ADMIN_USERNAME, SUPER_ADMIN_PASSWORD: process.env.E2E_ADMIN_PASSWORD };
const [cmd, ...args] = process.argv.slice(2);
const child = spawn(cmd, args, { env, stdio: 'inherit', shell: true });
child.on('exit', (code) => process.exit(code ?? 1));
