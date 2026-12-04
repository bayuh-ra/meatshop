import { ShopShell } from '@/components/shopper/shop-shell';
import { shopViewport } from '@/constants/shop';

// Jovanne's Meat Shop customer website (phone, tablet and desktop).
export const viewport = shopViewport;

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return <ShopShell>{children}</ShopShell>;
}
