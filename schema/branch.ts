import { z } from 'zod';
import { clearable, optionalText } from './text';

// Branch master data. Used by the Branches form (zodResolver) and the branches API (parse).

export const branchStatusSchema = z.enum(['active', 'paused', 'closed']);

const fields = {
  code: z
    .string()
    .trim()
    .min(2, 'Use 2-20 characters')
    .max(20, 'Use 2-20 characters')
    .regex(/^[A-Za-z0-9-]+$/, 'Use letters, digits or dashes')
    .transform((v) => v.toUpperCase()),
  name: z.string().trim().min(1, 'Required').max(100),
  phone: z.string().trim().min(5, 'Enter a phone number').max(30),
  email: z
    .string()
    .trim()
    .max(254)
    .optional()
    .transform((v) => (v ? v : undefined))
    .pipe(z.string().email('Enter a valid email').optional()),
  openingHours: optionalText(100),
  pickupInstructions: optionalText(300),
};

export const branchSchema = z.object({
  ...fields,
  status: branchStatusSchema.default('active'),
  deliveryEnabled: z.boolean().default(false),
  pickupEnabled: z.boolean().default(false),
});

export const updateBranchSchema = z
  .object({
    ...fields,
    email: clearable(254, z.string().email('Enter a valid email')),
    openingHours: clearable(100),
    pickupInstructions: clearable(300),
    status: branchStatusSchema,
    deliveryEnabled: z.boolean(),
    pickupEnabled: z.boolean(),
  })
  .partial()
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: 'Nothing to update' });

/** A location only holds stock (e.g. a warehouse), so it needs just a name. The server picks its code. */
const locationName = z.string().trim().min(1, 'Enter a name').max(100);
export const locationSchema = z.object({ name: locationName });
export const updateLocationSchema = z
  .object({ name: locationName, status: z.enum(['active', 'closed']) })
  .partial()
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: 'Nothing to update' });

export type LocationInput = z.infer<typeof locationSchema>;
export type UpdateLocationInput = z.infer<typeof updateLocationSchema>;
export type BranchInput = z.infer<typeof branchSchema>;
export type UpdateBranchInput = z.infer<typeof updateBranchSchema>;
