import { idSchema } from '../../../../../../schema/access';
import { photoOrderSchema } from '../../../../../../schema/product';
import { addPhoto, removePhoto, reorderPhotos } from '../../../../../../services/products';
import { requirePermission } from '../../../../../../lib/rbac/can';
import { HttpError, withApi } from '../../../../../../lib/http';
import { detectImageType, MAX_PHOTO_BYTES, uploadCatalogPhoto } from '../../../../../../lib/storage';

type Ctx = { params: Promise<{ id: string }> };

// Product photos (up to 4). Upload: multipart "file". Delete: ?photoId=. Order: { ids } first = main photo.
export const POST = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission('products', 'update');
  const id = idSchema.parse((await params).id);
  if (Number(req.headers.get('content-length') ?? 0) > MAX_PHOTO_BYTES + 64 * 1024) {
    throw new HttpError(413, 'TOO_LARGE', 'Photo must be 4 MB or smaller');
  }
  const file = (await req.formData().catch(() => null))?.get('file');
  if (!(file instanceof File) || file.size === 0) throw new HttpError(400, 'NO_FILE', 'Choose a photo to upload');
  if (file.size > MAX_PHOTO_BYTES) throw new HttpError(413, 'TOO_LARGE', 'Photo must be 4 MB or smaller');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = detectImageType(bytes);
  if (!type) throw new HttpError(415, 'BAD_TYPE', 'Use a JPEG, PNG or WebP image');
  const key = await uploadCatalogPhoto('products', bytes, type);
  return Response.json(await addPhoto(actor, id, key), { status: 201 });
});

export const DELETE = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission('products', 'update');
  const id = idSchema.parse((await params).id);
  const photoId = idSchema.parse(new URL(req.url).searchParams.get('photoId'));
  await removePhoto(actor, id, photoId);
  return Response.json({ ok: true });
});

export const PUT = withApi(async (req, { params }: Ctx) => {
  const actor = await requirePermission('products', 'update');
  const id = idSchema.parse((await params).id);
  const { ids } = photoOrderSchema.parse(await req.json().catch(() => ({})));
  await reorderPhotos(actor, id, ids);
  return Response.json({ ok: true });
});
