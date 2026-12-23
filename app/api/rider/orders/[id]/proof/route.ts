import { idSchema } from '../../../../../../schema/access';
import { requireRider } from '../../../../../../lib/auth/rider';
import { HttpError, withApi } from '../../../../../../lib/http';
import { detectImageType, MAX_PHOTO_BYTES } from '../../../../../../lib/storage';
import { proofSchema } from '../../../../../../schema/rider-app';
import { deliverWithProof, type ProofImage } from '../../../../../../services/proof-of-delivery';

type Ctx = { params: Promise<{ id: string }> };

// Completes a delivery. Multipart: method (photo | pin | signature), cashCollectedCents for COD,
// and the matching "photo" or "signature" image file, or "pin".
export const POST = withApi(async (req, { params }: Ctx) => {
  const me = await requireRider();
  const id = idSchema.parse((await params).id);
  const tooLarge = new HttpError(413, 'TOO_LARGE', 'Photo must be 4 MB or smaller');
  if (Number(req.headers.get('content-length') ?? 0) > MAX_PHOTO_BYTES + 64 * 1024) throw tooLarge;
  const form = await req.formData().catch(() => null);
  const field = (name: string) => form?.get(name) ?? undefined;
  const input = proofSchema.parse({ method: field('method'), pin: field('pin'), cashCollectedCents: field('cashCollectedCents') });

  let image: ProofImage | null = null;
  const file = input.method === 'pin' ? undefined : field(input.method);
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_PHOTO_BYTES) throw tooLarge;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = detectImageType(bytes);
    if (!type) throw new HttpError(415, 'BAD_TYPE', 'Use a JPEG, PNG or WebP image');
    image = { bytes, type };
  }
  await deliverWithProof(me, id, input, image);
  return Response.json({ ok: true });
});
