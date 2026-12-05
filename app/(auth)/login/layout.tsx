import { ShopShell } from '@/components/shopper/shop-shell';
import { shopViewport } from '@/constants/shop';

// Customer auth pages keep the shop header and shop context (same look as before the move).
export const viewport = shopViewport;

export default function CustomerAuthLayout({ children }: { children: React.ReactNode }) {
  return <ShopShell>{children}</ShopShell>;
}
