// Proof of delivery: checks the proof, stores the image, then writes the ProofOfDelivery row in the
// same transaction that marks the order delivered.
import type { RiderActor } from '../lib/auth/rider';
import { deletePodPhoto, uploadPodPhoto, type PhotoType } from '../lib/storage';
import { findPickupPin, insertProof, isProofImageUsed } from '../prisma/helper/rider-app';
import type { ProofInput } from '../schema/rider-app';
import { invalid } from './access/shared';
import { markDelivered } from './orders';
import { ownJob, stillMine } from './rider-app';

export type ProofImage = { bytes: Uint8Array; type: PhotoType };

export async function deliverWithProof(me: RiderActor, orderId: string, input: ProofInput, image: ProofImage | null): Promise<void> {
  const order = await ownJob(me, orderId);
  // Checked again under the row lock; this one avoids storing an image for nothing.
  if (order.status !== 'out_for_delivery') throw invalid('status', 'Only an order out for delivery can be delivered');

  const cod = order.paymentMethod === 'cod' && order.paymentStatus !== 'paid';
  if (cod && input.cashCollectedCents !== order.amountDueCents) {
    throw invalid('cashCollectedCents', 'Collect the full amount due before completing the delivery');
  }
  if (input.method === 'pin') {
    if (!input.pin || input.pin !== (await findPickupPin(orderId)).pickupPin) throw invalid('pin', "That PIN doesn't match this order");
  } else if (!image) {
    throw invalid(input.method, input.method === 'photo' ? 'Take a delivery photo' : 'Ask the customer to sign');
  }

  const key = input.method === 'pin' ? null : await uploadPodPhoto(image!.bytes, image!.type);
  try {
    await markDelivered(me.user, orderId, async (current, tx) => {
      stillMine(me)(current);
      await insertProof(tx, {
        orderId,
        riderId: me.rider.id,
        method: input.method,
        photoKey: input.method === 'photo' ? key : null,
        signatureKey: input.method === 'signature' ? key : null,
        pinVerified: input.method === 'pin',
        cashCollectedCents: cod ? order.amountDueCents : null,
        deliveredAt: new Date(),
      });
    });
  } catch (err) {
    if (key) await discardUnusedImage(key);
    throw err;
  }
}

/**
 * Removes an upload that no proof points at. A failure can also come after the commit (the audit row,
 * a dropped connection), so the image is kept unless the database confirms it is unused.
 */
async function discardUnusedImage(key: string): Promise<void> {
  try {
    if (!(await isProofImageUsed(key))) await deletePodPhoto(key);
  } catch (e) {
    console.error('[pod] kept or failed to remove image', key, e);
  }
}
