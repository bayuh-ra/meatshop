import { z } from 'zod';

export const DEFAULT_WEIGHT_CHOICES = [250, 500, 750, 1000, 1500, 2000];

export const grams = z.number().int('Use whole grams').min(50, 'Use 50 g or more').max(20_000, 'Use 20,000 g or less');
const sortedUnique = (a: number[]) => [...new Set(a)].sort((x, y) => x - y);

/** The shop's list that staff tick from when they set up a per-kilo product. */
export const weightChoicesSchema = z.object({ choices: z.array(grams).min(1, 'Keep at least one weight').max(30, 'Up to 30 weights').transform(sortedUnique) });

/** The weights ticked on one product. */
export const productWeightsSchema = z.array(grams).max(8, 'Up to 8 weight choices').transform(sortedUnique);
