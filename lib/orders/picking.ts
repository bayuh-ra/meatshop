// Picking rules shared by the server and the order page.
import type { OrderStatus, PickStatus } from '../../prisma/generated/enums';

export const PICK_LABEL: Record<PickStatus, string> = {
  pending: 'Not picked', picked: 'Picked', short: 'Short', out_of_stock: 'Out of stock', removed: 'Removed',
};

/** A line the customer is not charged for. Picked and short lines keep their full price. */
export const isDropped = (status: PickStatus): boolean => status === 'out_of_stock' || status === 'removed';

export type PrintMode = 'pick' | 'pack';

/** What can be printed: the pick list while picking, the packing slip until the order leaves the shop for good. */
export function printModes(status: OrderStatus): PrintMode[] {
  if (status === 'confirmed') return ['pick', 'pack'];
  return status === 'ready' || status === 'out_for_delivery' || status === 'failed_delivery' ? ['pack'] : [];
}

/** Unsaved edits on the picking panel, by item id. `kg` is the text of the weight box. */
export type PickDraft = Record<string, { pickStatus?: PickStatus; kg?: string }>;

type PickableItem = { id: string; pickStatus: PickStatus; actualWeightG: number | null };

/** The lines that differ from what is saved, or why they cannot be sent. */
export function pickChanges(items: PickableItem[], draft: PickDraft) {
  const changes: { itemId: string; pickStatus: PickStatus; actualWeightG?: number }[] = [];
  for (const item of items) {
    const edit = draft[item.id];
    if (!edit) continue;
    const pickStatus = edit.pickStatus ?? item.pickStatus;
    const kg = edit.kg?.trim();
    // An emptied box leaves the saved weight as it is.
    const grams = kg ? Math.round(Number(kg) * 1000) : undefined;
    if (grams !== undefined && !(grams > 0)) return { changes: [], error: 'Enter the weight in kg, for example 0.48' };
    const actualWeightG = grams === item.actualWeightG ? undefined : grams;
    if (pickStatus === item.pickStatus && actualWeightG === undefined) continue;
    changes.push({ itemId: item.id, pickStatus, ...(actualWeightG !== undefined && { actualWeightG }) });
  }
  return { changes, error: null };
}
