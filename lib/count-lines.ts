import { fromBaseUnits, toCountedUnits } from '../schema/inventory';
import type { CountLine } from '../types/inventory';

type Unit = CountLine['unit'];

/** The typed quantity in base units, null when blank, undefined when it is not a valid quantity. */
export function parseCounted(unit: Unit, text: string): number | null | undefined {
  if (text.trim() === '') return null;
  try {
    return toCountedUnits(unit, text);
  } catch {
    return undefined;
  }
}

/** The − and + buttons: half a kilo or one piece. The first tap on a blank box fills in `start`. */
export function stepCounted(unit: Unit, text: string, by: 1 | -1, start: number): string {
  const now = parseCounted(unit, text);
  if (now === undefined) return text;
  return fromBaseUnits(unit, now === null ? start : Math.max(0, now + by * (unit === 'kg' ? 500 : 1)));
}
