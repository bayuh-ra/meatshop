// What placing an order refuses before any money or stock moves. Customer checkout and staff orders share
// assertOrderable; the shop limits are for customers only. Settings are read for the order's branch.
import type { Prisma, PrismaClient } from '../prisma/generated/client';
import { effectiveSetting, effectiveSettingCents } from '../lib/settings/effective';
import type { PricedOrder } from '../lib/orders/pricing';
import { findSellableProducts } from '../prisma/helper/quote';
import type { PlaceOrderInput } from '../schema/orders';
import { invalid } from './access/shared';

type Db = PrismaClient | Prisma.TransactionClient;

/** The branch takes this kind of order and payment, and every line can be sold as asked. */
export async function assertOrderable(db: Db, input: PlaceOrderInput): Promise<void> {
  await assertBranchTakes(db, input);
  await assertLines(db, input);
}

async function assertBranchTakes(db: Db, { branchId, fulfillment, paymentMethod }: PlaceOrderInput): Promise<void> {
  const branch = await db.branch.findUnique({ where: { id: branchId }, select: { status: true, deliveryEnabled: true, pickupEnabled: true } });
  if (branch?.status !== 'active') throw invalid('branchId', 'This branch is not taking orders right now');
  if (fulfillment === 'delivery') {
    if (!branch.deliveryEnabled) throw invalid('fulfillment', 'This branch does not deliver');
    if (await effectiveSetting(db, 'deliveryPaused', branchId)) throw invalid('fulfillment', 'Delivery is paused right now');
  } else if (!branch.pickupEnabled) {
    throw invalid('fulfillment', 'This branch does not offer pickup');
  }
  if (!(await effectiveSetting(db, `pay_${paymentMethod}`, branchId))) throw invalid('paymentMethod', 'This payment method is not available');
}

async function assertLines(db: Db, { branchId, lines }: PlaceOrderInput): Promise<void> {
  const maxItems = Number(await effectiveSetting(db, 'maxItems', branchId));
  if (lines.reduce((sum, l) => sum + l.qty, 0) > maxItems) throw invalid('lines', `An order can have at most ${maxItems} items`);

  const products = await findSellableProducts(branchId, [...new Set(lines.map((l) => l.productId))]);
  const sellable = new Map(products.map((p) => [p.id, p]));
  for (const line of lines) {
    const product = sellable.get(line.productId);
    if (!product) throw invalid('product', 'An item in this order is no longer available at this branch');
    if (line.cutId && !product.productCutOptions.some((c) => c.cutOptionId === line.cutId)) {
      throw invalid('cut', `That cut is not offered for ${product.name}`);
    }
    // Weighed goods come only in the listed weights; a product with none listed cannot be ordered yet.
    if (product.soldByWeight && !product.weightChoicesG.some((g) => g / 1000 === line.weightKg)) {
      throw invalid('weight', `Choose one of the listed weights for ${product.name}`);
    }
  }
}

/** Customer checkout only: staff may take a small order or a large cash one. */
export async function assertWithinShopLimits(db: Db, input: PlaceOrderInput, priced: PricedOrder): Promise<void> {
  const { branchId, paymentMethod } = input;
  const zone = priced.deliveryZoneId
    ? await db.deliveryZone.findUnique({ where: { id: priced.deliveryZoneId }, select: { minOrderCents: true } })
    : null;
  // The higher of the shop's and the zone's minimum; cut fees do not count towards it.
  const minOrderCents = Math.max(await effectiveSettingCents(db, 'minOrder', branchId), zone?.minOrderCents ?? 0);
  if (priced.subtotalCents < minOrderCents) throw invalid('lines', `The minimum order is ₱${(minOrderCents / 100).toFixed(2)}`);
  if (paymentMethod === 'cod' && priced.totalCents > (await effectiveSettingCents(db, 'codLimit', branchId))) {
    throw invalid('paymentMethod', 'This order is over the cash on delivery limit');
  }
}
