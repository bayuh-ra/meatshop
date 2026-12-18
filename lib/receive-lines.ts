import { toBaseUnits, toCents } from '../schema/inventory';
import type { StockRow } from '../types/inventory';

/** One product being received, as typed. `key` stays the same while lines are added or removed. */
export type ReceiveLine = { key: number; branchProductId: string; quantity: string; unitCost: string; expiryDate: string; batchCode: string };

type Product = Pick<StockRow, 'branchProductId' | 'name' | 'sku' | 'barcode' | 'unit'>;

const clean = (s: string) => s.trim().toLowerCase();

/** Products whose name, item code or barcode contains every typed word. */
export function searchProducts<P extends Product>(products: P[], query: string): P[] {
  const words = clean(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return products.filter((p) => {
    const text = `${p.name} ${p.sku} ${p.barcode ?? ''}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** Products with exactly this barcode or item code. More than one when two products share a barcode. */
export function matchCode<P extends Product>(products: P[], code: string): P[] {
  const c = clean(code);
  return c ? products.filter((p) => clean(p.barcode ?? '') === c || clean(p.sku) === c) : [];
}

/** A long number is a scan: it must match exactly, so a wrong product is never picked by a partial match. */
export const looksLikeBarcode = (text: string) => /^\d{6,}$/.test(text.trim());

export const newLine = (key: number, p: Product): ReceiveLine => ({
  key,
  branchProductId: p.branchProductId,
  quantity: p.unit === 'kg' ? '' : '1',
  unitCost: '',
  expiryDate: '',
  batchCode: '',
});

/** Puts a product on top of the list. If it is already there, counted items go up by 1 and weighed ones are left to type. */
export function addProduct(lines: ReceiveLine[], p: Product): { lines: ReceiveLine[]; key: number; isRepeat: boolean } {
  const old = lines.find((l) => l.branchProductId === p.branchProductId);
  if (!old) {
    const key = nextKey(lines);
    return { lines: [newLine(key, p), ...lines], key, isRepeat: false };
  }
  if (p.unit === 'kg' || !/^\d*$/.test(old.quantity.trim())) return { lines, key: old.key, isRepeat: true };
  const quantity = String(Number(old.quantity.trim()) + 1);
  return { lines: lines.map((l) => (l === old ? { ...l, quantity } : l)), key: old.key, isRepeat: true };
}

/** A second batch of the same product (another expiry date), right below the first. */
export function addBatch(lines: ReceiveLine[], line: ReceiveLine): { lines: ReceiveLine[]; key: number } {
  const key = nextKey(lines);
  return { lines: lines.flatMap((l) => (l === line ? [l, { ...l, key, quantity: '', expiryDate: '', batchCode: '' }] : [l])), key };
}

const nextKey = (lines: ReceiveLine[]) => Math.max(0, ...lines.map((l) => l.key)) + 1;

/** Line cost in cents, or null while the quantity or cost is not usable yet. Weighed stock is costed per kg. */
export function lineTotalCents(l: ReceiveLine, unit: StockRow['unit']): number | null {
  try {
    return Math.round((toBaseUnits(unit, l.quantity) * toCents(l.unitCost)) / (unit === 'kg' ? 1000 : 1));
  } catch {
    return null;
  }
}

/** What is wrong with a line, per field. Empty when it can be saved. */
export function lineErrors(l: ReceiveLine, unit: StockRow['unit'], receivedDay: string): Partial<Record<'quantity' | 'unitCost' | 'expiryDate', string>> {
  const errors: ReturnType<typeof lineErrors> = {};
  try {
    toBaseUnits(unit, l.quantity);
  } catch (err) {
    errors.quantity = (err as Error).message;
  }
  try {
    toCents(l.unitCost);
  } catch (err) {
    errors.unitCost = (err as Error).message;
  }
  if (!l.expiryDate) errors.expiryDate = 'Enter the expiry date';
  else if (receivedDay && l.expiryDate < receivedDay) errors.expiryDate = 'Expiry date is in the past';
  return errors;
}
