import { describe, expect, it } from 'vitest';
import { parseCounted, stepCounted } from '../../lib/count-lines';

describe('parseCounted', () => {
  it('tells blank, valid and wrong input apart', () => {
    expect(parseCounted('kg', ' ')).toBeNull();
    expect(parseCounted('kg', '1.25')).toBe(1250);
    expect(parseCounted('pack', '0')).toBe(0);
    expect(parseCounted('pack', '1.5')).toBeUndefined();
  });
});

describe('stepCounted', () => {
  it('fills in the start quantity on the first tap', () => {
    expect(stepCounted('kg', '', 1, 12500)).toBe('12.5');
    expect(stepCounted('pack', '', -1, 24)).toBe('24');
  });

  it('moves half a kilo or one piece, never below 0', () => {
    expect(stepCounted('kg', '12.5', 1, 0)).toBe('13');
    expect(stepCounted('kg', '0.2', -1, 0)).toBe('0');
    expect(stepCounted('pack', '24', -1, 0)).toBe('23');
  });

  it('leaves a typing mistake alone', () => {
    expect(stepCounted('pack', '2x', 1, 0)).toBe('2x');
  });
});
