import { can, requirePermission } from '../../../../../../lib/rbac/can';
import { HttpError, withApi } from '../../../../../../lib/http';
import { readImportUpload } from '../../../../../../lib/ibs/read-upload';
import { fileHashSchema, importRowsSchema } from '../../../../../../schema/product';
import { confirmImport } from '../../../../../../services/product-import';

function readRows(v: FormDataEntryValue | null): unknown {
  try {
    return JSON.parse(String(v));
  } catch {
    throw new HttpError(400, 'BAD_ROWS', 'Load the file again.');
  }
}

// Import the ticked items: multipart "file", "fileHash" from the preview, and "rows" (JSON, as edited on screen).
export const POST = withApi(async (req) => {
  const actor = await requirePermission('products', 'create');
  const { form, file } = await readImportUpload(req);
  const hash = fileHashSchema.parse(form.get('fileHash'));
  const rows = importRowsSchema.parse(readRows(form.get('rows')));
  const canCreateCategories = await can(actor, 'categories', 'create');
  return Response.json(await confirmImport(actor, file, hash, rows, { canCreateCategories }));
});
