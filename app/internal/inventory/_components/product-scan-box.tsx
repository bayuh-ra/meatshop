'use client';

// One box to scan or search. A USB or Bluetooth scanner types the barcode and presses Enter, like a keyboard.

import { useState, type RefObject } from 'react';
import { ScanBarcode } from 'lucide-react';
import type { StockRow } from '@/types/inventory';
import { formatQty } from '@/schema/inventory';
import { looksLikeBarcode, matchCode, searchProducts } from '@/lib/product-search';
import { ProductThumb } from '@/components/product-thumb';
import { cn } from '@/lib/utils';

const MAX_RESULTS = 8;

export type ScanMessage = { text: string; isError?: boolean };

type Props = {
  inputRef: RefObject<HTMLInputElement | null>;
  products: StockRow[];
  message: ScanMessage;
  onMessage: (m: ScanMessage) => void;
  onAdd: (p: StockRow, how: 'scan' | 'search') => void;
};

export function ProductScanBox({ inputRef, products, message, onMessage, onAdd }: Props) {
  const [text, setText] = useState('');
  /** The result picked with the arrow keys; null until one is used. */
  const [active, setActive] = useState<number | null>(null);
  const found = searchProducts(products, text);
  const results = found.slice(0, MAX_RESULTS);
  const isOpen = text.trim() !== '';
  const marked = active ?? (looksLikeBarcode(text) ? -1 : 0);

  const clear = () => {
    setText('');
    setActive(null);
  };
  const add = (p: StockRow, how: 'scan' | 'search') => {
    clear();
    onAdd(p, how);
  };

  function handleEnter() {
    if (!isOpen) return;
    if (active !== null && results[active]) return add(results[active], 'search');
    const exact = matchCode(products, text);
    if (exact.length === 1) return add(exact[0], 'scan');
    if (exact.length > 1) return onMessage({ text: 'More than one product has this barcode. Pick the right one below.', isError: true });
    if (looksLikeBarcode(text)) {
      onMessage({ text: `No product at this branch has the barcode ${text.trim()}. Search by name instead.`, isError: true });
      return clear();
    }
    if (results[0]) add(results[0], 'search');
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleEnter();
    } else if (e.key === 'Escape') clear();
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && results.length) {
      e.preventDefault();
      setActive(Math.min(Math.max(marked + (e.key === 'ArrowDown' ? 1 : -1), 0), results.length - 1));
    }
  }

  return (
    <section aria-label="Add products" className="relative z-10">
      <label className="flex h-15 items-center gap-3 rounded-2xl border-2 border-primary bg-card px-4 text-primary focus-within:ring-4 focus-within:ring-primary/15 sm:px-5">
        <ScanBarcode className="size-7 shrink-0" aria-hidden />
        <input
          ref={inputRef}
          autoFocus
          role="combobox"
          aria-label="Scan a barcode or search products"
          aria-expanded={isOpen}
          aria-controls="scan-results"
          aria-activedescendant={isOpen && results[marked] ? `scan-result-${marked}` : undefined}
          autoComplete="off"
          enterKeyHint="done"
          className="h-12 min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground sm:text-lg"
          placeholder="Scan or search a product"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setActive(null);
          }}
          onKeyDown={handleKeyDown}
        />
      </label>
      <p role="status" className={cn('mt-2 min-h-5 text-sm', message.isError ? 'font-medium text-destructive' : 'text-muted-foreground')}>
        {message.text}
      </p>

      {isOpen && (
        <div className="absolute inset-x-0 top-16 max-h-96 overflow-y-auto rounded-2xl border border-border bg-card p-1.5 shadow-xl">
          <ul id="scan-results" role="listbox" aria-label="Matching products">
            {results.map((p, i) => (
              <li
                key={p.branchProductId}
                id={`scan-result-${i}`}
                role="option"
                aria-selected={i === marked}
                className={cn('flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 hover:bg-muted', i === marked && 'bg-primary/10 hover:bg-primary/10')}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => add(p, 'search')}
              >
                <ProductThumb url={p.photoUrl} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-foreground">{p.name}</span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {[p.sku, p.barcode, `${formatQty(p.unit, p.onHand)} on hand`].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className="text-sm font-semibold text-primary" aria-hidden>
                  Add
                </span>
              </li>
            ))}
          </ul>
          {results.length === 0 && <p className="px-3 py-3.5 text-sm text-muted-foreground">No product matches. Check the spelling or try the item code.</p>}
          {found.length > results.length && (
            <p className="px-3 py-2 text-sm text-muted-foreground">{found.length - results.length} more. Keep typing to narrow the list.</p>
          )}
        </div>
      )}
    </section>
  );
}
