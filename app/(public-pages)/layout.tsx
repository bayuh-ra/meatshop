import type { Metadata } from 'next';
import { shopViewport } from '@/constants/shop';

// Un-gated customer pages: the readable static pages (/pages/[slug]) and the re-acceptance
// screen (/accept). Kept out of (browse)/(shop) on purpose so the acceptance gate — which lives
// in those layouts — can never redirect to a page that is itself behind the gate (no loop).
export const viewport = shopViewport;
export const metadata: Metadata = { title: "Jovanne’s Meat Shop" };

export default function PublicPagesLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <main className="mx-auto w-full max-w-3xl px-4 py-8 md:px-6 md:py-12">{children}</main>
    </div>
  );
}
