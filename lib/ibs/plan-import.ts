// Rules for the iBS import, shared by the import screen and the server. No database access here.
// The webapp owns products (Bea, 2026-12-15): the import only adds items it doesn't have yet.
import type { ImportRow } from '../../types/product';

export type StorageType = 'fresh' | 'frozen' | 'shelf';
export type ProductUnit = 'kg' | 'piece' | 'pack' | 'tray';
export type ImportUnit = 'kg' | 'piece';

/** The shop's own categories. An import creates the ones it uses; they can be renamed in Categories. */
export const SHOP_CATEGORIES = ['Beef', 'Pork', 'Chicken', 'Processed', 'Rice', 'Pet food'] as const;
export type ShopCategory = (typeof SHOP_CATEGORIES)[number];

/** ₱1 or less is a cashier shortcut in iBS (GROCERY, LAMAS), not a real price. */
export const PLACEHOLDER_MAX_CENTS = 100;
const MAX_PRICE_CENTS = 100_000_000;
export const MAX_NAME = 80;

const CLASS_CATEGORY: Record<string, ShopCategory> = {
  BEEF: 'Beef', PORK: 'Pork', 'FROZEN JOWL': 'Pork', MANOK: 'Chicken', CHORIZO: 'Processed', RICE: 'Rice', DOGFOOD: 'Pet food',
};
const PROCESSED = /\b(POPPERS?|NUGGETS?|HOT ?DOGS?|CHEESE ?DOGS?|TOCINO|LONGGANISA|CHORIZO|HAM|BACON|BEEFIES|SIOMAI|TAPA)\b/i;
const MEAT: [RegExp, ShopCategory][] = [[/\bBEEF\b/i, 'Beef'], [/\bPORK\b/i, 'Pork'], [/\b(CHICKEN|MANOK)\b/i, 'Chicken']];

const CLASS_STORAGE: Record<string, StorageType> = {
  FROZEN: 'frozen', 'FROZEN JOWL': 'frozen', CHORIZO: 'frozen', 'JMS PRODUCT': 'frozen', RICE: 'shelf', DOGFOOD: 'shelf', GROCERY: 'shelf', LAMAS: 'shelf',
};

const classKey = (posClass: string) => posClass.trim().toUpperCase();

/** First match wins: iBS class, then a processed-food word, then a meat word. Null = staff must pick. */
export function guessCategory(posClass: string, posName: string, priceCents: number | null): ShopCategory | null {
  if (priceCents !== null && priceCents <= PLACEHOLDER_MAX_CENTS) return null;
  const byClass = CLASS_CATEGORY[classKey(posClass)];
  if (byClass) return byClass;
  if (PROCESSED.test(posName)) return 'Processed';
  return MEAT.find(([re]) => re.test(posName))?.[1] ?? null;
}

export function guessStorage(posClass: string): StorageType {
  return CLASS_STORAGE[classKey(posClass)] ?? 'fresh';
}

/** A price in pesos ("290", "290.50", "1,200.00") → centavos, or what is wrong with it. ₱0 is allowed (it means inactive). */
export function parsePrice(text: string): { cents: number } | { problem: string } {
  let t = text.trim();
  if (!t) return { problem: 'Enter a price' };
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replaceAll(',', '');
  if (!/^\d+(\.\d+)?$/.test(t)) return { problem: 'Price is not a number' };
  if (!/^\d+(\.\d{1,2}0*)?$/.test(t)) return { problem: 'Use up to 2 decimals' };
  const cents = Math.round(Number(t) * 100);
  return cents > MAX_PRICE_CENTS ? { problem: 'Use ₱1,000,000 or less' } : { cents };
}

/** What staff can change on the import screen, per item. */
export type RowFields = {
  name: string;
  price: string;
  unit: ImportUnit | null;
  storage: StorageType;
  /** An existing category, or null. */
  categoryId: string | null;
  /** A shop category to create on import; only when categoryId is null. */
  newCategoryName: ShopCategory | null;
};

/** `problems` block the import; `notices` don't. `active` is how the product will be saved. */
export function checkRow(r: RowFields, inactiveInIbs: boolean): { problems: string[]; notices: string[]; active: boolean } {
  const problems: string[] = [];
  const notices: string[] = [];
  const name = r.name.trim();
  if (!name) problems.push('Enter a name');
  else if (name.length > MAX_NAME) problems.push(`Use ${MAX_NAME} characters or fewer for the name`);
  const price = parsePrice(r.price);
  if ('problem' in price) problems.push(price.problem);
  if (!r.unit) problems.push('Pick a UOM');
  const placeholder = 'cents' in price && price.cents <= PLACEHOLDER_MAX_CENTS;
  if (placeholder) notices.push('₱1 or less: imported as inactive');
  if (inactiveInIbs) notices.push('Inactive in iBS: imported as inactive');
  const active = !placeholder && !inactiveInIbs;
  if (active && !r.categoryId && !r.newCategoryName) problems.push('Pick a category');
  return { problems, notices, active };
}

/** One item on the import screen. `flagged` is fixed at the start, so an item doesn't jump groups while it is being fixed. */
export type DraftRow = RowFields & Pick<ImportRow, 'code' | 'posName' | 'inactiveInIbs'> & { include: boolean; flagged: boolean };

/** Turns the server's preview rows into editable rows, matching guesses to existing top-level categories by name. */
export function startRows(rows: ImportRow[], categories: { id: string; name: string; parentId: string | null }[], canCreate: boolean): DraftRow[] {
  const top = new Map(categories.filter((c) => !c.parentId).map((c) => [c.name.trim().toLowerCase(), c.id]));
  return rows.map(({ category, ...r }) => {
    const categoryId = category ? (top.get(category.toLowerCase()) ?? null) : null;
    const draft = { ...r, categoryId, newCategoryName: !categoryId && canCreate ? category : null };
    const { problems, notices } = checkRow(draft, r.inactiveInIbs);
    return { ...draft, include: true, flagged: problems.length + notices.length > 0 };
  });
}

export function peso(cents: number): string {
  return `₱${(cents / 100).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** "RIBS PORK" → "Ribs Pork"; short words (DD, TJ) stay upper case; "10KG" → "10kg". */
export function titleCase(posName: string): string {
  return posName
    .trim()
    .split(/\s+/)
    .map((w) => {
      if (/^\d+(\.\d+)?[a-z]+$/i.test(w)) return w.toLowerCase();
      if (/^[a-z]{1,2}$/i.test(w) && w === w.toUpperCase()) return w;
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    })
    .join(' ');
}
