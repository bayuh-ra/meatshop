// CSV cells for exports. A cell that starts with = + - @ tab or CR would run as a formula when
// opened in Excel, so it gets a leading ' (names come from public self-registration).
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function toCsv(rows: string[][]): string {
  return rows.map((r) => r.map(csvCell).join(',')).join('\n');
}
