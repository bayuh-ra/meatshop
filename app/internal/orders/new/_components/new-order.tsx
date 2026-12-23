'use client';

// Staff take a walk-in or phone order for an existing customer. The totals here are a preview;
// the server prices the order again, checks the delivery area and takes the stock.

import { useRef, useState } from 'react';
import { Bike, Phone, Search, Store, X } from 'lucide-react';
import { toast } from 'sonner';
import { ProductImage, isPhoto } from '@/components/product-image';
import { useCreateOrder } from '@/hooks/use-create-order';
import { useSlots } from '@/hooks/use-slots';
import { ApiError, errorMessage } from '@/lib/api-client';
import { peso } from '@/lib/ibs/plan-import';
import { computeDeliveryFee, haversineKm } from '@/lib/orders/delivery-fee';
import { cutFeeCents, lineSubtotalCents } from '@/lib/orders/line-amount';
import type { Slot } from '@/lib/orders/slots';
import { nextAttempt, pickSlot, type Attempt } from '@/lib/orders/staff-slot';
import { cn } from '@/lib/utils';
import { staffOrderSchema, type StaffOrderInput } from '@/schema/staff-order';
import type { OrderCustomer } from '@/types/customer';
import type { DeliveryZoneRow } from '@/types/delivery-zone';
import { DeliveryAddress } from './delivery-address';
import type { AddressDraft, OrderBranch, OrderCut, OrderProduct, TicketLine } from './types';

const fieldCls = 'w-full h-11 rounded-lg border border-[#eadfd6] bg-white px-3 text-sm text-brand-ink outline-none focus:border-brand-ink';
const toggleCls = (on: boolean) => cn('flex-1 h-11 rounded-lg border flex items-center justify-center gap-2 text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed',
  on ? 'border-primary text-primary ring-1 ring-primary bg-white' : 'border-[#eadfd6] bg-white text-[#5c5250]');

type Props = {
  branches: OrderBranch[];
  defaultBranchId: string | null;
  zones: DeliveryZoneRow[];
  products: OrderProduct[];
  cuts: OrderCut[];
  customers: OrderCustomer[];
};

export function NewOrder({ branches, defaultBranchId, zones, products, cuts, customers }: Props) {
  const create = useCreateOrder();
  const [branchId, setBranchId] = useState((branches.find((b) => b.id === defaultBranchId) ?? branches[0])?.id);
  const [channel, setChannel] = useState<StaffOrderInput['channel']>('phone');
  const [wanted, setWanted] = useState<StaffOrderInput['fulfillment']>('delivery');
  const [customerQuery, setCustomerQuery] = useState('');
  const [customerId, setCustomerId] = useState<string>();
  const [query, setQuery] = useState('');
  const [lines, setLines] = useState<TicketLine[]>([]);
  const [address, setAddress] = useState<AddressDraft>({ line: '' });
  /** Null until a time is picked or an order is sent with it. */
  const [picked, setPicked] = useState<Slot | null>(null);
  const [saved, setSaved] = useState<{ number: string; totalCents: number }>();
  /** The key of the last attempt: an unchanged retry reuses it, so it cannot create a second order. */
  const attempt = useRef<Attempt>(undefined);

  const branch = branches.find((b) => b.id === branchId);
  const fulfillment: StaffOrderInput['fulfillment'] =
    wanted === 'delivery' && !branch?.deliveryEnabled ? 'pickup' : wanted === 'pickup' && !branch?.pickupEnabled ? 'delivery' : wanted;
  const { data: offered } = useSlots(branch?.id, fulfillment);
  if (!branch) return <p className="p-8 text-sm text-[#5c5250]">No store branch yet. Add one in Branches first.</p>;

  const slot = pickSlot(offered ?? [], picked);
  // A kept time that is no longer offered still needs its own line in the list.
  const slots = slot && !offered?.some((s) => s.slotStart === slot.slotStart) ? [slot, ...(offered ?? [])] : (offered ?? []);
  const customer = customers.find((c) => c.id === customerId);
  const search = customerQuery.trim().toLowerCase();
  const matches = search ? customers.filter((c) => c.name.toLowerCase().includes(search) || c.mobile.includes(search)).slice(0, 8) : [];

  const atBranch = (p: OrderProduct) => p.branches.find((b) => b.branchId === branch.id);
  const term = query.trim().toLowerCase();
  const shown = products.filter((p) => atBranch(p) && (!term || [p.name, p.sku, p.barcode, p.category].some((v) => v?.toLowerCase().includes(term))));

  // ---------- money preview, same rules as the server ----------
  const ticket = lines.map((l) => {
    const product = products.find((p) => p.id === l.productId)!;
    const n = Number(l.amount) || 0;
    const amount = { qty: n, weightKg: l.weightG ? l.weightG / 1000 : undefined };
    const cut = cuts.find((c) => c.id === l.cutId);
    return {
      ...l, product, n, ...amount,
      subtotalCents: n > 0 ? lineSubtotalCents(atBranch(product)!.priceCents, product.soldByWeight, amount) : 0,
      cutCents: n > 0 ? cutFeeCents(cut, amount) : 0,
    };
  });
  const subtotalCents = ticket.reduce((t, l) => t + l.subtotalCents, 0);
  const cutCents = ticket.reduce((t, l) => t + l.cutCents, 0);
  const branchZones = zones.filter((z) => z.branchId === branch.id);
  const branchPin = branch.lat !== null && branch.lng !== null ? { lat: branch.lat, lng: branch.lng } : undefined;
  const distanceKm = branchPin && address.pin ? haversineKm(branchPin, address.pin) : null;
  const delivery = fulfillment === 'delivery' ? computeDeliveryFee(branchZones, { distanceKm, subtotalCents }) : undefined;
  const needsPin = !!delivery && !!branchPin && !address.pin;
  const feeCents = delivery && !needsPin ? delivery.deliveryFeeCents : 0;
  const zone = branchZones.find((z) => z.id === delivery?.deliveryZoneId);

  const problem =
    !customer ? 'Choose a customer'
    : !ticket.length ? 'Add at least one item'
    : !slot ? (offered ? 'No time slot is free' : 'Waiting for the times')
    : ticket.some((l) => l.n <= 0 || !Number.isInteger(l.n)) ? 'Check the quantities'
    : ticket.some((l) => l.product.soldByWeight && !l.weightG) ? 'An item has no pack weights yet. Add them in Catalog'
    : delivery && !address.line.trim() ? 'Enter the delivery address'
    : needsPin ? 'Set a map pin on the delivery address'
    : delivery && !delivery.deliverable ? 'This address is outside our delivery area'
    : delivery?.belowMinOrder ? `Below the ${peso(zone!.minOrderCents)} minimum for this address`
    : undefined;

  const clear = () => {
    setLines([]); setCustomerId(undefined); setCustomerQuery(''); setAddress({ line: '' }); setPicked(null);
    attempt.current = undefined;
  };

  const submit = () => {
    if (problem || !slot) return;
    const order = {
      branchId: branch.id, customerId, channel, fulfillment, slot: slot.label, slotStart: slot.slotStart ?? undefined,
      paymentMethod: fulfillment === 'delivery' ? 'cod' : 'pay_at_pickup',
      deliveryAddress: fulfillment === 'delivery' ? { line: address.line.trim(), ...address.pin } : null,
      lines: ticket.map((l) => ({ productId: l.productId, qty: l.qty, weightKg: l.weightKg, cutId: l.cutId || undefined, note: l.note.trim() || undefined })),
    };
    // Pinned from here on, so a refreshed list cannot move a retry to another time.
    setPicked(slot);
    attempt.current = nextAttempt(attempt.current, order);
    const parsed = staffOrderSchema.safeParse({ ...order, idempotencyKey: attempt.current.key });
    if (!parsed.success) { toast.error(parsed.error.issues[0]?.message ?? 'Check the order'); return; }
    create.mutate(parsed.data, {
      onSuccess: ({ order: o }) => { setSaved({ number: o.number, totalCents: o.totalCents }); clear(); },
      // A 400 carries the reason (delivery area, minimum, customer); show it as it is.
      onError: (err) => toast.error(err instanceof ApiError && (err.status === 400 || err.status === 409) ? err.message : errorMessage(err)),
    });
  };

  const add = (p: OrderProduct) => {
    setSaved(undefined);
    setLines((cur) => (cur.some((l) => l.productId === p.id) ? cur : [...cur, { productId: p.id, amount: '1', weightG: p.weightChoicesG[0], cutId: '', note: '' }]));
  };
  const change = (productId: string, patch: Partial<TicketLine>) => setLines((cur) => cur.map((l) => (l.productId === productId ? { ...l, ...patch } : l)));

  return (
    <div className="flex flex-col lg:flex-row lg:h-[calc(100dvh-4rem)] bg-[#f5f1ec] text-brand-ink">
      {/* Products */}
      <section className="flex-1 min-w-0 flex flex-col">
        <div className="shrink-0 flex flex-wrap gap-2 border-b border-[#eadfd6] px-4 py-3">
          {branches.length > 1 && (
            <select aria-label="Branch" className={cn(fieldCls, 'w-auto')} value={branch.id}
              onChange={(e) => { setBranchId(e.target.value); setLines([]); setAddress({ line: '' }); setPicked(null); }}>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          )}
          <div className="relative flex-1 min-w-[12rem]">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input aria-label="Search product" placeholder="Search name, category, SKU or barcode" className={cn(fieldCls, 'pl-9')} value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4 max-h-[60dvh] lg:max-h-none">
          {shown.length === 0 ? (
            <p className="py-16 text-center text-[#5c5250]">{term ? `No products match “${query.trim()}”.` : 'No products are sold at this branch yet.'}</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3">
              {shown.map((p) => {
                const at = atBranch(p)!;
                const left = p.soldByWeight ? at.onHand / 1000 : at.onHand;
                return (
                  <button key={p.id} type="button" disabled={left <= 0} onClick={() => add(p)}
                    className={cn('text-left rounded-lg bg-[#fffdfb] overflow-hidden border disabled:opacity-45 disabled:cursor-not-allowed',
                      lines.some((l) => l.productId === p.id) ? 'border-2 border-primary' : 'border-[#eadfd6] hover:shadow-md')}>
                    <div className="relative aspect-[16/10] w-full bg-[#f1ebe6]">
                      {isPhoto(p.photo) && <ProductImage image={p.photo} alt={p.name} fill />}
                    </div>
                    <div className="px-3 py-2">
                      <p className="text-[15px] font-semibold leading-snug line-clamp-2">{p.name}</p>
                      <p className="mt-1 font-bold">{peso(at.priceCents)}{p.soldByWeight ? '/kg' : ''}</p>
                      <p className="text-xs text-[#5c5250]">{left > 0 ? `${left} ${p.soldByWeight ? 'kg' : 'pc'} left` : 'Out of stock'}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Ticket */}
      <aside className="lg:w-[440px] xl:w-[480px] shrink-0 border-t lg:border-t-0 lg:border-l border-[#eadfd6] bg-[#fffdfb] flex flex-col min-h-0">
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
          {saved && <p className="rounded-lg bg-[#eef6f0] px-3 py-2 text-sm font-medium text-[#1f6b3f]">Order {saved.number} saved as confirmed · {peso(saved.totalCents)}</p>}

          <div className="flex gap-2">
            {([['phone', 'Phone order', Phone], ['walk_in', 'Walk-in', Store]] as const).map(([v, label, Icon]) => (
              <button key={v} type="button" onClick={() => setChannel(v)} className={toggleCls(channel === v)}><Icon className="w-4 h-4" />{label}</button>
            ))}
          </div>

          {customer ? (
            <div className="flex items-center gap-3 rounded-lg border border-[#eadfd6] bg-white px-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold truncate">{customer.name}</span>
                <span className="block text-sm text-[#5c5250]">{customer.mobile}</span>
              </span>
              <button type="button" aria-label="Remove customer" onClick={() => { setCustomerId(undefined); setAddress({ line: '' }); }} className="p-2 text-gray-400 hover:text-brand-ink"><X className="w-5 h-5" /></button>
            </div>
          ) : (
            <div>
              <input aria-label="Find customer" placeholder="Find customer by name or mobile" className={fieldCls} value={customerQuery} onChange={(e) => setCustomerQuery(e.target.value)} />
              {matches.map((c) => (
                <button key={c.id} type="button" onClick={() => { setSaved(undefined); setCustomerId(c.id); setCustomerQuery(''); }}
                  className="block w-full border-b border-[#f0e8e1] px-3 py-2 text-left text-sm hover:bg-background">
                  <span className="font-semibold">{c.name}</span> <span className="text-[#5c5250]">{c.mobile}</span>
                </button>
              ))}
              {search && !matches.length && <p className="mt-1 text-sm text-[#5c5250]">No customer found. They need an account before you can take their order.</p>}
            </div>
          )}

          <div className="flex gap-2">
            <button type="button" disabled={!branch.deliveryEnabled} onClick={() => setWanted('delivery')} className={toggleCls(fulfillment === 'delivery')}><Bike className="w-4 h-4" />Delivery</button>
            <button type="button" disabled={!branch.pickupEnabled} onClick={() => setWanted('pickup')} className={toggleCls(fulfillment === 'pickup')}><Store className="w-4 h-4" />Pickup</button>
          </div>
          <select aria-label={fulfillment === 'delivery' ? 'Delivery time' : 'Pickup time'} className={fieldCls} value={slot?.slotStart ?? ''} onChange={(e) => setPicked(slots.find((s) => (s.slotStart ?? '') === e.target.value) ?? null)}>
            {slots.map((s) => <option key={s.slotStart ?? ''} value={s.slotStart ?? ''} disabled={!s.available}>{s.label}{s.available ? '' : s.remaining === 0 ? ' (full)' : ' (not available)'}</option>)}
          </select>

          {fulfillment === 'delivery' && (
            <>
              <DeliveryAddress branch={branch} customer={customer} value={address} onChange={setAddress} />
              {!branchPin && <p className="text-xs text-[#a15c00]">{branch.name} has no map pin, so distance is not checked and the nearest zone’s fee applies.</p>}
              {zone && distanceKm !== null && <p className="text-xs text-[#5c5250]">{distanceKm} km · {zone.name} · ETA {zone.etaMins} min</p>}
            </>
          )}

          {ticket.length === 0 && <p className="py-6 text-center text-sm text-[#5c5250]">Tap a product to start the ticket</p>}
          {ticket.map((l) => {
            const offered = cuts.filter((c) => l.product.cutOptionIds.includes(c.id));
            return (
              <div key={l.productId} className="rounded-lg border border-[#eadfd6] bg-white p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold">{l.product.name}</span>
                  <span className="font-bold whitespace-nowrap">{peso(l.subtotalCents + l.cutCents)}</span>
                  <button type="button" aria-label={`Remove ${l.product.name}`} onClick={() => setLines((cur) => cur.filter((x) => x.productId !== l.productId))} className="text-gray-400 hover:text-primary"><X className="w-4 h-4" /></button>
                </div>
                <div className="flex gap-2">
                  {l.product.soldByWeight && (
                    <select aria-label={`Weight of ${l.product.name}`} className={cn(fieldCls, 'w-28')} value={l.weightG ?? ''} onChange={(e) => change(l.productId, { weightG: Number(e.target.value) })}>
                      {l.product.weightChoicesG.map((g) => <option key={g} value={g}>{g / 1000} kg</option>)}
                    </select>
                  )}
                  <label className="flex items-center gap-1 text-sm text-[#5c5250]">
                    <input type="number" aria-label={`Quantity of ${l.product.name}`} min={1} step={1}
                      className={cn(fieldCls, 'w-24')} value={l.amount} onChange={(e) => change(l.productId, { amount: e.target.value })} />
                    {l.product.soldByWeight ? 'packs' : 'pc'}
                  </label>
                  {offered.length > 0 && (
                    <select aria-label={`Cut for ${l.product.name}`} className={fieldCls} value={l.cutId} onChange={(e) => change(l.productId, { cutId: e.target.value })}>
                      <option value="">No cut</option>
                      {offered.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  )}
                </div>
                <input aria-label={`Note for ${l.product.name}`} placeholder="Note (optional)" maxLength={500} className={fieldCls} value={l.note} onChange={(e) => change(l.productId, { note: e.target.value })} />
              </div>
            );
          })}
        </div>

        <div className="shrink-0 border-t border-[#f0e8e1] p-4 space-y-1 text-sm text-[#5c5250]">
          <div className="flex justify-between"><span>Subtotal</span><span>{peso(subtotalCents)}</span></div>
          {cutCents > 0 && <div className="flex justify-between"><span>Cut fees</span><span>{peso(cutCents)}</span></div>}
          {delivery && <div className="flex justify-between"><span>Delivery fee</span><span>{needsPin || !delivery.deliverable ? '—' : peso(feeCents)}</span></div>}
          <div className="flex justify-between text-xl font-bold text-brand-ink pt-1"><span>Total</span><span>{peso(subtotalCents + cutCents + feeCents)}</span></div>
          <p>{fulfillment === 'delivery' ? 'Cash on delivery' : 'Pay at pickup'}</p>
          <div className="flex gap-2 pt-2">
            <button type="button" onClick={clear} className="h-12 px-5 rounded-lg border border-[#eadfd6] bg-white font-medium">Clear</button>
            <button type="button" disabled={!!problem || create.isPending} onClick={submit}
              className="flex-1 h-12 rounded-lg bg-primary text-white font-bold hover:bg-primary-hover disabled:bg-[#e8a9ab] disabled:cursor-not-allowed">
              {create.isPending ? 'Saving…' : 'Create order'}
            </button>
          </div>
          {problem && ticket.length > 0 && <p className="text-center font-medium text-primary">{problem}</p>}
        </div>
      </aside>
    </div>
  );
}
