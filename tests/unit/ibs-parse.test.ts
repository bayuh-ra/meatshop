import { classMapSchema } from '../../schema/product';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NO_CLASS, fileHash, parseIbsItems } from '../../lib/ibs/parse-items';

const fixture = new Uint8Array(readFileSync(join(__dirname, '../fixtures/ibs-items.tsv')));
const enc = (s: string) => new TextEncoder().encode(s);
const HEAD = 'xCode\tXname\tClass\tFPrice\tPUOM_ID\tTax\tactive\twithSC\tbarcode\tReorder';
const row = (o: Partial<Record<string, string>> = {}) =>
  [o.code ?? 'A1', o.name ?? 'RIBS PORK', o.cls ?? 'PORK', o.price ?? '290.00', o.unit ?? 'Kilo', o.tax ?? 'NV',
    o.active ?? 'True', o.sc ?? 'False', o.barcode ?? '\\N', o.reorder ?? '5.00'].join('\t');
const tsv = (...rows: string[]) => enc([HEAD, ...rows].join('\r\n'));
const byCode = (items: { code: string }[], code: string) => items.find((i) => i.code === code);

describe('parseIbsItems', () => {
  it('parses the fixture', () => {
    const { items, errors } = parseIbsItems(fixture);
    expect(errors).toEqual([]);
    expect(items).toHaveLength(12);
    expect(byCode(items, 'Item-00143')).toMatchObject({ posName: 'RIBS PORK', unit: 'kg', priceCents: 29000, posClass: 'PORK', active: true });
    expect(byCode(items, 'Item-00063')).toMatchObject({ unit: 'piece', priceCents: 7000 });
    expect(byCode(items, 'Item-00124')).toMatchObject({ taxCode: 'VI', seniorDiscount: true });
    expect(byCode(items, 'Item-00044')).toMatchObject({ active: false });
  });

  it('treats \\N and blank as empty', () => {
    const { items } = parseIbsItems(tsv(row({ barcode: '\\N' }), row({ code: 'A2', barcode: '' })));
    expect(items.map((i) => i.barcode)).toEqual([null, null]);
  });

  it('accepts comma CSV with quotes', () => {
    const csv = 'xCode,Xname,Class,FPrice,PUOM_ID,Tax,active,withSC,barcode,Reorder\n' +
      'A1,"BEEF, RIBS",BEEF,330.00,Kilo,NV,True,False,,0\n';
    expect(parseIbsItems(enc(csv)).items[0].posName).toBe('BEEF, RIBS');
  });

  it('decodes windows-1252', () => {
    const bytes = new Uint8Array([...enc(HEAD + '\r\nA1\tPI'), 0xd1, ...enc('A\tPORK\t10\tPC\tNV\tTrue\tFalse\t\t0')]);
    expect(parseIbsItems(bytes).items[0].posName).toBe('PIÑA');
  });

  it('strips a UTF-8 BOM', () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...tsv(row())]);
    expect(parseIbsItems(bytes).items[0].code).toBe('A1');
  });

  it('matches headers case-insensitively', () => {
    const bytes = enc(HEAD.toLowerCase() + '\n' + row());
    expect(parseIbsItems(bytes).items).toHaveLength(1);
  });

  it('accepts 1/0 booleans', () => {
    const { items } = parseIbsItems(tsv(row({ active: '0', sc: '1' })));
    expect(items[0]).toMatchObject({ active: false, seniorDiscount: true });
  });

  it('reads reorder as a whole number rounded down', () => {
    expect(parseIbsItems(tsv(row({ reorder: '27.03' }))).items[0].reorder).toBe(27);
  });

  it('refuses a file without the xCode column', () => {
    expect(() => parseIbsItems(enc('id\tXname\n1\tX'))).toThrow('Missing column xCode. Export with column names ticked.');
  });

  it('rejects both rows of a duplicate code', () => {
    const { items, errors } = parseIbsItems(tsv(row({ code: 'KCP' }), row({ code: 'KCP' })));
    expect(items).toEqual([]);
    expect(errors.map((e) => e.message)).toEqual(['Code KCP appears twice', 'Code KCP appears twice']);
  });

  it('rejects an unknown unit', () => {
    expect(parseIbsItems(tsv(row({ unit: 'Box' }))).errors[0].message).toBe('Unknown unit Box (use Kilo or PC)');
  });

  it('rejects a price with more than 2 decimals', () => {
    expect(parseIbsItems(tsv(row({ price: '250.505' }))).errors[0].message).toBe('Price has more than 2 decimals');
  });

  it('rejects a price that is not a number', () => {
    expect(parseIbsItems(tsv(row({ price: 'abc' }))).errors[0].message).toBe('Price is not a number');
  });

  it('rejects a row with no code', () => {
    const { errors } = parseIbsItems(tsv(row({ code: '' })));
    expect(errors[0]).toMatchObject({ line: 2, code: null, message: 'Missing item code' });
  });

  it('refuses over 5,000 rows', () => {
    const rows = Array.from({ length: 5001 }, (_, i) => row({ code: `A${i}` }));
    expect(() => parseIbsItems(tsv(...rows))).toThrow('Too many rows (max 5,000)');
  });

  it('gives a blank iBS class a key that can be mapped', () => {
    const { items } = parseIbsItems(tsv(row({ cls: '' }), row({ code: 'A2', cls: '\\N' })));
    expect(items.map((i) => i.posClass)).toEqual([NO_CLASS, NO_CLASS]);
    expect(classMapSchema.safeParse({ posClass: NO_CLASS, categoryId: null, storage: null, skip: true }).success).toBe(true);
  });

  it('accepts a new category name instead of a category', () => {
    const base = { posClass: 'PORK', categoryId: null, storage: 'fresh', skip: false };
    expect(classMapSchema.safeParse({ ...base, newCategoryName: 'Pork' }).success).toBe(true);
    const blank = classMapSchema.safeParse({ ...base, newCategoryName: '  ' });
    expect(blank.error?.issues.map((i) => [i.path.join('.'), i.message])).toEqual([['newCategoryName', 'Enter a category name']]);
    expect(classMapSchema.safeParse({ ...base, newCategoryName: 'x'.repeat(61) }).success).toBe(false);
  });

  it('skips blank lines', () => {
    expect(parseIbsItems(tsv(row(), '', row({ code: 'A2' }), '')).items).toHaveLength(2);
  });
});

describe('fileHash', () => {
  it('is a stable sha256 hex', () => {
    expect(fileHash(enc('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});
