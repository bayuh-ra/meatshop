import { HttpError } from '../http';

export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

/** The multipart form of an import request, with its "file" checked and read. */
export async function readImportUpload(req: Request): Promise<{ form: FormData; file: { name: string; bytes: Uint8Array } }> {
  // Refuse big uploads before reading them; 64 KB of slack covers the multipart headers.
  if (Number(req.headers.get('content-length') ?? 0) > MAX_IMPORT_BYTES + 64 * 1024) {
    throw new HttpError(413, 'TOO_LARGE', 'File is over 2 MB');
  }
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!form || !(file instanceof File) || file.size === 0) throw new HttpError(400, 'NO_FILE', 'Choose the iBS export file');
  if (file.size > MAX_IMPORT_BYTES) throw new HttpError(413, 'TOO_LARGE', 'File is over 2 MB');
  return { form, file: { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) } };
}
