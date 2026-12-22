import { describe, it, expect } from 'vitest';
import { renderMarkdown } from '../../lib/markdown';

describe('renderMarkdown', () => {
  it('escapes raw HTML / scripts (no executable tags)', () => {
    const out = renderMarkdown('<script>alert(1)</script>');
    expect(out).not.toContain('<script>');
    expect(out).toContain('&lt;script&gt;');
  });

  it('drops a javascript: link but keeps its text', () => {
    const out = renderMarkdown('[x](javascript:alert(1))');
    expect(out).not.toContain('href="javascript:');
    expect(out).toContain('x');
  });

  it('drops a protocol-relative link (no open redirect)', () => {
    const out = renderMarkdown('[x](//evil.example.com)');
    expect(out).not.toContain('<a ');
  });

  it('keeps a safe internal link', () => {
    expect(renderMarkdown('[Terms](/pages/terms)')).toContain('<a href="/pages/terms">Terms</a>');
  });

  it('renders a heading and a bold run', () => {
    expect(renderMarkdown('# Hi')).toContain('<h1>Hi</h1>');
    expect(renderMarkdown('**b**')).toContain('<strong>b</strong>');
  });
});
