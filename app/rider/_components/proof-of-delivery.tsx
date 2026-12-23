'use client';

import { useEffect, useRef, useState } from 'react';
import { Camera, Eraser, KeyRound, PenLine, RefreshCcw } from 'lucide-react';
import { toast } from 'sonner';

const MAX_SIDE = 1600;

/** Phone photos are often over the 4 MB upload limit, so they are shrunk to a JPEG first. */
async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  img.close();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), 'image/jpeg', 0.8));
}

/** Opens the phone camera and previews the shot. */
export function PhotoCapture({ value, onChange, label = 'Take delivery photo' }: { value: Blob | null; onChange: (v: Blob | null) => void; label?: string }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    try {
      const blob = await shrink(file);
      setUrl(URL.createObjectURL(blob));
      onChange(blob);
    } catch {
      toast.error('Could not read that photo. Please take it again.');
    }
  };

  if (value && url) {
    return (
      <div className="relative h-44 overflow-hidden rounded-lg border border-[#eadfd6]">
        {/* eslint-disable-next-line @next/next/no-img-element -- local preview of the captured photo */}
        <img src={url} alt="Delivery photo" className="h-full w-full object-cover" />
        <button type="button" aria-label="Retake photo" onClick={() => { setUrl(null); onChange(null); }} className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-stone-700 shadow"><RefreshCcw className="h-4 w-4" /></button>
      </div>
    );
  }
  return (
    <label className="flex h-40 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-[#d8c3b0] bg-white text-stone-600 transition-colors focus-within:border-primary hover:border-primary hover:text-primary">
      <Camera className="h-7 w-7" strokeWidth={1.75} />
      <span className="text-sm font-medium">{label}</span>
      <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
    </label>
  );
}

/** The server checks the PIN; the rider's phone never has it. */
export function PinEntry({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <p className="mb-1.5 flex items-center gap-1.5 text-sm text-stone-700"><KeyRound className="h-4 w-4" /> Ask the customer for their 6-digit delivery PIN</p>
      <input inputMode="numeric" autoComplete="one-time-code" aria-label="Delivery PIN" maxLength={6} value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
        className="h-14 w-full rounded-lg border-2 border-[#d8c3b0] bg-white text-center text-2xl font-bold tracking-[0.5em] outline-none focus:border-primary" placeholder="••••••" />
    </div>
  );
}

/** Hands back the signature as a PNG, or null once cleared. */
export function SignaturePad({ onChange }: { onChange: (signature: Blob | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [strokes, setStrokes] = useState(0);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.width = c.offsetWidth * 2;
    c.height = c.offsetHeight * 2;
    const ctx = c.getContext('2d')!;
    // A white page, so the saved PNG is not transparent.
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.scale(2, 2);
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#1a1a1a';
  }, []);

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    drawing.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    const ctx = e.currentTarget.getContext('2d')!;
    const [x, y] = pos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const ctx = e.currentTarget.getContext('2d')!;
    const [x, y] = pos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    setStrokes((n) => n + 1);
    ref.current?.toBlob((blob) => onChange(blob), 'image/png');
  };
  const clear = () => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    setStrokes(0);
    onChange(null);
  };

  return (
    <div>
      <p className="text-sm text-stone-700 mb-1.5 flex items-center gap-1.5"><PenLine className="w-4 h-4" /> Ask the customer to sign below</p>
      <div className="relative">
        <canvas ref={ref} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up}
          className="w-full h-40 rounded-lg border-2 border-[#d8c3b0] bg-white touch-none cursor-crosshair" aria-label="Signature pad" />
        {strokes === 0 && <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-stone-400">Sign here</span>}
        <button type="button" aria-label="Clear signature" onClick={clear} className="absolute top-2 right-2 bg-white rounded-full w-11 h-11 flex items-center justify-center shadow border border-stone-200"><Eraser className="w-4 h-4 text-stone-600" /></button>
      </div>
    </div>
  );
}
