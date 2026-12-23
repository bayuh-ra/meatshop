/**
 * The barangay of a drop-off. A saved address says it outright; a typed one is read from its line
 * ("Purok 3, Dawis, Digos City" -> "Dawis"). A saved address's line ends "barangay, city, province,
 * postal code", so reading it that way would give the province.
 */
export function dropOffArea(barangayName: unknown, line: unknown): string {
  if (typeof barangayName === 'string' && barangayName.trim()) return barangayName.trim();
  const parts = (typeof line === 'string' ? line : '').split(',').map((p) => p.trim()).filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 2] : parts[0] ?? '—';
}
