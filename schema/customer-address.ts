import { z } from 'zod';
import { addressFormSchema, addressSchema } from './address';

// A customer's saved address: the shared Philippine address and map pin, plus what to call it.

export const ADDRESS_LABELS = ['Home', 'Work', 'Office', 'Other'] as const;

const label = { label: z.enum(ADDRESS_LABELS, { error: 'Choose a label' }).optional() };

export const customerAddressSchema = addressSchema.extend(label);
export const customerAddressFormSchema = addressFormSchema.extend(label);
/** PATCH with only this makes the address the default. */
export const setDefaultAddressSchema = z.strictObject({ isDefault: z.literal(true) });

export type CustomerAddressInput = z.infer<typeof customerAddressSchema>;
export type CustomerAddressFormValues = z.input<typeof customerAddressFormSchema>;
