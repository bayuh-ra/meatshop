import { describe, expect, it } from 'vitest';
import { requestPasswordReset, sendVerificationEmail, signInEmail } from 'better-auth/api';
import { AUTH_RATE_LIMIT_RULES } from '../../constants/auth';

// Better Auth only applies a custom rule when its key is the endpoint's real path.
// Some exports are endpoints (have .path), others are factories that return one.
const pathOf = (e: unknown): string => {
  const fn = e as { path?: string } & (() => { path: string });
  return fn.path ?? fn().path;
};
const LOGIN_PATH = pathOf(signInEmail);
const REAL_PATHS = new Set([LOGIN_PATH, pathOf(requestPasswordReset), pathOf(sendVerificationEmail)]);

describe('auth rate-limit rules', () => {
  it('every rule key is a real Better Auth endpoint path', () => {
    for (const key of Object.keys(AUTH_RATE_LIMIT_RULES)) expect(REAL_PATHS).toContain(key);
  });

  it('limits email login to 5 tries per 15 minutes', () => {
    expect(AUTH_RATE_LIMIT_RULES[LOGIN_PATH]).toEqual({ window: 900, max: 5 });
  });
});
