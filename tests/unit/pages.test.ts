import { describe, it, expect } from 'vitest';
import { pageUpdateSchema, pageSlugSchema, PAGE_SLUGS } from '../../schema/pages';
import { registerSchema } from '../../schema/auth';

const validRegister = {
  email: 'x@example.com',
  username: 'juan123',
  password: 'password1',
  confirmPassword: 'password1',
  firstName: 'Juan',
  lastName: 'Cruz',
  mobile: '09171234567',
  acceptedTerms: true,
};

describe('pageUpdateSchema', () => {
  it('rejects an empty title', () => {
    expect(pageUpdateSchema.safeParse({ title: '', body: 'x' }).success).toBe(false);
  });
  it('accepts a valid update', () => {
    expect(pageUpdateSchema.safeParse({ title: 'Terms', body: '# Hi' }).success).toBe(true);
  });
  it('strips requiresAcceptance — a silent save can never flip the required set', () => {
    const parsed = pageUpdateSchema.parse({ title: 'Terms', body: '# Hi', requiresAcceptance: true });
    expect('requiresAcceptance' in parsed).toBe(false);
  });
});

describe('pageSlugSchema', () => {
  it('exposes the five fixed slugs', () => {
    expect([...PAGE_SLUGS]).toEqual(['terms', 'privacy', 'faq', 'about', 'contact']);
  });
  it('rejects an unknown slug', () => {
    expect(pageSlugSchema.safeParse('pricing').success).toBe(false);
  });
  it('accepts a known slug', () => {
    expect(pageSlugSchema.safeParse('terms').success).toBe(true);
  });
});

describe('registerSchema acceptedTerms', () => {
  it('rejects when acceptedTerms is false', () => {
    expect(registerSchema.safeParse({ ...validRegister, acceptedTerms: false }).success).toBe(false);
  });
  it('rejects when acceptedTerms is missing', () => {
    const { acceptedTerms, ...rest } = validRegister;
    void acceptedTerms;
    expect(registerSchema.safeParse(rest).success).toBe(false);
  });
  it('accepts when acceptedTerms is true', () => {
    expect(registerSchema.safeParse(validRegister).success).toBe(true);
  });
});
