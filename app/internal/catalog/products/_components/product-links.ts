import { UNIT_LABEL } from '@/schema/shop';
import type { ProductRow } from '@/types/product';

export const PRODUCTS_PATH = '/internal/catalog/products';
const LIST_QUERY = 'products-list-query';

/** Remembers the list's filters for this browser tab, so a product's page can go back to the same list. */
export const rememberList = (query: string) => sessionStorage.setItem(LIST_QUERY, query);
export const lastListHref = () => PRODUCTS_PATH + (sessionStorage.getItem(LIST_QUERY) ?? '');

export const unitLabel = (p: Pick<ProductRow, 'unit'>) => UNIT_LABEL[p.unit];
