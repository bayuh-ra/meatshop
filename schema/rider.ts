import { z } from 'zod';
import { emailSchema, passwordSchema, usernameSchema } from './auth';
import { nameSchema } from './access';
import { phoneSchema, plateNoSchema, riderDetailsSchema, vehicleSchema } from './rider-details';
import { clearable, optionalText } from './text';

// The shop's own riders. Used by the Riders forms (zodResolver) and the riders API (parse).
// A rider is a branch staff login with the Rider role, plus vehicle details.

export const riderSchema = z.object({
  branchId: z.uuid('Choose a branch'),
  name: nameSchema,
  username: usernameSchema,
  email: emailSchema,
  password: passwordSchema,
  ...riderDetailsSchema.shape,
  navApp: optionalText(30),
});

export const updateRiderSchema = z
  .object({
    vehicle: vehicleSchema,
    plateNo: plateNoSchema,
    // 'offline' reinstates a suspended rider. 'online' is set by the rider, never by an admin.
    status: z.enum(['offline', 'suspended']),
    phone: clearable(30, phoneSchema),
    navApp: clearable(30),
  })
  .partial()
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: 'Nothing to update' });

export type RiderInput = z.infer<typeof riderSchema>;
export type UpdateRiderInput = z.infer<typeof updateRiderSchema>;
