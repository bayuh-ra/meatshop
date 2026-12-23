// Proof-of-delivery images show a customer's door, goods or signature, so they must not land in the public bucket.
import { afterEach, describe, expect, it, vi } from 'vitest';

const buckets = vi.hoisted(() => ({ used: [] as string[] }));
vi.mock('files-sdk/neon', () => ({ neon: ({ bucket }: { bucket: string }) => bucket }));
vi.mock('files-sdk', () => ({
  Files: class {
    constructor(private options: { adapter: string }) {}
    async upload() { buckets.used.push(this.options.adapter); }
    async delete() { buckets.used.push(this.options.adapter); }
  },
}));

const JPEG = new Uint8Array([0xff, 0xd8, 0xff]);

afterEach(() => {
  buckets.used = [];
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('proof-of-delivery storage', () => {
  it('uploads and deletes in the private bucket by default', async () => {
    vi.stubEnv('POD_BUCKET', '');
    const { uploadPodPhoto, deletePodPhoto } = await import('../../lib/storage');
    const key = await uploadPodPhoto(JPEG, 'image/jpeg');
    await deletePodPhoto(key);
    expect(key).toMatch(/^pod\//);
    expect(buckets.used).toEqual(['uploads', 'uploads']);
  });

  it('keeps catalog photos in the public bucket', async () => {
    const { uploadCatalogPhoto } = await import('../../lib/storage');
    await uploadCatalogPhoto('products', JPEG, 'image/jpeg');
    expect(buckets.used).toEqual(['catalog-images']);
  });
});
