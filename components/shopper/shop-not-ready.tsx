import { BrandLogo } from '@/components/brand';

/** Shown when the database has no branch open for online shopping. */
export function ShopNotReady() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background p-6 text-center">
      <BrandLogo className="h-24 w-auto" />
      <h1 className="text-xl font-semibold text-foreground">The online shop is not open yet</h1>
      <p className="max-w-sm text-sm text-muted-foreground">Products, branches and delivery areas will appear here once they are set up.</p>
    </main>
  );
}
