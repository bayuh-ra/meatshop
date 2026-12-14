'use client';

// The import preview, section by section. Sections with nothing in them are hidden.

import type { ReactNode } from 'react';
import type { ImportPreview } from '@/types/product';
import { CARD, peso } from '@/app/internal/catalog/_components/form-styles';

const REASON = { price_zero: 'Price is ₱0', inactive: 'Inactive in iBS' } as const;
const FIELD_LABEL: Record<string, string> = {
  posName: 'Name', price: 'Price', unit: 'Unit', active: 'Active', seniorDiscount: 'SC/PWD', tax: 'Tax', barcode: 'Barcode',
};

function Section({ title, count, children, tone }: { title: string; count: number; children: ReactNode; tone?: 'warn' | 'bad' }) {
  if (!count) return null;
  return (
    <details className={CARD} open={tone !== undefined}>
      <summary className="cursor-pointer text-sm font-semibold text-foreground">
        <span className={tone === 'bad' ? 'text-destructive' : tone === 'warn' ? 'text-amber-700' : undefined}>{title}</span>{' '}
        <span className="text-muted-foreground">({count.toLocaleString()})</span>
      </summary>
      <ul className="mt-3 max-h-72 space-y-1 overflow-y-auto text-sm">{children}</ul>
    </details>
  );
}

export function PreviewList({ preview: p }: { preview: ImportPreview }) {
  return (
    <>
      <Section title="New" count={p.create.length}>
        {p.create.map((c) => (
          <li key={c.sku}>
            {c.sku} · {c.posName} · {c.posClass} · {peso(c.priceCents)}/{c.unit === 'kg' ? 'kg' : 'pc'}
          </li>
        ))}
      </Section>
      <Section title="Changed" count={p.update.length}>
        {p.update.map((u) => (
          <li key={u.sku}>
            {u.sku} · {u.posName}: {u.changes.map((c) => `${FIELD_LABEL[c.field] ?? c.field} ${c.from} → ${c.to}`).join('; ')}
          </li>
        ))}
      </Section>
      {p.missingBranchRows > 0 && (
        <p className={`${CARD} text-sm text-foreground`}>
          {p.missingBranchRows.toLocaleString()} {p.missingBranchRows === 1 ? 'product gets' : 'products get'} a row for a newly opened branch (offline until switched on).
        </p>
      )}
      <Section title="Will go offline" count={p.goOffline.length} tone="warn">
        {p.goOffline.map((g) => (
          <li key={g.sku}>
            {g.sku} · {g.posName}: {REASON[g.reason]}
          </li>
        ))}
      </Section>
      <Section title="Warnings" count={p.warnings.length} tone="warn">
        {p.warnings.map((w, i) => (
          <li key={`${w.sku}-${i}`}>
            {w.sku}: {w.message}
          </li>
        ))}
      </Section>
      <Section title="Not in this iBS export (left as they are)" count={p.notInFile.length}>
        {p.notInFile.map((n) => (
          <li key={n.sku}>
            {n.sku} · {n.posName}
          </li>
        ))}
      </Section>
      <Section title="Skipped (Don't import)" count={p.skipped.length}>
        {p.skipped.map((s) => (
          <li key={s.sku}>
            {s.sku} · {s.posName} · {s.posClass}
          </li>
        ))}
      </Section>
      <Section title="Errors (not imported)" count={p.errors.length} tone="bad">
        {p.errors.map((e) => (
          <li key={`${e.line}-${e.code}`}>
            Line {e.line}
            {e.code ? ` · ${e.code}` : ''}: {e.message}
          </li>
        ))}
      </Section>
    </>
  );
}
