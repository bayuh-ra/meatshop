import { z } from 'zod';

// Shared text-field helpers for master-data schemas (branches, suppliers, categories).

/** Create: optional trimmed text; empty becomes undefined (not stored). */
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

/** Edit: an emptied optional field means "clear it": "" becomes null. */
export const clearable = (max: number, inner?: z.ZodString) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v ? v : null))
    .pipe((inner ?? z.string()).nullable());
