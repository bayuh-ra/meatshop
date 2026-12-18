import { Beef, createLucideIcon, Drumstick, Egg, Fish, Ham, PawPrint, ShoppingBasket } from 'lucide-react';
import { categoryIconKey, type CategoryIconKey } from '@/constants/category-icons';

// Lucide has no sausage or rice bowl, so these two are drawn in its style.
const Sausage = createLucideIcon('sausage', [
  ['path', { d: 'M16.2 3.2a3.3 3.3 0 0 1 4.6 4.6L7.8 20.8a3.3 3.3 0 0 1-4.6-4.6Z', key: 'a' }],
  ['path', { d: 'M9.2 14.8c-.4-1.8 1.8-1.4 1.6-3.2s1.8-1.2 1.6-3 1.6-1.2 2-2.6', key: 'b' }],
]);
const RiceBowl = createLucideIcon('rice-bowl', [
  ['path', { d: 'M3 12h18a9 9 0 0 1-5 8H8a9 9 0 0 1-5-8Z', key: 'a' }],
  ['path', { d: 'M5 12a7 6.5 0 0 1 14 0', key: 'b' }],
  ['path', { d: 'm9.5 9.2.8-.8M13 8.2l.9.7', key: 'c' }],
]);

const ICONS = {
  chicken: Drumstick,
  pork: Ham,
  beef: Beef,
  processed: Sausage,
  pet: PawPrint,
  rice: RiceBowl,
  seafood: Fish,
  egg: Egg,
  other: ShoppingBasket,
} satisfies Record<CategoryIconKey, unknown>;

/** The icon for a category, picked from its name. The customer app and the admin both use this one. */
export function CategoryIcon({ name, className }: { name: string; className?: string }) {
  const Icon = ICONS[categoryIconKey(name)];
  return <Icon className={className} strokeWidth={1.6} aria-hidden />;
}
