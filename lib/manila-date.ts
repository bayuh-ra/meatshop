// Calendar dates in Asia/Manila (UTC+8, no daylight saving). Used for "today" and day-range filters.

const MANILA_OFFSET = '+08:00';
const DAY_MS = 24 * 60 * 60 * 1000;

// en-CA formats as YYYY-MM-DD.
const DAY_FORMAT = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' });
const manilaDay = (at: Date) => DAY_FORMAT.format(at);

/** Today's date in Manila as 'YYYY-MM-DD'. */
export const manilaToday = (): string => manilaDay(new Date());

/** 'YYYY-MM-DD' moved by a number of days. */
export function addDays(day: string, days: number): string {
  return new Date(new Date(`${day}T00:00:00Z`).getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

/** An instant as "Dec 16, 2026, 2:41 PM" in Manila. */
export const manilaDateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-PH', { timeZone: 'Asia/Manila', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** "Today, December 16", "Yesterday, December 15", or the weekday. The year is added when it is not this year. */
export function dayLabel(day: string, today: string): string {
  const isThisYear = day.slice(0, 4) === today.slice(0, 4);
  const at = new Date(`${day}T00:00:00Z`);
  const date = at.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', ...(isThisYear ? {} : { year: 'numeric' }) });
  const name = day === today ? 'Today' : day === addDays(today, -1) ? 'Yesterday' : at.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long' });
  return `${name}, ${date}`;
}

/** Rows split by Manila day, in the order they come. */
export function groupByDay<T>(rows: T[], at: (row: T) => string): { day: string; rows: T[] }[] {
  const days = new Map<string, T[]>();
  for (const row of rows) {
    const day = manilaDay(new Date(at(row)));
    days.set(day, [...(days.get(day) ?? []), row]);
  }
  return [...days].map(([day, list]) => ({ day, rows: list }));
}

/** Instants from Manila midnight starting `from` up to (not including) Manila midnight after `to`. Dates are 'YYYY-MM-DD'. */
export function manilaDayRange(from: string, to: string): { gte: Date; lt: Date } {
  const gte = new Date(`${from}T00:00:00${MANILA_OFFSET}`);
  const lt = new Date(new Date(`${to}T00:00:00${MANILA_OFFSET}`).getTime() + DAY_MS);
  return { gte, lt };
}
