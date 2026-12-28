import { z } from 'zod';
import { optionalText } from './text';

// What makes a staff login a rider. Shared by the Riders form and the Users form.

export const vehicleSchema = z.enum(['bicycle', 'motorcycle', 'car', 'van']);

export const plateNoSchema = z.string().trim().toUpperCase().min(1, 'Required').max(20);

// Lenient: digits with optional +, spaces, dashes or brackets (mobile or landline).
export const phoneSchema = z.string().refine((v) => /^\+?[\d\s()-]+$/.test(v) && /^(\D*\d){7,15}\D*$/.test(v), 'Enter a valid phone number');

export const riderDetailsSchema = z.object({
  vehicle: vehicleSchema,
  plateNo: plateNoSchema,
  phone: optionalText(30).pipe(phoneSchema.optional()),
});
