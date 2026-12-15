/** The tax codes of the iBS POS. Saved with the product only; nothing is computed from them yet. */
export const TAX_CODES = ['VI', 'VO', 'NV', 'VE'] as const;
export type TaxCode = (typeof TAX_CODES)[number];
export const TAX_LABEL: Record<TaxCode, string> = { VI: 'VAT In', VO: 'VAT Out', NV: 'Non-VAT', VE: 'VAT Exempt' };
