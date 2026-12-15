import { requirePermission } from '../../../../../../lib/rbac/can';
import { withApi } from '../../../../../../lib/http';
import { readImportUpload } from '../../../../../../lib/ibs/read-upload';
import { previewImport } from '../../../../../../services/product-import';

// Preview an iBS item export (multipart "file"). Nothing is saved.
export const POST = withApi(async (req) => {
  await requirePermission('products', 'create');
  const { file } = await readImportUpload(req);
  return Response.json(await previewImport(file));
});
