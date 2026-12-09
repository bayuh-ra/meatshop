'use client';

import { useRef, useState } from 'react';
import { Controller, useFormContext } from 'react-hook-form';
import { Upload } from 'lucide-react';
import { useUploadCategoryPhoto } from '@/hooks/use-categories';
import { errorMessage } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { stripes } from './category-colors';

const MAX_PHOTO_BYTES = 4 * 1024 * 1024; // keep in step with lib/storage.ts

type Props = {
  /** Public URL of the photo already saved (edit), for the first preview. */
  initialUrl: string | null;
  /** Category colour, for the striped placeholder. */
  color: string;
  name: string;
};

/**
 * Cover photo banner: picking a file uploads it at once; the returned key goes into the form's `imageKey`
 * and is saved with the category. Remove clears the key (the old photo is deleted on save).
 */
export function PhotoField({ initialUrl, color, name }: Props) {
  const { control } = useFormContext<{ imageKey?: string }>();
  const upload = useUploadCategoryPhoto();
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(initialUrl);
  const [error, setError] = useState('');

  return (
    <Controller
      control={control}
      name="imageKey"
      render={({ field, fieldState }) => (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <Label htmlFor="category-photo">Cover photo</Label>
            {preview && (
              <button
                type="button"
                disabled={upload.isPending}
                onClick={() => {
                  field.onChange(undefined);
                  setPreview(null);
                }}
                className="text-xs text-muted-foreground hover:text-destructive"
              >
                Remove photo
              </button>
            )}
          </div>
          <div className="relative aspect-[1200/520] overflow-hidden rounded-lg border border-border bg-background" style={preview ? undefined : stripes(color)}>
            {preview && (
              // eslint-disable-next-line @next/next/no-img-element -- public bucket URL
              <img src={preview} alt={`${name || 'Category'} cover`} className="absolute inset-0 size-full object-cover" />
            )}
            <span className="absolute bottom-2.5 left-2.5 rounded bg-background/85 px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">1200 × 520 photo</span>
            <input
              ref={input}
              id="category-photo"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                // Same limit as the server; caught here so a big phone photo isn't sent at all.
                if (file.size > MAX_PHOTO_BYTES) {
                  setError('Photo must be 4 MB or smaller');
                  return;
                }
                setError('');
                upload.mutate(file, {
                  onSuccess: ({ key, url }) => {
                    field.onChange(key);
                    setPreview(url);
                  },
                  onError: (err) => setError(errorMessage(err)),
                });
              }}
            />
            <Button type="button" size="sm" disabled={upload.isPending} onClick={() => input.current?.click()} className="absolute right-2.5 bottom-2.5">
              <Upload /> {upload.isPending ? 'Uploading…' : preview ? 'Replace' : 'Upload'}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">JPEG, PNG or WebP, up to 4 MB.</p>
          {(error || fieldState.error) && (
            <p role="alert" className="text-xs text-destructive">
              {error || fieldState.error?.message}
            </p>
          )}
        </div>
      )}
    />
  );
}
