// Everything the dispatch board shows, computed from fetched orders and riders at time `now`.
// Riders send no location yet: a rider on the road is placed along the planned route (~25 km/h),
// everyone else counts as being at the shop.
import { activeJobs } from '@/components/delivery/ranking';
import { haversineKm } from '@/lib/orders/delivery-fee';
import type { OrderRow } from '@/prisma/helper/order';
import type { OrderStatus } from '@/prisma/generated/enums';
import type { RiderRow } from '@/types/rider';

export type LatLng = { lat: number; lng: number };
export type Kind = 'waiting' | 'pickup' | 'road';

export type DispatchBranch = {
  id: string;
  name: string;
  /** Null when the branch address has no map pin: distances are then unknown. */
  lat: number | null;
  lng: number | null;
  rule: string;
  max: number;
  /** Cold-chain limit in minutes, for orders without their own. */
  limit: number;
};

export interface Job {
  o: OrderRow;
  kind: Kind;
  pin: LatLng | null;
  km: number | null;
  area: string;
  /** Cold-chain limit and minutes since packed. */
  limit: number;
  cold: number;
  /** Minutes past the limit (0 when on time). */
  late: number;
  rider?: RiderRow;
  /** Waiting: minutes left before it must leave. Pickup: rider minutes to the shop. Road: minutes to the customer. */
  mins: number;
  /** Road: minutes since the rider left. */
  out: number;
  pair?: { o: OrderRow; area: string; dir: string };
}

export interface RiderInfo {
  r: RiderRow;
  online: boolean;
  load: number;
  /** Estimated position while on the road, else the shop. Null without a shop pin. */
  pos: LatLng | null;
  km: number;
  orders: OrderRow[];
  onRoad: boolean;
  backIn: number;
}

/** Motorcycle minutes for a distance (~25 km/h in town), at least 1. */
export const rideMins = (km: number) => Math.max(1, Math.round((km / 25) * 60));

/** Order dates arrive as Date from the server page and as string from the API. */
const ms = (v: Date | string) => new Date(v).getTime();
const eventAt = (o: OrderRow, status: OrderStatus): number | undefined => {
  const e = [...o.orderEvents].reverse().find((x) => x.toStatus === status);
  return e && ms(e.createdAt);
};
export const minsSinceAt = (at: number | undefined, now: number) => (at === undefined ? 0 : Math.max(0, Math.floor((now - at) / 60_000)));

type Address = { line?: unknown; lat?: unknown; lng?: unknown };
const addressOf = (o: OrderRow): Address => (o.deliveryAddress ?? {}) as Address;
export const pinOf = (o: OrderRow): LatLng | null => {
  const { lat, lng } = addressOf(o);
  return typeof lat === 'number' && typeof lng === 'number' ? { lat, lng } : null;
};
/** Barangay from "Purok 3, Aplaya, Digos City" → "Aplaya". */
const areaOf = (o: OrderRow) => {
  const { line } = addressOf(o);
  const parts = (typeof line === 'string' ? line : '').split(',').map((p) => p.trim()).filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 2] : parts[0] ?? '—';
};

const bearing = (a: LatLng, b: LatLng) => {
  const y = Math.sin(((b.lng - a.lng) * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180);
  const x = Math.cos((a.lat * Math.PI) / 180) * Math.sin((b.lat * Math.PI) / 180) - Math.sin((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.cos(((b.lng - a.lng) * Math.PI) / 180);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
};
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const compass = (deg: number) => COMPASS[Math.round(deg / 45) % 8];
const lerp = (a: LatLng, b: LatLng, f: number): LatLng => ({ lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f });

/** Planned drop-offs of a rider on the road: minutes from leaving the shop to each (+2 min per extra stop). */
function routePlan(shop: LatLng, road: OrderRow[]) {
  const stops = road
    .flatMap((o) => { const pin = pinOf(o); return pin ? [{ o, pin, left: eventAt(o, 'out_for_delivery') ?? 0 }] : []; })
    .sort((a, b) => a.left - b.left || haversineKm(shop, a.pin) - haversineKm(shop, b.pin));
  let t = 0;
  let prev = shop;
  return stops.map((s, i) => {
    t += rideMins(haversineKm(prev, s.pin)) + (i ? 2 : 0);
    prev = s.pin;
    return { ...s, at: t };
  });
}

export function buildBoard(allOrders: OrderRow[], allRiders: RiderRow[], branch: DispatchBranch, now: number) {
  const shop = branch.lat !== null && branch.lng !== null ? { lat: branch.lat, lng: branch.lng } : null;
  const kmFromShop = (p: LatLng | null) => (shop && p ? haversineKm(shop, p) : null);
  const orders = allOrders.filter((o) => o.branchId === branch.id && o.fulfillment === 'delivery');
  // A failed delivery waits to be dispatched again, with or without its old rider.
  const waitingO = orders.filter((o) => (o.status === 'ready' && !o.riderId) || o.status === 'failed_delivery');
  const pickupO = orders.filter((o) => o.status === 'ready' && o.riderId);
  const roadO = orders.filter((o) => o.status === 'out_for_delivery');

  const etaById = new Map<string, number>();
  const riders: RiderInfo[] = allRiders
    .filter((r) => r.branchId === branch.id && r.status !== 'suspended')
    .map((r) => {
      const jobs = activeJobs(orders, r.id);
      const road = jobs.filter((o) => o.status === 'out_for_delivery');
      const plan = shop ? routePlan(shop, road) : [];
      let pos = shop;
      let backIn = 0;
      if (shop && plan.length) {
        const elapsed = Math.max(0, (now - plan[0].left) / 60_000);
        let prev = shop;
        let t0 = 0;
        let moving = false;
        pos = plan[plan.length - 1].pin; // past the plan: waiting at the last drop-off
        for (const p of plan) {
          etaById.set(p.o.id, Math.max(1, Math.round(p.at - elapsed)));
          if (!moving && elapsed < p.at) {
            pos = lerp(prev, p.pin, Math.min(1, Math.max(0, (elapsed - t0) / Math.max(1, p.at - t0))));
            moving = true;
          }
          prev = p.pin;
          t0 = p.at;
        }
        const last = plan[plan.length - 1];
        backIn = Math.max(1, Math.round(last.at - elapsed)) + rideMins(haversineKm(last.pin, shop));
      }
      for (const o of jobs.filter((j) => j.status === 'ready')) {
        backIn += rideMins(kmFromShop(pinOf(o)) ?? 0) * 2;
      }
      return { r, online: r.status === 'online', load: jobs.length, pos, km: kmFromShop(pos) ?? 0, orders: jobs, onRoad: road.length > 0, backIn };
    });
  const riderById = new Map(riders.map((x) => [x.r.id, x]));

  const base = (o: OrderRow, kind: Kind): Job => {
    const pin = pinOf(o);
    const limit = o.maxDeliveryMins ?? branch.limit;
    const cold = minsSinceAt(eventAt(o, 'ready') ?? ms(o.placedAt), now);
    return { o, kind, pin, km: kmFromShop(pin), area: areaOf(o), limit, cold, late: Math.max(0, cold - limit), rider: allRiders.find((r) => r.id === o.riderId), mins: 0, out: 0 };
  };
  const waiting = waitingO.map((o) => { const j = base(o, 'waiting'); j.mins = j.limit - j.cold - rideMins(j.km ?? 0); return j; });
  // Pairing hint: another waiting order in about the same direction from the shop and close by.
  if (shop) {
    for (const j of waiting) {
      const from = j.pin;
      if (!from) continue;
      const dir = bearing(shop, from);
      const near = waiting
        .flatMap((x) => (x !== j && x.pin ? [{ x, km: haversineKm(from, x.pin), off: Math.abs(((bearing(shop, x.pin) - dir + 540) % 360) - 180) }] : []))
        .filter((c) => c.off <= 35 && c.km <= 3)
        .sort((a, b) => a.km - b.km)[0];
      if (near) j.pair = { o: near.x.o, area: near.x.area, dir: compass(dir) };
    }
  }
  waiting.sort((a, b) => a.mins - b.mins);
  const pickup = pickupO.map((o) => { const j = base(o, 'pickup'); j.mins = rideMins(riderById.get(o.riderId!)?.km ?? 0); return j; }).sort((a, b) => a.mins - b.mins);
  const road = roadO.map((o) => { const j = base(o, 'road'); j.mins = etaById.get(o.id) ?? 1; j.out = minsSinceAt(eventAt(o, 'out_for_delivery'), now); return j; }).sort((a, b) => a.mins - b.mins);
  const delayed = road.filter((j) => j.late > 0).sort((a, b) => b.late - a.late);
  return { shop, waiting, pickup, road, delayed, riders };
}
