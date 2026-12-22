import { notFound } from 'next/navigation';
import { getPublicPage } from '@/services/pages';
import { renderMarkdown } from '@/lib/markdown';

// Customer-facing view of one static page. Renders the live working copy as sanitized Markdown.
// An unknown slug (no page row) is a 404.
export default async function PublicPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = await getPublicPage(slug);
  if (!page) notFound();
  return (
    <article className="prose prose-sm max-w-none text-brand-ink">
      <h1>{page.title}</h1>
      <div dangerouslySetInnerHTML={{ __html: renderMarkdown(page.body) }} />
    </article>
  );
}
