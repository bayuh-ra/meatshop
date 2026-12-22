import { z } from "zod";

// The five fixed, seeded static pages. No admin-created pages.
export const PAGE_SLUGS = ["terms", "privacy", "faq", "about", "contact"] as const;
export type PageSlug = (typeof PAGE_SLUGS)[number];
export const pageSlugSchema = z.enum(PAGE_SLUGS);

// Editing the working copy of a page: title + body only. `requiresAcceptance` is deliberately NOT
// editable here — the required set is fixed by the seed (terms + privacy). Letting a silent save flip
// it would re-gate every customer with no version bump and no immutable snapshot, so the field is
// omitted and any value sent for it is stripped. Publishing a new version is a separate action (no payload).
export const pageUpdateSchema = z.object({
  title: z.string().trim().min(1, "Required").max(160),
  body: z.string().min(1, "Required").max(20000),
});
export type PageUpdateInput = z.infer<typeof pageUpdateSchema>;
