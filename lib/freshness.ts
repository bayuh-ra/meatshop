// How fresh a received lot is, for the badge and bar in the delivery panel. Days are 'YYYY-MM-DD'.

export type Freshness = { tone: 'fresh' | 'soon' | 'expired'; label: string; percent: number };

/** Days left at or under this read "Expires soon". */
const SOON_DAYS = 3;

const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / 86_400_000;

export function freshness(startDay: string, expiryDay: string, today: string): Freshness {
  const left = dayNumber(expiryDay) - dayNumber(today);
  const span = dayNumber(expiryDay) - dayNumber(startDay);
  const used = span > 0 ? ((dayNumber(today) - dayNumber(startDay)) / span) * 100 : 100;
  const percent = Math.round(Math.min(100, Math.max(0, used)));
  if (left < 0) return { tone: 'expired', label: 'Expired', percent: 100 };
  if (left === 0) return { tone: 'soon', label: 'Expires today', percent };
  const days = `${left} ${left === 1 ? 'day' : 'days'} left`;
  return left <= SOON_DAYS
    ? { tone: 'soon', label: `Expires soon · ${days}`, percent }
    : { tone: 'fresh', label: `Fresh · ${days}`, percent };
}
