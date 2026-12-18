// Page loaders. They return null when the shop has no offered branch: Next.js computes page metadata even when
// the layout shows "not open yet" instead of the page, so these must not assume a branch.
import { getCategoryPage, getShopProduct } from '../../../services/shop';
import { currentBranch } from './branch';

export async function loadCategory(slug: string) {
  const branch = await currentBranch();
  return branch ? getCategoryPage(branch.id, slug) : null;
}

export async function loadProduct(id: string) {
  const branch = await currentBranch();
  return branch ? getShopProduct(branch.id, id) : null;
}
