// The pick list and packing slip of a real order. Hidden on screen; only this shows on paper.
import type { OrderRow } from '@/hooks/use-orders';
import { fmtDateTime } from '@/lib/logic';
import { isDropped, PICK_LABEL, type PrintMode } from '@/lib/orders/picking';
import { PAY_SHORT, PAY_STATE } from '@/app/internal/orders/[id]/_components/parts';

const CHANNEL: Record<OrderRow['channel'], string> = { online: 'App', walk_in: 'Walk-in', phone: 'Phone' };
const kg = (grams: number) => `${(grams / 1000).toFixed(3)} kg`;

export function PrintView({ order: o, mode }: { order: OrderRow; mode: PrintMode }) {
  const pick = mode === 'pick';
  // The slip lists what goes in the bag; the pick list keeps every line and says which were dropped.
  const items = pick ? o.orderItems : o.orderItems.filter((it) => !isDropped(it.pickStatus));
  const address = o.deliveryAddress as { line?: string; landmark?: string } | null;
  const delivery = o.fulfillment === 'delivery';
  return (
    <div className="hidden print:block text-black text-[12px] font-sans">
      <div className="flex justify-between border-b-2 border-black pb-2 mb-3">
        <div><p className="text-lg font-bold">Jovanne’s Meat Shop · {o.branch.name}</p></div>
        <div className="text-right"><p className="text-lg font-bold">{pick ? 'PICK LIST' : 'PACKING SLIP'}</p><p>{o.number}</p></div>
      </div>
      <div className="grid grid-cols-2 gap-4 mb-3">
        <div>
          <p><b>Customer:</b> {o.customer.firstName} {o.customer.lastName}</p>
          {o.customer.mobile && <p><b>Mobile:</b> {o.customer.mobile}</p>}
          {delivery && address?.line && <p><b>Deliver to:</b> {address.line}{address.landmark ? ` (${address.landmark})` : ''}</p>}
        </div>
        <div className="text-right">
          <p><b>{delivery ? 'Delivery' : 'Pickup'}</b> · {o.slot}</p>
          <p><b>Channel:</b> {CHANNEL[o.channel]}</p>
          <p><b>Payment:</b> {PAY_SHORT[o.paymentMethod]} ({PAY_STATE[o.paymentStatus].label})</p>
        </div>
      </div>
      {o.coldChain && (
        <p className="mb-2 border-2 border-black px-2 py-1 font-bold">❄ COLD CHAIN — pack in insulated bag with ice packs{delivery && o.maxDeliveryMins ? ` · deliver within ${o.maxDeliveryMins} min of rider pickup` : ''}</p>
      )}
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b border-black text-left">
            {pick && <th className="py-1 w-8">✓</th>}
            <th className="py-1">Item</th>
            <th className="py-1 text-right">Qty / Wt</th>
            {pick && <th className="py-1 pl-4">Note</th>}
          </tr>
        </thead>
        <tbody>
          {items.map((it) => (
            <tr key={it.id} className="border-b border-gray-300 align-top">
              {pick && <td className="py-1">{it.pickStatus === 'picked' || it.pickStatus === 'short' ? '☑' : '☐'}</td>}
              <td className="py-1">
                <span className={isDropped(it.pickStatus) ? 'line-through' : undefined}>{it.productName}</span>
                {isDropped(it.pickStatus) && <b> — {PICK_LABEL[it.pickStatus]}</b>}
                {it.cutName && <p className="text-[14px] font-bold uppercase">✂ {it.cutName}</p>}
              </td>
              <td className="py-1 text-right whitespace-nowrap">
                {it.soldByWeight
                  ? `${it.quantity > 1 ? `${it.quantity} packs · ` : ''}Est. ${kg(it.estWeightG ?? 0)} · Actual ${it.actualWeightG ? kg(it.actualWeightG) : '______ kg'}`
                  : it.quantity}
              </td>
              {pick && <td className="py-1 pl-4">{it.note}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {pick && <p className="mt-3">Picker: ________________ · Checked by: ________________</p>}
      <p className="mt-2 text-center text-[10px]">Printed {fmtDateTime(new Date().toISOString())}</p>
    </div>
  );
}
