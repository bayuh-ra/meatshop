'use client';

// One product in the list: a table-like line on wide screens, a card on smaller ones.

import Link from 'next/link';
import { Eye, EyeOff, ImageOff, MoreHorizontal, Pencil, Power } from 'lucide-react';
import { formatQty } from '@/schema/inventory';
import type { ProductRow } from '@/types/product';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { peso } from '@/app/internal/catalog/_components/form-styles';
import { InAppSwitch } from './online-switch';
import type { ListRow } from './product-filter';
import { PRODUCTS_PATH, unitLabel } from './product-links';

/** Same columns for the heading line and every product: tick, product, code, price, stock, in app, menu. */
export const COLUMNS = 'xl:grid-cols-[1.25rem_minmax(0,1fr)_7rem_10.5rem_9rem_4rem_2.5rem]';

const SOLD_BY: Record<ProductRow['unit'], string> = { kg: 'Sold by kg', pack: 'Sold per pack', piece: 'Sold per piece', tray: 'Sold per tray' };
function soldLine(p: ProductRow) {
  const cuts = p.cutOptionIds.length;
  return [SOLD_BY[p.unit], p.size, cuts && `${cuts} ${cuts === 1 ? 'cut' : 'cuts'}`].filter(Boolean).join(' · ');
}

const TONE = {
  ok: ['text-foreground', 'bg-emerald-800', 'in stock'],
  low: ['text-amber-700', 'bg-amber-500', 'low stock'],
  out: ['text-primary', 'bg-primary', 'out of stock'],
} as const;

function Stock({ row: { product: p, at, stock } }: { row: ListRow }) {
  if (!at) return <p className="text-sm text-muted-foreground">Not sold here</p>;
  const [text, bar, word] = TONE[stock];
  // Full at 5 times the restock level, or at 20 kg / 20 pieces when that is more.
  const full = Math.max(at.reorderPoint * 5, p.unit === 'kg' ? 20_000 : 20);
  const width = stock === 'out' ? 0 : Math.max(4, Math.min(100, (at.onHand / full) * 100));
  return (
    <div className="min-w-0">
      <p className={cn('text-sm whitespace-nowrap', text)}>
        <span className="font-semibold tabular-nums">{formatQty(p.unit, at.onHand)}</span>{' '}
        <span className={cn('text-xs', stock === 'ok' && 'text-muted-foreground')}>{word}</span>
      </p>
      <div className="mt-1 h-1 w-32 overflow-hidden rounded-full bg-stone-200" aria-hidden>
        <div className={cn('h-full rounded-full', bar)} style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}

type Props = {
  row: ListRow;
  canSwitch: boolean;
  canEdit: boolean;
  selected: boolean;
  onSelect: (on: boolean) => void;
  onPrice: () => void;
  onOnline: (online: boolean) => void;
  onActive: (active: boolean) => void;
};

export function ProductLine({ row, canSwitch, canEdit, selected, onSelect, onPrice, onOnline, onActive }: Props) {
  const { product: p, at, override } = row;
  const photo = p.photos[0]?.url;
  return (
    <li
      className={cn(
        'relative grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-t border-border px-3 py-3 sm:px-4',
        COLUMNS,
        selected ? 'bg-primary/5' : 'hover:bg-muted/50',
      )}
    >
      {canSwitch ? <Checkbox className="relative z-10" checked={selected} onCheckedChange={(v) => onSelect(v === true)} aria-label={`Select ${p.name}`} /> : <span />}

      <div className="flex min-w-0 items-center gap-3">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- public bucket URL
          <img src={photo} alt="" loading="lazy" className="size-11 shrink-0 rounded-lg bg-muted object-cover" />
        ) : (
          <span className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-dashed border-primary/30 bg-primary/5 text-primary">
            <ImageOff className="size-4" aria-hidden />
          </span>
        )}
        <div className="min-w-0">
          <p className="font-semibold text-foreground">
            {/* The link covers the whole line; the controls sit above it. */}
            <Link href={`${PRODUCTS_PATH}/${p.id}`} className="after:absolute after:inset-0 hover:underline">{p.name}</Link>
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <span>{soldLine(p)}</span>
            {!p.isActive && <Badge variant="outline" className="text-destructive">Inactive</Badge>}
            {!photo && <Badge variant="outline" className="text-destructive">No photo</Badge>}
          </div>
          <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground xl:hidden">{[p.sku, p.barcode].filter(Boolean).join(' · ')}</p>
        </div>
      </div>

      <div className="hidden min-w-0 font-mono text-xs xl:block">
        <p className="truncate font-semibold text-foreground">{p.sku}</p>
        <p className="truncate text-muted-foreground">{p.barcode ?? '—'}</p>
      </div>

      <div className="col-start-2 row-start-2 xl:col-auto xl:row-auto">
        <p className="flex items-center gap-1 xl:justify-end">
          <span className="font-semibold text-foreground tabular-nums">{at ? peso(at.priceCents) : '—'}</span>
          <span className="text-xs text-muted-foreground">/{unitLabel(p)}</span>
          {canSwitch && at && (
            <button
              type="button"
              aria-label={`Edit price of ${p.name}`}
              onClick={onPrice}
              className="relative z-10 -my-2 inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-primary"
            >
              <Pencil className="size-3.5" aria-hidden />
            </button>
          )}
        </p>
        {override && <p className="text-xs text-orange-800 xl:pr-10 xl:text-right">Base {peso(p.basePriceCents!)}</p>}
      </div>

      <div className="col-start-2 row-start-3 xl:col-auto xl:row-auto"><Stock row={row} /></div>

      <div className="relative z-10 col-start-3 row-start-3 flex justify-center xl:col-auto xl:row-auto">
        {at && <InAppSwitch product={p} branch={at} disabled={!canSwitch} />}
      </div>

      <div className="relative z-10 col-start-3 row-start-1 flex justify-end xl:col-auto xl:row-auto">
        {(canEdit || (canSwitch && at)) && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label={`More actions for ${p.name}`} className="inline-flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground">
                <MoreHorizontal className="size-5" aria-hidden />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              {canEdit && (
                <DropdownMenuItem asChild>
                  <Link href={`${PRODUCTS_PATH}/${p.id}`}><Pencil /> Edit</Link>
                </DropdownMenuItem>
              )}
              {canSwitch && at && (
                <DropdownMenuItem onSelect={() => onOnline(!at.isAvailable)}>
                  {at.isAvailable ? <EyeOff /> : <Eye />} {at.isAvailable ? 'Hide from app' : 'Show in app'}
                </DropdownMenuItem>
              )}
              {canEdit && <DropdownMenuSeparator />}
              {canEdit && (
                <DropdownMenuItem variant={p.isActive ? 'destructive' : 'default'} onSelect={() => onActive(!p.isActive)}>
                  <Power /> {p.isActive ? 'Make inactive' : 'Make active'}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </li>
  );
}
