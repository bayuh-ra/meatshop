import { requirePermission } from '../../../../../../lib/rbac/can';
import { withApi } from '../../../../../../lib/http';
import { readImportUpload } from '../../../../../../lib/ibs/read-upload';
import { fileHashSchema } from '../../../../../../schema/product';
import { confirmImport } from '../../../../../../services/product-import';

// Apply a previewed iBS export (multipart "file" + "fileHash" from the preview).
export const POST = withApi(async (req) => {
  const actor = await requirePermission('products', 'create');
  await requirePermission('products', 'update');
  const { form, file } = await readImportUpload(req);
  const hash = fileHashSchema.parse(form.get('fileHash'));
  return Response.json(await confirmImport(actor, file, hash));
});
