// Category colours are data: a lowercase #rrggbb each category stores (schema/category.ts).
// These are the starting swatches in the colour picker, not theme colours.

export const PRESET_COLORS = [
  { name: 'Red', hex: '#c8151d' },
  { name: 'Copper', hex: '#a8612e' },
  { name: 'Gold', hex: '#e0a33a' },
  { name: 'Plum', hex: '#8b2f6e' },
  { name: 'Teal', hex: '#1f6f6a' },
  { name: 'Blue', hex: '#2c4f9e' },
  { name: 'Grey', hex: '#6f6764' },
] as const;

/** Shown for a category with no colour yet. */
export const NO_COLOR = PRESET_COLORS[6].hex;

/** "#abc" or "#AABBCC" → "#aabbcc"; anything else → null. */
export function toHex6(value: string): string | null {
  const v = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  if (/^#[0-9a-f]{3}$/.test(v)) return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
  return null;
}

/** Colours other top-level categories already use (not presets), once each, for one-click matching. */
export function coloursInUse(rows: { id: string; color: string | null; parentId: string | null }[], editingId: string | null): string[] {
  const presets = new Set<string>(PRESET_COLORS.map((p) => p.hex));
  const out: string[] = [];
  for (const r of rows) {
    if (r.parentId || r.id === editingId || !r.color || presets.has(r.color) || out.includes(r.color)) continue;
    out.push(r.color);
  }
  return out;
}

/** Diagonal stripes in the category colour, for a missing photo. */
export const stripes = (hex: string) => ({
  backgroundImage: `repeating-linear-gradient(135deg, ${hex}33 0 6px, transparent 6px 12px)`,
});
