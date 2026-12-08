import { z } from 'zod';

// Branch master data. Used by the Branches form (zodResolver) and the branches API (parse).
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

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

// In an edit, an emptied optional field means "clear it": "" becomes null.
const clearable = (max: number, inner?: z.ZodString) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v ? v : null))
    .pipe((inner ?? z.string()).nullable());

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

export type BranchInput = z.infer<typeof branchSchema>;
export type UpdateBranchInput = z.infer<typeof updateBranchSchema>;
