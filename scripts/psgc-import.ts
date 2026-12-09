// Loads the official PSGC publication datafile (Excel from psa.gov.ph) into the psgc_* tables.
//   pnpm psgc:import -- "C:\path\to\PSGC-<quarter>-<year>-Publication-Datafile.xlsx"          (dry run)
//   pnpm psgc:import -- "C:\path\to\PSGC-...xlsx" --apply                                    (writes)
// Writes only to the database in .env.local. Re-running is safe: new codes are added, renamed ones updated.
// Must stay the first import: loads .env.local before the db module reads process.env.
import "../prisma/load-env";

import ExcelJS from "exceljs";
import { prisma } from "../lib/db";
import { buildPsgc, type RawPsgcRow } from "../prisma/psgc-data";

const CHUNK = 2000;

async function readRows(file: string): Promise<RawPsgcRow[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  // The datafile's main sheet is named "PSGC"; fall back to the sheet with a "Geographic Level" header.
  const sheet = wb.getWorksheet("PSGC") ?? wb.worksheets.find((ws) => findHeader(ws) !== null);
  if (!sheet) throw new Error('No sheet named "PSGC" (or with a "Geographic Level" column) in this file.');
  const header = findHeader(sheet);
  if (!header) throw new Error('Could not find the header row (needs "Name" and "Geographic Level" columns).');

  const rows: RawPsgcRow[] = [];
  sheet.eachRow((row, n) => {
    if (n <= header.row) return;
    const cell = (c: number) => {
      const v = row.getCell(c).value;
      return v == null ? "" : typeof v === "object" && "text" in v ? String(v.text) : String(v);
    };
    rows.push({ code: cell(header.code).replace(/\D/g, "").padStart(10, "0"), name: cell(header.name), level: cell(header.level) });
  });
  return rows;
}

function findHeader(ws: ExcelJS.Worksheet): { row: number; code: number; name: number; level: number } | null {
  for (let r = 1; r <= Math.min(ws.rowCount, 10); r++) {
    const cols: Record<string, number> = {};
    ws.getRow(r).eachCell((cell, c) => { cols[String(cell.value ?? "").trim().toLowerCase()] = c; });
    const code = Object.entries(cols).find(([k]) => k.includes("psgc"))?.[1];
    const name = cols["name"];
    const level = cols["geographic level"];
    if (code && name && level) return { row: r, code, name, level };
  }
  return null;
}

type Delegate<T> = {
  findMany(args: { select: { code: true; name: true } }): Promise<{ code: string; name: string }[]>;
  createMany(args: { data: T[]; skipDuplicates: boolean }): Promise<{ count: number }>;
  update(args: { where: { code: string }; data: Partial<T> }): Promise<unknown>;
};

// Bulk-inserts new codes and updates only rows whose name changed (PSA renames are rare),
// so a re-run of a newer quarter is fast and never deletes anything.
async function sync<T extends { code: string; name: string }>(label: string, delegate: Delegate<T>, rows: T[]) {
  const existing = new Map((await delegate.findMany({ select: { code: true, name: true } })).map((r) => [r.code, r.name]));
  const fresh = rows.filter((r) => !existing.has(r.code));
  for (let i = 0; i < fresh.length; i += CHUNK) await delegate.createMany({ data: fresh.slice(i, i + CHUNK), skipDuplicates: true });
  const renamed = rows.filter((r) => existing.has(r.code) && existing.get(r.code) !== r.name);
  for (const r of renamed) await delegate.update({ where: { code: r.code }, data: r });
  console.log(`  ${label}: ${fresh.length} added, ${renamed.length} renamed`);
}

async function main() {
  const file = process.argv.slice(2).find((a) => !a.startsWith("--"));
  const apply = process.argv.includes("--apply");
  if (!file) throw new Error("Pass the path of the PSGC .xlsx file.");

  const data = buildPsgc(await readRows(file));
  const kinds = data.cities.reduce<Record<string, number>>((m, c) => ({ ...m, [c.kind]: (m[c.kind] ?? 0) + 1 }), {});
  console.log(
    `Read: ${data.regions.length} regions, ${data.provinces.length} provinces/districts, ` +
      `${data.cities.length} cities/municipalities (${JSON.stringify(kinds)}), ${data.barangays.length} barangays, ${data.skipped.length} skipped.`,
  );
  for (const s of data.skipped.slice(0, 10)) console.log(`  skipped ${s.code} ${s.name}: ${s.reason}`);
  if (!apply) {
    console.log("Dry run: nothing written. Add --apply to write.");
    return;
  }

  await sync("regions", prisma.psgcRegion as unknown as Delegate<(typeof data.regions)[number]>, data.regions);
  await sync("provinces", prisma.psgcProvince as unknown as Delegate<(typeof data.provinces)[number]>, data.provinces);
  await sync("cities", prisma.psgcCity as unknown as Delegate<(typeof data.cities)[number]>, data.cities);
  await sync("barangays", prisma.psgcBarangay as unknown as Delegate<(typeof data.barangays)[number]>, data.barangays);

  const [regions, provinces, cities, barangays] = await Promise.all([
    prisma.psgcRegion.count(), prisma.psgcProvince.count(), prisma.psgcCity.count(), prisma.psgcBarangay.count(),
  ]);
  console.log(`Written. Database now has ${regions} regions, ${provinces} provinces, ${cities} cities/municipalities, ${barangays} barangays.`);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
