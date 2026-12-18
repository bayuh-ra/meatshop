import { peso } from '@/lib/logic';
import { UNIT_LABEL, type ShopUnit } from '@/schema/shop';

export const priceText = (cents: number, unit: ShopUnit) => `${peso(cents / 100)} / ${UNIT_LABEL[unit]}`;
export const gramsText = (g: number) => (g >= 1000 ? `${g / 1000} kg` : `${g} g`);
