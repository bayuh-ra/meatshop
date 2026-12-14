import { createHash } from 'node:crypto';
import { HttpError } from '../http';

// Reads an iBS POS item export (SQLyog "Export as CSV" of `SELECT * FROM mydinein.inv_refitem`, column names ticked).
// Real exports are tab-separated plain ASCII; comma CSV, a UTF-8 BOM, 1/0 booleans and Windows-1252 text are also accepted.

export type IbsItem = {
  code: string;
  posName: string;
  posClass: string;
  unit: 'kg' | 'piece';
  priceCents: number;
  taxCode: string | null;
  active: boolean;
  seniorDiscount: boolean;
  barcode: string | null;
  reorder: number;
  /** 1-based line in the file (header = 1). */
  line: number;
};

export type RowError = { line: number; code: string | null; message: string };

/** Class key for items with no iBS class, so they can be mapped or skipped like any other class. */
export const NO_CLASS = '(NO CLASS)';

export const MAX_ROWS = 5000;

const COLUMNS = {
  code: 'xcode',
  posName: 'xname',
  posClass: 'class',
  price: 'fprice',
  unit: 'puom_id',
  tax: 'tax',
  active: 'active',
  seniorDiscount: 'withsc',
  barcode: 'barcode',
  reorder: 'reorder',
} as const;

// Column names as iBS spells them, for error messages.
const DISPLAY: Record<string, string> = {
  xcode: 'xCode', xname: 'Xname', class: 'Class', fprice: 'FPrice', puom_id: 'PUOM_ID',
  tax: 'Tax', active: 'active', withsc: 'withSC', barcode: 'barcode', reorder: 'Reorder',
};

const UNITS: Record<string, IbsItem['unit']> = { kilo: 'kg', pc: 'piece' };

export function fileHash(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function decode(bytes: Uint8Array): string {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder('windows-1252').decode(bytes);
  }
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** Splits text into rows of fields. Tab files have no quoting; comma files use RFC 4180 quotes. */
function splitRows(text: string, sep: '\t' | ','): string[][] {
  if (sep === '\t') return text.split(/\r?\n/).map((l) => l.split('\t'));
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  row.push(field);
  rows.push(row);
  return rows;
}

function empty(v: string | undefined): string | null {
  const t = (v ?? '').trim();
  return t === '' || t === '\\N' ? null : t;
}

function bool(v: string | undefined): boolean {
  const t = (v ?? '').trim().toLowerCase();
  return t === 'true' || t === '1';
}

export function parseIbsItems(bytes: Uint8Array): { items: IbsItem[]; errors: RowError[] } {
  const text = decode(bytes);
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const rows = splitRows(text, firstLine.includes('\t') ? '\t' : ',');

  const header = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
  const at: Record<string, number> = {};
  for (const [key, col] of Object.entries(COLUMNS)) {
    const i = header.indexOf(col);
    if (i === -1) throw new HttpError(400, 'BAD_FILE', `Missing column ${DISPLAY[col]}. Export with column names ticked.`);
    at[key] = i;
  }

  const data = rows.slice(1).map((cells, i) => ({ cells, line: i + 2 })).filter((r) => r.cells.some((c) => c.trim() !== ''));
  if (data.length > MAX_ROWS) throw new HttpError(400, 'BAD_FILE', 'Too many rows (max 5,000)');

  const parsed: IbsItem[] = [];
  const errors: RowError[] = [];
  for (const { cells, line } of data) {
    const get = (key: keyof typeof COLUMNS) => cells[at[key]];
    const code = empty(get('code'));
    if (!code) { errors.push({ line, code: null, message: 'Missing item code' }); continue; }

    const unitRaw = (get('unit') ?? '').trim();
    const unit = UNITS[unitRaw.toLowerCase()];
    if (!unit) { errors.push({ line, code, message: `Unknown unit ${unitRaw || '(blank)'} (use Kilo or PC)` }); continue; }

    const priceRaw = (get('price') ?? '').trim();
    if (!/^\d+(\.\d+)?$/.test(priceRaw)) { errors.push({ line, code, message: 'Price is not a number' }); continue; }
    if (/\.\d{3,}$/.test(priceRaw.replace(/0+$/, ''))) { errors.push({ line, code, message: 'Price has more than 2 decimals' }); continue; }

    const reorder = Number((get('reorder') ?? '').trim());
    parsed.push({
      code,
      posName: empty(get('posName')) ?? code,
      posClass: empty(get('posClass'))?.trim() || NO_CLASS,
      unit,
      priceCents: Math.round(Number(priceRaw) * 100),
      taxCode: empty(get('tax')),
      active: bool(get('active')),
      seniorDiscount: bool(get('seniorDiscount')),
      barcode: empty(get('barcode')),
      reorder: Number.isFinite(reorder) && reorder > 0 ? Math.floor(reorder) : 0,
      line,
    });
  }

  // A code that appears twice can't be matched safely: reject every copy.
  const count = new Map<string, number>();
  for (const it of parsed) count.set(it.code, (count.get(it.code) ?? 0) + 1);
  const items: IbsItem[] = [];
  for (const it of parsed) {
    if (count.get(it.code)! > 1) errors.push({ line: it.line, code: it.code, message: `Code ${it.code} appears twice` });
    else items.push(it);
  }
  errors.sort((a, b) => a.line - b.line);
  return { items, errors };
}
