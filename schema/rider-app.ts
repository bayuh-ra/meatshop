import { z } from 'zod';

// Inputs of the rider app's own API (/api/rider/*).

export const riderMeSchema = z
  .strictObject({ online: z.boolean(), navApp: z.enum(['google', 'waze']) })
  .partial()
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: 'Nothing to update' });

export const locationSchema = z.strictObject({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });

export const FAIL_REASONS = ['Customer unreachable', 'Wrong address', 'Refused by customer', 'Unsafe location'] as const;
export const failSchema = z.strictObject({ reason: z.string().trim().min(1, 'Say why the delivery failed').max(500) });

export const PROOF_METHODS = ['photo', 'pin', 'signature'] as const;
/** The text fields of the multipart proof form; the photo or signature file is checked by the route. */
export const proofSchema = z.object({
  method: z.enum(PROOF_METHODS, 'Choose a proof of delivery'),
  pin: z.string().regex(/^\d{6}$/, 'Enter the 6-digit PIN').optional(),
  cashCollectedCents: z.coerce.number().int().min(0).optional(),
});

export type RiderMeInput = z.infer<typeof riderMeSchema>;
export type LocationInput = z.infer<typeof locationSchema>;
export type ProofInput = z.infer<typeof proofSchema>;
export type ProofMethod = (typeof PROOF_METHODS)[number];
