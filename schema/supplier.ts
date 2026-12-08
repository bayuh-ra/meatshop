import { z } from 'zod';

// Supplier master data. Used by the Suppliers form (zodResolver) and the suppliers API (parse).
// `code` is server-generated and is deliberately not a field here.
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

export const supplierStatusSchema = z.enum(['active', 'inactive']);

const fields = {
  name: z.string().trim().min(1, 'Required').max(120),
  terms: optionalText(100),
  accountNo: optionalText(50),
  tin: optionalText(30),
  contactPerson: optionalText(120),
  phone: optionalText(30),
  fax: optionalText(30),
  email: z
    .string()
    .trim()
    .max(254)
    .optional()
    .transform((v) => (v ? v : undefined))
    .pipe(z.string().email('Enter a valid email').optional()),
  address: optionalText(300),
  note: optionalText(1000),
};

export const supplierSchema = z.object({
  ...fields,
  status: supplierStatusSchema.default('active'),
});

// In an edit, an emptied optional field means "clear it": "" becomes null.
const clearable = (max: number, inner?: z.ZodString) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v ? v : null))
    .pipe((inner ?? z.string()).nullable());

export const updateSupplierSchema = z
  .object({
    ...fields,
    terms: clearable(100),
    accountNo: clearable(50),
    tin: clearable(30),
    contactPerson: clearable(120),
    phone: clearable(30),
    fax: clearable(30),
    email: clearable(254, z.string().email('Enter a valid email')),
    address: clearable(300),
    note: clearable(1000),
    status: supplierStatusSchema,
  })
  .partial()
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: 'Nothing to update' });

export type SupplierInput = z.infer<typeof supplierSchema>;
export type UpdateSupplierInput = z.infer<typeof updateSupplierSchema>;
