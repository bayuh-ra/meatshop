// Small pure helpers for the rider screens.
import type { RiderJob } from '@/types/rider-app';

export function mapsLinks(lat: number, lng: number) {
  return {
    google: `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`,
    waze: `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`,
  };
}

/** Label for the job header and the current-job card. */
export function stageOf(job: RiderJob) {
  if (job.status === 'failed_delivery') return 'Delivery failed';
  if (job.status === 'ready') return 'Go to shop';
  return 'On the way';
}

/** Delivery window from pickup. `left` is 0-1 of the window remaining. */
export function deliveryWindow(job: RiderJob, now: number) {
  if (!job.outForDeliveryAt) return undefined;
  const mins = job.maxDeliveryMins;
  const due = Date.parse(job.outForDeliveryAt) + mins * 60_000;
  return { due: new Date(due).toISOString(), mins, minsLeft: Math.ceil((due - now) / 60_000), overdue: now > due, left: Math.max(0, Math.min(1, (due - now) / (mins * 60_000))) };
}

/** Barangay of the drop-off ("Purok 3, Dawis, Digos City" -> "Dawis"). */
export function areaOf(job: RiderJob) {
  const parts = job.addressLine.split(',').map((p) => p.trim()).filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 2] : parts[0] ?? '—';
}

export const itemCount = (job: RiderJob) => `${job.items.length} item${job.items.length === 1 ? '' : 's'}`;
export const kmLabel = (km: number | null) => (km === null ? 'distance unknown' : `${km} km`);
