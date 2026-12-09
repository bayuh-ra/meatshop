import { beforeEach, describe, expect, it, vi } from 'vitest';

const { upload, del, neon } = vi.hoisted(() => ({
  upload: vi.fn(),
  del: vi.fn(),
  neon: vi.fn((opts: { bucket: string }) => opts),
}));
vi.mock('files-sdk', () => ({
  Files: vi.fn(function (this: Record<string, unknown>) {
    this.upload = upload;
    this.delete = del;
  }),
}));
vi.mock('files-sdk/neon', () => ({ neon }));

import { catalogPhotoUrl, deleteCatalogPhoto, detectImageType, uploadCatalogPhoto } from '../../lib/storage';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]);
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);

beforeEach(() => {
  upload.mockReset().mockResolvedValue(undefined);
  del.mockReset().mockResolvedValue(undefined);
});

describe('detectImageType', () => {
  it('detects jpeg, png and webp from bytes', () => {
    expect(detectImageType(JPEG)).toBe('image/jpeg');
    expect(detectImageType(PNG)).toBe('image/png');
    expect(detectImageType(WEBP)).toBe('image/webp');
  });
  it('returns null for a PDF header (%PDF)', () => expect(detectImageType(PDF)).toBeNull());
  it('returns null for too few bytes', () => expect(detectImageType(new Uint8Array([0xff]))).toBeNull());
});

describe('uploadCatalogPhoto', () => {
  it('upload key looks like categories/<uuid>.jpg', async () => {
    const key = await uploadCatalogPhoto('categories', JPEG, 'image/jpeg');
    expect(key).toMatch(/^categories\/[0-9a-f-]{36}\.jpg$/);
    expect(upload).toHaveBeenCalledWith(key, JPEG, { contentType: 'image/jpeg' });
    expect(neon).toHaveBeenCalledWith({ bucket: 'catalog-images' });
  });
  it('two uploads get different keys', async () => {
    const a = await uploadCatalogPhoto('categories', PNG, 'image/png');
    const b = await uploadCatalogPhoto('categories', PNG, 'image/png');
    expect(a).not.toBe(b);
    expect(a.endsWith('.png')).toBe(true);
  });
});

describe('deleteCatalogPhoto', () => {
  it('deletes by key', async () => {
    await deleteCatalogPhoto('categories/a.jpg');
    expect(del).toHaveBeenCalledWith('categories/a.jpg');
  });
});

describe('catalogPhotoUrl', () => {
  it('builds the public path', () => {
    vi.stubEnv('AWS_ENDPOINT_URL_S3', 'https://s3.example/');
    expect(catalogPhotoUrl('categories/a.jpg')).toBe('https://s3.example/catalog-images/categories/a.jpg');
    vi.unstubAllEnvs();
  });
  it('null stays null', () => expect(catalogPhotoUrl(null)).toBeNull());
});
