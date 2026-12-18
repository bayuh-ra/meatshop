import { ImageOff } from 'lucide-react';

/** Small square product photo, or a "no photo" box. */
export function ProductThumb({ url }: { url: string | null | undefined }) {
  if (!url) {
    return (
      <span className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-dashed border-primary/30 bg-primary/5 text-primary">
        <ImageOff className="size-4" aria-hidden />
      </span>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element -- public bucket URL
  return <img src={url} alt="" loading="lazy" className="size-11 shrink-0 rounded-lg bg-muted object-cover" />;
}
