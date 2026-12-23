import { z } from 'zod';

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a time');

/** 'HH:MM' as minutes after midnight. */
export const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
/** A closing time of 00:00 means midnight at the end of the day. */
export const closingMinutes = (hhmm: string) => toMinutes(hhmm) || 24 * 60;

const daySchema = z
  .strictObject({ weekday: z.number().int().min(0).max(6), closed: z.boolean(), open: time, close: time })
  // Hours past midnight into the next day are not supported.
  .refine((d) => d.closed || closingMinutes(d.close) > toMinutes(d.open), { message: 'Closing must be after opening', path: ['close'] });

/** A whole week: one entry per weekday, 0 = Sunday. */
export const openingHoursSchema = z.strictObject({
  days: z.array(daySchema).length(7, 'Give all seven days').refine((days) => new Set(days.map((d) => d.weekday)).size === 7, 'Each day once'),
});

export type OpeningHoursInput = z.infer<typeof openingHoursSchema>;
export type OpeningDay = OpeningHoursInput['days'][number];
