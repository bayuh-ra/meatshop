// Username rules checked against a real Postgres (the Neon "test" branch).
// Users created here use usernames starting with "zzdbt" and are removed in afterAll.
import { afterAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/db';
import { HttpError } from '../../lib/http';
import { createUserWithPassword } from '../../lib/auth/create-user';
import { auth } from '../../lib/auth/auth';

const RUN = Date.now().toString(36).slice(-6);
const uname = (s: string) => `zzdbt${s}${RUN}`;
const mail = (s: string) => `zzdbt-${s}-${RUN}@example.test`;
const base = { password: 'Correct-horse-9', name: 'ZZ dbtest', userType: 'customer' as const };

async function failure(p: Promise<unknown>): Promise<HttpError> {
  const err = await p.then(() => null, (e: unknown) => e);
  expect(err).toBeInstanceOf(HttpError);
  return err as HttpError;
}

afterAll(async () => {
  const users = await prisma.user.findMany({ where: { email: { startsWith: 'zzdbt-' } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  await prisma.session.deleteMany({ where: { userId: { in: ids } } });
  await prisma.account.deleteMany({ where: { userId: { in: ids } } });
  await prisma.customer.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.$disconnect();
});

describe('usernames on the real database', () => {
  it('saves the username lowercase', async () => {
    const { userId } = await createUserWithPassword({ ...base, email: mail('a'), username: uname('A').toUpperCase() });
    const row = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { username: true } });
    expect(row.username).toBe(uname('a'));
  });

  it('refuses a second account with the same username, in any letter case', async () => {
    await createUserWithPassword({ ...base, email: mail('b1'), username: uname('b') });
    const err = await failure(createUserWithPassword({ ...base, email: mail('b2'), username: uname('B').toUpperCase() }));
    expect(err.status).toBe(409);
    expect(err.code).toBe('USERNAME_TAKEN');
    expect(await prisma.user.count({ where: { email: mail('b2') } })).toBe(0);
  });

  it('still reports a taken email as EMAIL_TAKEN', async () => {
    await createUserWithPassword({ ...base, email: mail('c'), username: uname('c1') });
    const err = await failure(createUserWithPassword({ ...base, email: mail('c'), username: uname('c2') }));
    expect(err.code).toBe('EMAIL_TAKEN');
  });

  it('the database itself rejects a username in the wrong format', async () => {
    const { userId } = await createUserWithPassword({ ...base, email: mail('d'), username: uname('d') });
    await expect(prisma.user.update({ where: { id: userId }, data: { username: '1bad name' } })).rejects.toThrow();
  });
});

describe('Login through Better Auth', () => {
  // Login limits are per IP and kept in the database, so each run uses its own address.
  const IP = `10.${1 + Math.floor(Math.random() * 250)}.${1 + Math.floor(Math.random() * 250)}.${1 + Math.floor(Math.random() * 250)}`;
  const post = (path: string, body: unknown) =>
    auth.handler(new Request(`${process.env.BETTER_AUTH_URL}/api/auth${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: process.env.BETTER_AUTH_URL!, 'x-forwarded-for': IP },
      body: JSON.stringify(body),
    }));

  it('logs in a verified user with username + password, in any letter case', async () => {
    await createUserWithPassword({ ...base, email: mail('e'), username: uname('e'), emailVerified: true });
    const res = await post('/sign-in/username', { username: uname('E').toUpperCase(), password: base.password });
    expect(res.status).toBe(200);
  });

  it('refuses a wrong password', async () => {
    await createUserWithPassword({ ...base, email: mail('f'), username: uname('f'), emailVerified: true });
    const res = await post('/sign-in/username', { username: uname('f'), password: 'Wrong-horse-9' });
    expect(res.status).toBe(401);
  });

  it('email + password login is switched off', async () => {
    await createUserWithPassword({ ...base, email: mail('g'), username: uname('g'), emailVerified: true });
    const res = await post('/sign-in/email', { email: mail('g'), password: base.password });
    expect(res.status).toBe(404);
  });

  it('answers whether a username is free', async () => {
    await createUserWithPassword({ ...base, email: mail('h'), username: uname('h') });
    expect(await (await post('/is-username-available', { username: uname('h') })).json()).toEqual({ available: false });
    expect(await (await post('/is-username-available', { username: uname('free') })).json()).toEqual({ available: true });
  });
});
