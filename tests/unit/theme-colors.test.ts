import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const LEGACY = /#(c8151d|ec1b26|2a2322|372e2f|ae754d|faf6f2|faf7f5|a3111a)\b/i;
// Category colour palettes are user data (stored per category), not theme.
const ALLOW = ['app/internal/catalog/categories/_components/category-colors.ts'];

function walk(dirs: string[], ext: RegExp): string[] {
  const out: string[] = [];
  const visit = (p: string) => {
    if (statSync(p).isDirectory()) readdirSync(p).forEach((n) => visit(join(p, n)));
    else if (ext.test(p)) out.push(p.replace(/\\/g, '/'));
  };
  dirs.forEach(visit);
  return out;
}

describe('theme colours', () => {
  it('no legacy brand hex left in app, components, constants', () => {
    const hits = walk(['app', 'components', 'constants'], /\.(tsx?|css)$/)
      .filter((f) => !ALLOW.includes(f) && LEGACY.test(readFileSync(f, 'utf8')));
    expect(hits).toEqual([]);
  });

  it('globals.css defines the client palette', () => {
    const css = readFileSync('app/globals.css', 'utf8');
    expect(css).toMatch(/--primary:\s*#e10600/);
    expect(css).toMatch(/--brand-ink:\s*#1a1a1a/);
    expect(css).toMatch(/--background:\s*#f5f5f5/);
  });
});
