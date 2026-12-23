import { z } from 'zod';
import { emailSchema, passwordSchema, usernameSchema } from './auth';
import { nameSchema } from './access';
import { clearable, optionalText } from './text';

// The shop's own riders. Used by the Riders forms (zodResolver) and the riders API (parse).
// A rider is a branch staff login with the Rider role, plus vehicle details.

export const vehicleSchema = z.enum(['bicycle', 'motorcycle', 'car', 'van']);

const plateNo = z.string().trim().toUpperCase().min(1, 'Required').max(20);

// Lenient: digits with optional +, spaces, dashes or brackets (mobile or landline).
const phone = z.string().refine((v) => /^\+?[\d\s()-]+$/.test(v) && /^(\D*\d){7,15}\D*$/.test(v), 'Enter a valid phone number');

export const riderSchema = z.object({
  branchId: z.uuid('Choose a branch'),
  name: nameSchema,
  username: usernameSchema,
  email: emailSchema,
  password: passwordSchema,
  vehicle: vehicleSchema,
  plateNo,
  phone: optionalText(30).pipe(phone.optional()),
  navApp: optionalText(30),
});

export const updateRiderSchema = z
  .object({
    vehicle: vehicleSchema,
    plateNo,
    // 'offline' reinstates a suspended rider. 'online' is set by the rider, never by an admin.
    status: z.enum(['offline', 'suspended']),
    phone: clearable(30, phone),
    navApp: clearable(30),
  })
  .partial()
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: 'Nothing to update' });

export type RiderInput = z.infer<typeof riderSchema>;
export type UpdateRiderInput = z.infer<typeof updateRiderSchema>;
