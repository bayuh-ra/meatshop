import { describe, expect, it } from 'vitest';
import { actorLabel } from '../../lib/actor-label';

describe('actorLabel', () => {
  it('shows role then name', () => expect(actorLabel({ name: 'Bea', role: { name: 'Super Admin' } })).toBe('Super Admin · Bea'));
  it('shows the name alone when the user has no role', () => expect(actorLabel({ name: 'Bea', role: null })).toBe('Bea'));
  it('is null when the user is gone', () => expect(actorLabel(null)).toBeNull());
});
