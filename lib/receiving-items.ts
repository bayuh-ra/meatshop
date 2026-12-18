// How a delivery's products read in the Receiving list.
import type { ProductUnit } from '../prisma/generated/enums';
import { formatQty } from '../schema/inventory';

type Item = { name: string; quantity: number; unit: ProductUnit };

/** "Pork Chop, Pork Pata +1": the first two names, then how many more. */
export function itemNames(items: Item[]): string {
  if (!items.length) return 'No products';
  const more = items.length - 2;
  return (
    items
      .slice(0, 2)
      .map((i) => i.name)
      .join(', ') + (more > 0 ? ` +${more}` : '')
  );
}

/** "58 kg Pork Chop · 12 packs Pork Pata": every product with its amount. */
export const itemAmounts = (items: Item[]) => items.map((i) => `${formatQty(i.unit, i.quantity)} ${i.name}`).join(' · ');
