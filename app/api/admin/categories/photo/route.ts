import { requirePermission } from '../../../../../lib/rbac/can';
import { HttpError, withApi } from '../../../../../lib/http';
import { catalogPhotoUrl, detectImageType, MAX_PHOTO_BYTES, uploadCatalogPhoto } from '../../../../../lib/storage';

// Cover photo upload (multipart field "file"). The form saves the returned key with the category.
export const POST = withApi(async (req) => {
  // Both the Add and the Edit form upload, so either permission is enough.
  await requirePermission('categories', 'create').catch(() => requirePermission('categories', 'update'));

  // Refuse big uploads before reading them (Next cuts buffered bodies at ~10 MB, which would
  // otherwise show up as "no file"). 64 KB of slack covers the multipart headers.
  if (Number(req.headers.get('content-length') ?? 0) > MAX_PHOTO_BYTES + 64 * 1024) {
    throw new HttpError(413, 'TOO_LARGE', 'Photo must be 4 MB or smaller');
  }

  const file = (await req.formData().catch(() => null))?.get('file');
  if (!(file instanceof File) || file.size === 0) throw new HttpError(400, 'NO_FILE', 'Choose a photo to upload');
  if (file.size > MAX_PHOTO_BYTES) throw new HttpError(413, 'TOO_LARGE', 'Photo must be 4 MB or smaller');

  const bytes = new Uint8Array(await file.arrayBuffer());
  // Trust the file's bytes, not its name or the browser's type.
  const type = detectImageType(bytes);
  if (!type) throw new HttpError(415, 'BAD_TYPE', 'Use a JPEG, PNG or WebP image');

  const key = await uploadCatalogPhoto('categories', bytes, type);
  return Response.json({ key, url: catalogPhotoUrl(key) }, { status: 201 });
});
