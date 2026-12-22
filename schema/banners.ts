// App-content banners shown on the customer home. A banner is a gradient card with an
// emoji, title, subtitle and an optional internal link, targeted at all branches
// (branchId null) or one branch. Values live in the `banners` table.
import { z } from 'zod';

export const GRADIENTS = [
  { label: 'Royal blue', value: 'from-primary to-primary' },
  { label: 'Mango', value: 'from-amber-400 to-orange-500' },
  { label: 'Fresh green', value: 'from-emerald-500 to-teal-500' },
  { label: 'Berry', value: 'from-pink-500 to-rose-500' },
  { label: 'Grape', value: 'from-violet-500 to-purple-600' },
  { label: 'Ocean', value: 'from-sky-500 to-cyan-500' },
  { label: 'Charcoal', value: 'from-gray-700 to-gray-900' },
] as const;

const gradientValues = GRADIENTS.map((g) => g.value) as [string, ...string[]];

// Internal path only ("/..."): a single leading slash, then no slash, whitespace or backslash.
// Rejects external URLs, javascript: URIs, and the "//host" / "/\host" vectors the browser
// resolves to an external origin (open-redirect / phishing off the customer home).
const internalHref = z.string().regex(/^\/(?!\/)[^\s\\]*$/, 'Link must be an internal path starting with /');

export const bannerCreateSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(80, 'Title is too long'),
  subtitle: z.string().trim().max(120, 'Subtitle is too long').optional(),
  color: z.enum(gradientValues),
  emoji: z.string().trim().max(16).optional(),
  href: internalHref.optional(),
  branchId: z.string().uuid('Choose a branch').nullable().optional(),
  active: z.boolean().default(true),
  sort: z.number().int().min(0).optional(),
});

// Explicit (not .partial()) so no `.default()` leaks in: an edit that omits a field leaves it
// unchanged, and an explicit null clears subtitle/emoji/href.
export const bannerUpdateSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(80, 'Title is too long').optional(),
  subtitle: z.string().trim().max(120, 'Subtitle is too long').nullable().optional(),
  color: z.enum(gradientValues).optional(),
  emoji: z.string().trim().max(16).nullable().optional(),
  href: internalHref.nullable().optional(),
  branchId: z.string().uuid('Choose a branch').nullable().optional(),
  active: z.boolean().optional(),
  sort: z.number().int().min(0).optional(),
});

export const reorderSchema = z.object({
  order: z.array(z.object({ id: z.string().uuid(), sort: z.number().int().min(0) })).min(1),
});

export type BannerCreate = z.infer<typeof bannerCreateSchema>;
export type BannerUpdate = z.infer<typeof bannerUpdateSchema>;
export type BannerReorder = z.infer<typeof reorderSchema>;
