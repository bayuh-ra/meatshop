import { describe, expect, it } from 'vitest';
import { formatFee } from '../../app/internal/catalog/cuts/_components/cut-format';

describe('formatFee', () => {
  it('shows Free for a free cut', () => expect(formatFee('free', 0)).toBe('Free'));
  it('shows whole pesos per kg', () => expect(formatFee('per_kg', 2000)).toBe('+ ₱20/kg'));
  it('shows centavos per piece', () => expect(formatFee('per_piece', 1250)).toBe('+ ₱12.50/pc'));
  it('groups thousands', () => expect(formatFee('per_kg', 150000)).toBe('+ ₱1,500/kg'));
});
