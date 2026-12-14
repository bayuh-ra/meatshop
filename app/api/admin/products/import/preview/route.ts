import { requirePermission } from '../../../../../../lib/rbac/can';
import { withApi } from '../../../../../../lib/http';
import { readImportUpload } from '../../../../../../lib/ibs/read-upload';
import { previewImport } from '../../../../../../services/product-import';

// Preview an iBS item export (multipart "file"). Nothing is saved. Importing creates and updates products.
export const POST = withApi(async (req) => {
  const actor = await requirePermission('products', 'create');
  await requirePermission('products', 'update');
  const { file } = await readImportUpload(req);
  return Response.json(await previewImport(actor, file));
});
