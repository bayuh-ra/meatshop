import { describe, expect, it } from 'vitest';
import { ApiError, refusalMessage } from '../api-client';

describe('refusalMessage', () => {
  it('shows what the server said about a refused request', () => {
    expect(refusalMessage(new ApiError(400, 'VALIDATION', 'Record one branch at a time'))).toBe('Record one branch at a time');
  });

  it('falls back to the usual wording when there is no sentence to show', () => {
    expect(refusalMessage(new ApiError(400, 'VALIDATION'))).toBe('Something went wrong. Please try again.');
    expect(refusalMessage(new ApiError(500, 'INTERNAL', 'stack trace'))).toBe('Something went wrong. Please try again.');
  });
});
