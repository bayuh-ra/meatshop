// Calendar dates in Asia/Manila (UTC+8, no daylight saving). Used for "today" and day-range filters.

const MANILA_OFFSET = '+08:00';
const DAY_MS = 24 * 60 * 60 * 1000;

/** Today's date in Manila as 'YYYY-MM-DD'. */
export function manilaToday(): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

/** Instants from Manila midnight starting `from` up to (not including) Manila midnight after `to`. Dates are 'YYYY-MM-DD'. */
export function manilaDayRange(from: string, to: string): { gte: Date; lt: Date } {
  const gte = new Date(`${from}T00:00:00${MANILA_OFFSET}`);
  const lt = new Date(new Date(`${to}T00:00:00${MANILA_OFFSET}`).getTime() + DAY_MS);
  return { gte, lt };
}
