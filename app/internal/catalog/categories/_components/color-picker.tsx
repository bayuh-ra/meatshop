'use client';

import { useSyncExternalStore } from 'react';
import { HexColorInput, HexColorPicker } from 'react-colorful';
import { Check, Pipette } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { NO_COLOR, PRESET_COLORS, toHex6 } from './category-colors';

// Chrome and Edge only; checked on the client so the server render matches.
type EyeDropperCtor = new () => { open: () => Promise<{ sRGBHex: string }> };
const noSubscribe = () => () => {};
const useEyeDropper = () =>
  useSyncExternalStore(
    noSubscribe,
    () => (typeof window !== 'undefined' && 'EyeDropper' in window ? (window as unknown as { EyeDropper: EyeDropperCtor }).EyeDropper : null),
    () => null,
  );

type Props = {
  id: string;
  value: string | undefined;
  onChange: (hex: string) => void;
  /** Colours other categories already use, shown after the presets. */
  inUse: string[];
  invalid?: boolean;
};

/** Colour square + hue slider, eyedropper, HEX box and swatches. Always emits lowercase #rrggbb. */
export function ColorPicker({ id, value, onChange, inUse, invalid }: Props) {
  const EyeDropper = useEyeDropper();
  const current = value ?? NO_COLOR;
  const emit = (v: string) => {
    const hex = toHex6(v);
    if (hex) onChange(hex);
  };

  const swatch = (hex: string, label: string) => (
    <button
      key={hex}
      type="button"
      onClick={() => emit(hex)}
      aria-label={label}
      aria-pressed={value === hex}
      title={label}
      className="relative size-7 rounded-md border border-border outline-none focus-visible:ring-2 focus-visible:ring-ring"
      style={{ backgroundColor: hex }}
    >
      {value === hex && <Check className="absolute inset-0 m-auto size-4 text-background mix-blend-difference" aria-hidden />}
    </button>
  );

  return (
    <div className={cn('space-y-3 rounded-lg border p-3', invalid ? 'border-destructive' : 'border-border')}>
      <HexColorPicker color={current} onChange={emit} className="category-color-picker" />

      <div className="flex items-center gap-2">
        {EyeDropper && (
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label="Pick a colour from the screen"
            onClick={() =>
              new EyeDropper()
                .open()
                .then((r) => emit(r.sRGBHex))
                .catch(() => {}) // closed with Esc
            }
          >
            <Pipette />
          </Button>
        )}
        <span className="size-9 shrink-0 rounded-md border border-border" style={{ backgroundColor: current }} aria-hidden />
        <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
          HEX
        </label>
        <HexColorInput
          id={id}
          color={value ?? ''}
          onChange={emit}
          prefixed
          placeholder="#e10600"
          aria-invalid={invalid}
          className="h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 font-mono text-sm uppercase outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>

      <div className="space-y-1.5">
        <p className="text-xs text-muted-foreground">Colours</p>
        <div className="flex flex-wrap gap-1.5">{PRESET_COLORS.map((p) => swatch(p.hex, p.name))}</div>
      </div>
      {inUse.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground">Used by other categories</p>
          <div className="flex flex-wrap gap-1.5">{inUse.map((hex) => swatch(hex, hex))}</div>
        </div>
      )}
    </div>
  );
}
