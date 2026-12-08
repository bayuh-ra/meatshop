import { randomUUID } from 'node:crypto';
import { Files } from 'files-sdk';
import { neon } from 'files-sdk/neon';

// Catalog photos (categories now, products later) in the public Neon Object Storage bucket.
// Credentials (AWS_* from `neon deploy`) stay on the server; the browser only ever gets public URLs.

export const CATALOG_BUCKET = 'catalog-images';
export const PHOTO_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const;
export type PhotoType = keyof typeof PHOTO_TYPES;
export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;

let files: Files | null = null;
// Created on first use, so importing this module never needs AWS_* (tests, builds).
function bucket(): Files {
  files ??= new Files({ adapter: neon({ bucket: CATALOG_BUCKET }) });
  return files;
}

/** The real image type from the file's first bytes (not its name), or null. */
export function detectImageType(bytes: Uint8Array): PhotoType | null {
  const at = (i: number, ...b: number[]) => b.every((x, j) => bytes[i + j] === x);
  if (bytes.length >= 3 && at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (bytes.length >= 8 && at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (bytes.length >= 12 && at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  return null;
}

/** Uploads under a new key every time (no stale caches) and returns the key. */
export async function uploadCatalogPhoto(folder: 'categories' | 'products', bytes: Uint8Array, type: PhotoType): Promise<string> {
  const key = `${folder}/${randomUUID()}.${PHOTO_TYPES[type]}`;
  await bucket().upload(key, bytes, { contentType: type });
  return key;
}

export async function deleteCatalogPhoto(key: string): Promise<void> {
  await bucket().delete(key);
}

/** Public (anonymous) URL of a photo: path-style on the branch's storage endpoint. */
export function catalogPhotoUrl(key: string | null): string | null {
  if (!key) return null;
  const endpoint = (process.env.AWS_ENDPOINT_URL_S3 ?? '').replace(/\/+$/, '');
  return `${endpoint}/${CATALOG_BUCKET}/${key}`;
}
