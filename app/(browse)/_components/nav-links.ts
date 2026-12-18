import { House, LayoutGrid, ReceiptText, ShoppingCart, User } from 'lucide-react';

export const SHOP_LINKS = [
  { href: '/', label: 'Home', icon: House },
  { href: '/categories', label: 'Categories', icon: LayoutGrid },
  { href: '/cart', label: 'Cart', icon: ShoppingCart },
  { href: '/my-orders', label: 'Orders', icon: ReceiptText },
  { href: '/account', label: 'Account', icon: User },
] as const;

export const isActive = (pathname: string, href: string) =>
  href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`) || (href === '/categories' && pathname.startsWith('/category/'));
