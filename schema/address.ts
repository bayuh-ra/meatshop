import { z } from 'zod';
import { optionalText } from './text';

// A Philippine address with its map pin. Used by address forms (zodResolver) and their APIs (parse).

const inPhilippines = ({ lat, lng }: { lat: number; lng: number }) => lat >= 4 && lat <= 21.5 && lng >= 116 && lng <= 127;

/** The barangay is enough: the server looks up its city, province and region. */
export const addressSchema = z.object({
  barangayCode: z.string().min(1, 'Choose the barangay').max(10),
  postalCode: z
    .string()
    .trim()
    .regex(/^\d{4}$/, 'Enter the 4-digit postal code'),
  streetAddress: z.string().trim().min(1, 'Enter the building no. and street').max(200),
  landmark: optionalText(200),
  pin: z
    .object({ lat: z.number(), lng: z.number() }, { error: 'Place the pin on the map' })
    .refine(inPhilippines, 'The pin must be in the Philippines'),
});

/** The form also holds the choices that lead to the barangay. Some cities have no province. */
export const addressFormSchema = addressSchema.extend({
  regionCode: z.string().min(1, 'Choose the region'),
  provinceCode: z.string().optional(),
  cityCode: z.string().min(1, 'Choose the city or municipality'),
});

export type AddressInput = z.infer<typeof addressSchema>;
export type AddressFormValues = z.input<typeof addressFormSchema>;
