type Product = { name: string; sku: string; barcode: string | null };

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
