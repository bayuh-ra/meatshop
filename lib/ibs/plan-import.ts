import type { IbsItem, RowError } from './parse-items';

// Works out what an iBS import would do, without touching the database.
// iBS owns: POS name, price, unit, active, senior/PWD discount flag, tax code, barcode.
// Category and storage come from the class map and are set on create only.

export type StorageType = 'fresh' | 'frozen' | 'shelf';
export type ProductUnit = 'kg' | 'piece' | 'pack' | 'tray';

export type ExistingProduct = {
  id: string;
  sku: string;
  posName: string;
  unit: ProductUnit;
  /** Price on the branch rows (all equal after an import); null when the product has no branch rows. */
  priceCents: number | null;
  posTaxCode: string | null;
  isActive: boolean;
  specialDiscountEligible: boolean;
  barcode: string | null;
  /** Online at any branch. */
  online: boolean;
};

export type ClassMap = {
  posClass: string;
  categoryId: string | null;
  storage: StorageType | null;
  skip: boolean;
  /** Create (or reuse) a top-level category with this name on save; ignored when categoryId is set. */
  newCategoryName?: string;
};

export type FieldChange = {
  field: 'posName' | 'price' | 'unit' | 'active' | 'seniorDiscount' | 'tax' | 'barcode';
  from: string;
  to: string;
};

export type ImportPlan = {
  create: IbsItem[];
  update: { id: string; item: IbsItem; changes: FieldChange[]; unitChanged: boolean }[];
  unchanged: number;
  skipped: IbsItem[];
  errors: RowError[];
  goOffline: { id: string; sku: string; reason: 'price_zero' | 'inactive' }[];
  warnings: { sku: string; message: string }[];
  notInFile: { id: string; sku: string }[];
  unmappedClasses: string[];
};

const PLACEHOLDER_MAX_CENTS = 100;

export function peso(cents: number): string {
  return `₱${(cents / 100).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const yesNo = (b: boolean) => (b ? 'Yes' : 'No');
const text = (v: string | null) => v ?? '—';

/** True when the class map lets items of this class be imported. */
export function isMapped(map: ClassMap | undefined): boolean {
  return !!map && (map.skip || (map.categoryId !== null && map.storage !== null));
}

function diff(cur: ExistingProduct, it: IbsItem): FieldChange[] {
  const out: FieldChange[] = [];
  const add = (field: FieldChange['field'], from: string, to: string) => { if (from !== to) out.push({ field, from, to }); };
  add('posName', cur.posName, it.posName);
  if (cur.priceCents !== it.priceCents) out.push({ field: 'price', from: cur.priceCents === null ? '—' : peso(cur.priceCents), to: peso(it.priceCents) });
  add('unit', cur.unit, it.unit);
  add('active', yesNo(cur.isActive), yesNo(it.active));
  add('seniorDiscount', yesNo(cur.specialDiscountEligible), yesNo(it.seniorDiscount));
  add('tax', text(cur.posTaxCode), text(it.taxCode));
  add('barcode', text(cur.barcode), text(it.barcode));
  return out;
}

export function planImport(items: IbsItem[], errors: RowError[], existing: ExistingProduct[], maps: ClassMap[]): ImportPlan {
  const mapOf = new Map(maps.map((m) => [m.posClass, m]));
  const bySku = new Map(existing.map((p) => [p.sku, p]));
  const plan: ImportPlan = {
    create: [], update: [], unchanged: 0, skipped: [], errors, goOffline: [], warnings: [], notInFile: [], unmappedClasses: [],
  };
  const unmapped = new Set<string>();

  for (const it of items) {
    const map = mapOf.get(it.posClass);
    if (!isMapped(map)) unmapped.add(it.posClass);
    if (map?.skip) { plan.skipped.push(it); continue; }

    if (it.priceCents > 0 && it.priceCents <= PLACEHOLDER_MAX_CENTS) {
      plan.warnings.push({ sku: it.code, message: `Price ${peso(it.priceCents)} looks like a placeholder` });
    }

    const cur = bySku.get(it.code);
    if (!cur) { plan.create.push(it); continue; }

    const changes = diff(cur, it);
    const unitChanged = cur.unit !== it.unit;
    if (unitChanged) plan.warnings.push({ sku: it.code, message: `Unit changes from ${cur.unit} to ${it.unit}; weight settings will be cleared` });
    if (changes.length) plan.update.push({ id: cur.id, item: it, changes, unitChanged });
    else plan.unchanged++;

    if (cur.online && it.priceCents === 0) plan.goOffline.push({ id: cur.id, sku: it.code, reason: 'price_zero' });
    else if (cur.online && !it.active) plan.goOffline.push({ id: cur.id, sku: it.code, reason: 'inactive' });
  }

  const present = new Set([...items.map((i) => i.code), ...errors.flatMap((e) => (e.code ? [e.code] : []))]);
  plan.notInFile = existing.filter((p) => !present.has(p.sku)).map((p) => ({ id: p.id, sku: p.sku }));
  plan.unmappedClasses = [...unmapped].sort();
  return plan;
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
