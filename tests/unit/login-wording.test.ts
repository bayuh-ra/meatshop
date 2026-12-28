import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The project says "login" / "log in". Library names such as `signIn` or "/sign-in/username" do not match.
const BANNED = /(?<![/\w])sign(?:ing|ed)?[ -]in\b/i;
const ROOTS = ['components/shopper', 'app/(browse)', 'app/(shop)'];

describe('customer-facing files', () => {
  it('say "login", not the other wording', () => {
    const found = ROOTS.flatMap((root) =>
      readdirSync(root, { recursive: true, encoding: 'utf8' })
        .filter((name) => /\.tsx?$/.test(name))
        .flatMap((name) => readFileSync(join(root, name), 'utf8').split('\n').flatMap((line, i) => (BANNED.test(line) ? [`${root}/${name}:${i + 1}`] : []))),
    );
    expect(found).toEqual([]);
  });
});
