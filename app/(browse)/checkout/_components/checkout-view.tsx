'use client';

// Checkout for a logged-in customer. Everything offered here comes from the server, and placeOrder checks it all again.

import { useReducer, useState } from 'react';
import Link from 'next/link';
import { Bike, CircleCheck, Store } from 'lucide-react';
import { FormDialog } from '@/components/forms/form-dialog';
import { CustomerAddressForm } from '@/components/shopper/address-form';
import { Button } from '@/components/ui/button';
import { cartCount, clearCart, lineKey } from '@/contexts/cart';
import { useAddresses } from '@/hooks/use-addresses';
import { quoteLines, useCartLines, useCartReady } from '@/hooks/use-cart';
import { useFormDialog } from '@/hooks/use-form-dialog';
import { usePlaceOrder, type OrderRow } from '@/hooks/use-orders';
import { useQuote } from '@/hooks/use-quote';
import { useSlots } from '@/hooks/use-slots';
import { refusalMessage } from '@/lib/api-client';
import { attemptFor, buildOrderInput, checkoutProblems, clearAttempt, loadAttempt, pinSlot, sameCart, sendAttempt, slotKey, tabStorage } from '@/lib/checkout';
import { peso } from '@/lib/logic';
import type { Slot } from '@/lib/orders/slots';
import type { PlaceOrderInput } from '@/schema/orders';
import { cn } from '@/lib/utils';
import type { CheckoutOptions } from '@/services/checkout';

const CARD = 'rounded-xl border border-border bg-card p-4 md:p-5';
const money = (cents: number) => peso(cents / 100);
const slotText = (s: Slot) => `${s.label}${s.remaining === null ? '' : s.remaining === 0 ? ' · full' : ` · ${s.remaining} left`}`;

export function CheckoutView({ options }: { options: CheckoutOptions }) {
  const { branch, choices } = options;
  const lines = useCartLines();
  const ready = useCartReady();
  const [fulfillment, setFulfillment] = useState(choices[0]?.fulfillment);
  const choice = choices.find((c) => c.fulfillment === fulfillment) ?? choices[0];
  const delivery = choice?.fulfillment === 'delivery';

  const addresses = useAddresses();
  const [addressPick, setAddressPick] = useState<string>();
  const address = addresses.data?.find((a) => a.id === addressPick) ?? addresses.data?.find((a) => a.isDefault) ?? addresses.data?.[0];
  const newAddress = useFormDialog<never>();
  const [riderNote, setRiderNote] = useState('');

  const slots = useSlots(choice ? branch.id : undefined, choice?.fulfillment ?? 'pickup');
  const [slotPick, setSlotPick] = useState<string>();
  const { pick, slot } = pinSlot(slots.data, slotPick);
  if (pick !== slotPick) setSlotPick(pick);

  const quote = useQuote(
    choice && lines.length
      ? { branchId: branch.id, fulfillment: choice.fulfillment, deliveryAddress: delivery ? (address?.pin ?? null) : null, lines: quoteLines(lines) }
      : null,
  );
  // Totals still belonging to the previous cart or address do not count.
  const current = quote.isPlaceholderData ? undefined : quote.data;

  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const place = usePlaceOrder();
  const [sending, setSending] = useState(false);
  const [, reread] = useReducer((n: number) => n + 1, 0);
  const [placed, setPlaced] = useState<OrderRow>();

  if (placed) return <Placed order={placed} branchName={branch.name} />;
  if (!ready) return <p className="py-16 text-center text-muted-foreground">Loading your cart…</p>;

  // Sent from this tab and never answered, so the order may or may not exist. Read on every render.
  const unconfirmed = sending ? undefined : loadAttempt(tabStorage);

  const send = async (input: PlaceOrderInput) => {
    setSending(true);
    try {
      const order = await sendAttempt<OrderRow>(tabStorage, input, place.mutateAsync);
      setPlaced(order);
      // Anything added since the order was first sent stays in the cart.
      if (sameCart(input.lines, lines)) clearCart();
      window.scrollTo(0, 0);
    } catch {
      // The message is shown from place.error; what was refused may have changed, so ask again.
      void slots.refetch();
      void quote.refetch();
    } finally {
      setSending(false);
    }
  };

  // Sends the saved order as it was, past the checks on this page: the server looks up its key before any other.
  const resend = unconfirmed && (
    <section className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" role="alert">
      <p className="font-semibold">We could not confirm your last order.</p>
      <p className="mt-1">It may already have reached the branch. Sending it again will not order twice.</p>
      {place.error && <p className="mt-1">{refusalMessage(place.error)}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={() => send(unconfirmed)}>Send it again</Button>
        <Button size="sm" variant="ghost" onClick={() => { clearAttempt(tabStorage); place.reset(); reread(); }}>Discard and start over</Button>
      </div>
    </section>
  );

  if (!lines.length) {
    return (
      <div className="py-16 text-center">
        {resend}
        <h1 className="mt-4 text-lg font-semibold text-brand-ink">Your cart is empty</h1>
        <Link href="/" className="mt-6 inline-flex h-12 items-center rounded-lg bg-primary px-8 text-sm font-semibold text-primary-foreground hover:bg-primary-hover">
          Start shopping
        </Link>
      </div>
    );
  }

  const problems = checkoutProblems({
    choice, itemCount: cartCount(lines), maxItems: options.maxItems, codLimitCents: options.codLimitCents,
    addressId: delivery ? address?.id : undefined, quote: current, slots: slots.data, slot, acceptedTerms,
  });

  const submit = () => {
    if (problems.length || unconfirmed || !choice || !slot || sending) return;
    void send(attemptFor(tabStorage, buildOrderInput({ branchId: branch.id, choice, slot, addressId: address?.id, riderNote, lines })));
  };

  const priced = new Map(quote.data?.lines.map((l) => [lineKey(l), l]));

  return (
    <>
      <h1 className="text-[26px] font-semibold text-brand-ink md:text-[32px]">Checkout</h1>
      <p className="text-sm text-muted-foreground">{branch.name}</p>
      {resend}
      <div className="mt-5 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-6">
        <div className="min-w-0 space-y-3">
          {!choice ? (
            <p role="alert" className={CARD}>This branch is not taking online orders right now.</p>
          ) : (
            <section className={CARD} aria-label="Delivery or pickup">
              <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Delivery or pickup">
                {choices.map((c) => {
                  const on = c.fulfillment === choice.fulfillment;
                  const Icon = c.fulfillment === 'delivery' ? Bike : Store;
                  return (
                    <button
                      key={c.fulfillment}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => { setFulfillment(c.fulfillment); setSlotPick(undefined); }}
                      className={cn('flex min-h-14 items-center gap-3 rounded-lg border p-3 text-left', on ? 'border-primary bg-primary-soft' : 'border-border')}
                    >
                      <Icon className="h-5 w-5 shrink-0 text-primary" aria-hidden />
                      <span className="text-sm font-semibold text-brand-ink">{c.fulfillment === 'delivery' ? 'Delivery' : 'Pickup'}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {delivery && (
            <section className={CARD} aria-labelledby="co-address">
              <div className="flex items-center justify-between gap-2">
                <h2 id="co-address" className="font-semibold text-brand-ink">Delivery address</h2>
                <Button variant="outline" size="sm" onClick={() => newAddress.open()}>Add address</Button>
              </div>
              {addresses.isPending && <p className="mt-2 text-sm text-muted-foreground">Loading…</p>}
              {addresses.error && (
                <p role="alert" className="mt-2 text-sm text-destructive">
                  We could not load your addresses. <button type="button" className="underline" onClick={() => addresses.refetch()}>Try again</button>
                </p>
              )}
              {addresses.data?.length === 0 && <p className="mt-2 text-sm text-muted-foreground">Add an address so we know where to deliver.</p>}
              <div className="mt-2 space-y-2" role="radiogroup" aria-label="Delivery address">
                {addresses.data?.map((a) => (
                  <label key={a.id} className={cn('flex cursor-pointer items-start gap-3 rounded-lg border p-3', a.id === address?.id ? 'border-primary bg-primary-soft' : 'border-border')}>
                    <input type="radio" name="address" checked={a.id === address?.id} onChange={() => setAddressPick(a.id)} className="mt-1 h-4 w-4 accent-primary" />
                    <span className="min-w-0 text-sm">
                      <span className="block font-semibold text-brand-ink">{a.label ?? 'Address'}</span>
                      <span className="block break-words text-muted-foreground">{a.line}</span>
                    </span>
                  </label>
                ))}
              </div>
              <textarea
                value={riderNote}
                onChange={(e) => setRiderNote(e.target.value)}
                maxLength={200}
                rows={2}
                aria-label="Instructions for the rider"
                placeholder={address?.landmark || 'Instructions for the rider (gate, landmark, call on arrival…)'}
                className="mt-3 w-full resize-none rounded-lg border border-border bg-card px-3 py-2 text-base outline-none focus:border-ring md:text-sm"
              />
            </section>
          )}

          {choice && !delivery && (
            <section className={CARD} aria-labelledby="co-pickup">
              <h2 id="co-pickup" className="font-semibold text-brand-ink">Pick up at {branch.name}</h2>
              {branch.address && <p className="mt-1 text-sm text-muted-foreground">{branch.address}</p>}
            </section>
          )}

          {choice && (
            <section className={CARD} aria-labelledby="co-time">
              <h2 id="co-time" className="font-semibold text-brand-ink">{delivery ? 'Delivery time' : 'Pickup time'}</h2>
              {slots.isPending && <p className="mt-2 text-sm text-muted-foreground">Loading…</p>}
              {slots.error && (
                <p role="alert" className="mt-2 text-sm text-destructive">
                  We could not load the times. <button type="button" className="underline" onClick={() => slots.refetch()}>Try again</button>
                </p>
              )}
              {slots.data?.length === 0 && (
                <p role="alert" className="mt-2 text-sm text-destructive">This branch is not taking {choice.fulfillment} orders right now, or no times are left.</p>
              )}
              {!!slots.data?.length && (
                <select
                  aria-labelledby="co-time"
                  value={slot ? slotKey(slot) : ''}
                  onChange={(e) => setSlotPick(e.target.value)}
                  className="mt-2 h-12 w-full rounded-lg border border-border bg-card px-3 text-base text-brand-ink md:text-sm"
                >
                  {!slot && <option value="">Choose a time</option>}
                  {slots.data.map((s) => (
                    <option key={slotKey(s)} value={slotKey(s)} disabled={!s.available}>{slotText(s)}</option>
                  ))}
                </select>
              )}
            </section>
          )}

          {choice && (
            <section className={CARD} aria-labelledby="co-pay">
              <h2 id="co-pay" className="font-semibold text-brand-ink">Payment</h2>
              <p className="mt-1 text-sm text-brand-ink">{choice.paymentMethod === 'cod' ? 'Cash on delivery' : 'Pay at pickup'}</p>
              <p className="text-xs text-muted-foreground">
                {choice.paymentMethod === 'cod' ? `Pay the rider in cash, up to ${money(options.codLimitCents)}.` : 'Pay cash at the branch counter.'}
              </p>
            </section>
          )}
        </div>

        <section className={cn(CARD, 'lg:sticky lg:top-28')} aria-labelledby="co-summary">
          <h2 id="co-summary" className="text-lg font-semibold text-brand-ink">Order summary</h2>
          <ul className="mt-3 space-y-1.5 text-sm">
            {lines.map((line) => {
              const q = priced.get(lineKey(line));
              return (
                <li key={lineKey(line)} className="flex justify-between gap-2">
                  <span className="min-w-0 text-brand-ink">
                    {line.qty} × {q?.name ?? 'Item'}
                    {q?.cutName && ` · ${q.cutName}`}
                    {q && !q.available && <span className="block font-semibold text-destructive">Unavailable</span>}
                  </span>
                  <span className="shrink-0 tabular-nums">{q?.available ? money(q.lineCents) : '—'}</span>
                </li>
              );
            })}
          </ul>
          <Link href="/cart" className="inline-flex min-h-9 items-center text-sm font-semibold text-primary hover:underline">Edit cart</Link>
          {quote.data && (
            <dl className={cn('mt-2 space-y-1.5 border-t border-border pt-3 text-sm', !current && 'opacity-50')}>
              <Sum label="Subtotal" cents={quote.data.subtotalCents} />
              {quote.data.cutFeesCents > 0 && <Sum label="Cutting fees" cents={quote.data.cutFeesCents} />}
              {delivery && <Sum label="Delivery fee" cents={quote.data.deliveryFeeCents} />}
              <div className="flex items-baseline justify-between border-t border-border pt-2">
                <dt className="font-semibold text-brand-ink">Total</dt>
                <dd className="text-xl font-bold tabular-nums text-primary">{money(quote.data.totalCents)}</dd>
              </div>
            </dl>
          )}
          {quote.error && (
            <p role="alert" className="mt-2 text-sm text-destructive">
              {refusalMessage(quote.error)} <button type="button" className="underline" onClick={() => quote.refetch()}>Try again</button>
            </p>
          )}
          <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-xs text-brand-ink">
            <input type="checkbox" checked={acceptedTerms} onChange={(e) => setAcceptedTerms(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-primary" />
            <span>
              I agree to the <Link href="/pages/terms" className="underline">Terms of Service</Link> and{' '}
              <Link href="/pages/privacy" className="underline">Privacy Policy</Link>.
            </span>
          </label>
          {problems.length > 0 && <p className="mt-3 text-sm text-amber-800" aria-live="polite">{problems[0]}</p>}
          {place.error && !unconfirmed && <p role="alert" className="mt-3 text-sm text-destructive">{refusalMessage(place.error)}</p>}
          <button
            type="button"
            onClick={submit}
            disabled={problems.length > 0 || !!unconfirmed || sending}
            className="mt-3 h-12 w-full rounded-lg bg-primary font-semibold text-primary-foreground hover:bg-primary-hover disabled:bg-muted disabled:text-muted-foreground"
          >
            {sending ? 'Placing your order…' : current ? `Place order · ${money(current.totalCents)}` : 'Place order'}
          </button>
        </section>
      </div>

      <FormDialog isOpen={newAddress.isOpen} title="Add address" onClose={newAddress.close} keepOpenOnOutsideClick>
        <CustomerAddressForm saved={null} onSaved={(id) => { setAddressPick(id); newAddress.close(); }} />
      </FormDialog>
    </>
  );
}

function Sum({ label, cents }: { label: string; cents: number }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">{money(cents)}</dd>
    </div>
  );
}

function Placed({ order, branchName }: { order: OrderRow; branchName: string }) {
  const delivery = order.fulfillment === 'delivery';
  return (
    <div className="mx-auto max-w-md py-10 text-center">
      <CircleCheck className="mx-auto h-14 w-14 text-emerald-600" aria-hidden />
      <h1 className="mt-3 text-2xl font-semibold text-brand-ink">Order placed</h1>
      <p className="mt-1 text-sm text-muted-foreground">{branchName} has your order.</p>
      <dl className={cn(CARD, 'mt-5 space-y-2 text-left text-sm')}>
        <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Order number</dt><dd className="font-semibold">{order.number}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{delivery ? 'Delivery time' : 'Pickup time'}</dt><dd className="text-right">{order.slot}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{delivery ? 'Pay the rider' : 'Pay at the counter'}</dt><dd className="font-bold tabular-nums">{money(order.totalCents)}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{delivery ? 'Delivery PIN (give it to the rider)' : 'Pickup PIN'}</dt><dd className="font-semibold tracking-widest">{order.pickupPin}</dd></div>
      </dl>
      <Link href="/" className="mt-6 inline-flex h-12 items-center rounded-lg bg-primary px-8 text-sm font-semibold text-primary-foreground hover:bg-primary-hover">
        Continue shopping
      </Link>
    </div>
  );
}
