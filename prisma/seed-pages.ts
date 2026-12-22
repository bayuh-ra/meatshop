// App-content static pages seed. Idempotent and additive: pages upsert by slug with `update: {}`
// so admin edits are never overwritten on re-run; required pages get a v1 snapshot; existing
// customers are grandfathered to v1 so launch blocks no one (the gate only fires on future bumps).
import { prisma } from "../lib/db";

// The customer page renders `title` as the page heading, so a body must NOT repeat the title as its
// own top-level `# heading` — that would show the title twice. Bodies here are content only.
export const PAGES = [
  { slug: "terms", title: "Terms of Service", requiresAcceptance: true, body: "Placeholder terms. Edit this in Admin → App Content → Static pages." },
  { slug: "privacy", title: "Privacy Policy", requiresAcceptance: true, body: "Placeholder privacy policy. Edit this in Admin → App Content → Static pages." },
  { slug: "faq", title: "FAQ", requiresAcceptance: false, body: "Placeholder FAQ. Edit this in Admin → App Content → Static pages." },
  { slug: "about", title: "About Jovanne’s Meat Shop", requiresAcceptance: false, body: "Placeholder. Edit this in Admin → App Content → Static pages." },
  { slug: "contact", title: "Contact us", requiresAcceptance: false, body: "Placeholder. Edit this in Admin → App Content → Static pages." },
] as const;

export async function seedPages(): Promise<void> {
  for (const p of PAGES) {
    const page = await prisma.page.upsert({
      where: { slug: p.slug },
      update: {}, // never overwrite admin edits on re-run
      create: { slug: p.slug, title: p.title, body: p.body, requiresAcceptance: p.requiresAcceptance, currentVersion: 1 },
    });
    if (p.requiresAcceptance) {
      await prisma.pageVersion.upsert({
        where: { pageId_version: { pageId: page.id, version: 1 } },
        update: {},
        create: { pageId: page.id, version: 1, title: page.title, body: page.body },
      });
    }
  }
}

/** One-time grandfather: give every customer with no acceptance for a required page a v1 acceptance,
 *  so existing customers are not hard-blocked at launch. Idempotent — a re-run finds no such customers. */
export async function backfillPageAcceptances(): Promise<number> {
  let inserted = 0;
  const required = await prisma.page.findMany({ where: { requiresAcceptance: true }, select: { id: true } });
  for (const page of required) {
    const v1 = await prisma.pageVersion.findUnique({
      where: { pageId_version: { pageId: page.id, version: 1 } },
      select: { id: true },
    });
    const customers = await prisma.user.findMany({
      where: { userType: "customer", pageAcceptances: { none: { pageId: page.id } } },
      select: { id: true },
    });
    if (customers.length === 0) continue;
    const res = await prisma.pageAcceptance.createMany({
      data: customers.map((c) => ({ userId: c.id, pageId: page.id, version: 1, pageVersionId: v1?.id ?? null })),
      skipDuplicates: true,
    });
    inserted += res.count;
  }
  return inserted;
}
