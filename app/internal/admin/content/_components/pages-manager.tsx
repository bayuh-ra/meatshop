'use client';

import { useState } from 'react';
import { FileText, Pencil, Save, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Panel, Pill, inputClass } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field } from '@/app/internal/_components/admin-ui';
import { Textarea } from '@/components/ui/textarea';
import { useConfirm } from '@/components/providers/confirm-provider';
import { renderMarkdown } from '@/lib/markdown';
import { useStaticPages, usePublishPage, useSavePage } from '@/hooks/use-static-pages';
import type { PageRow } from '@/prisma/helper/page';

export function PagesManager({ pages: initial, canEdit }: { pages: PageRow[]; canEdit: boolean }) {
  const { data: pages = [] } = useStaticPages(initial);
  const save = useSavePage();
  const publish = usePublishPage();
  const confirm = useConfirm();
  const [dlg, setDlg] = useState<PageRow | null>(null);

  const doPublish = async (p: PageRow) => {
    const ok = await confirm({
      title: `Publish a new version of “${p.title}”?`,
      description: p.requiresAcceptance
        ? 'Customers will be asked to accept the new version the next time they open the app.'
        : 'Records a new version. This page does not require acceptance, so customers are not interrupted.',
      confirmLabel: 'Publish new version',
    });
    if (!ok) return;
    publish.mutate(p.slug, {
      onSuccess: (r) =>
        toast.success(`${p.title} v${r.version} published`, {
          description: p.requiresAcceptance ? 'Customers will re-accept on next open.' : undefined,
        }),
      onError: (e) => toast.error(e instanceof Error ? e.message : 'Could not publish the page'),
    });
  };

  return (
    <Panel
      title={
        <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
          <FileText className="w-4 h-4 text-primary" strokeWidth={1.75} />Static pages
        </h2>
      }
      bodyClass="p-0"
    >
      <ul className="divide-y divide-border">
        {pages.map((p) => (
          <li key={p.id} className="px-5 py-3 flex flex-wrap items-center gap-4">
            <div className="flex-1 min-w-[200px]">
              <p className="font-medium text-foreground">{p.title}</p>
              <p className="text-xs text-muted-foreground">
                /{p.slug} · version <b>v{p.currentVersion}</b>
              </p>
            </div>
            {p.requiresAcceptance && <Pill>Requires acceptance</Pill>}
            {canEdit && (
              <div className="flex items-center gap-1">
                <Button size="sm" variant="ghost" onClick={() => setDlg(p)}>
                  <Pencil className="w-4 h-4" strokeWidth={1.75} />Edit
                </Button>
                <Button size="sm" variant="outline" disabled={publish.isPending} onClick={() => doPublish(p)}>
                  <Send className="w-4 h-4" strokeWidth={1.75} />Publish new version
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>

      {dlg && (
        <PageDialog
          page={dlg}
          saving={save.isPending}
          onClose={() => setDlg(null)}
          onSave={(data) =>
            save.mutate(
              { slug: dlg.slug, ...data },
              {
                onSuccess: () => {
                  toast.success('Page saved', { description: 'Working copy updated. Publish a new version to require re-acceptance.' });
                  setDlg(null);
                },
                onError: (e) => toast.error(e instanceof Error ? e.message : 'Could not save the page'),
              },
            )
          }
        />
      )}
    </Panel>
  );
}

type FormData = { title: string; body: string };

function PageDialog({
  page,
  saving,
  onClose,
  onSave,
}: {
  page: PageRow;
  saving: boolean;
  onClose: () => void;
  onSave: (data: FormData) => void;
}) {
  const [f, setF] = useState<FormData>({ title: page.title, body: page.body });

  const submit = () => {
    if (!f.title.trim()) return toast.error('Title is required');
    if (!f.body.trim()) return toast.error('Body is required');
    onSave({ title: f.title.trim(), body: f.body });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>Edit “{page.title}”</DialogTitle>
          <DialogDescription>
            Markdown. Saving updates the live working copy at /pages/{page.slug}. To require re-acceptance, publish a new version.
          </DialogDescription>
        </DialogHeader>
        <Field label="Title">
          <input className={inputClass} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        </Field>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Field label="Body (Markdown)">
            <Textarea rows={16} className="font-mono text-sm" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
          </Field>
          <div>
            <p className="text-xs font-medium text-muted-foreground mb-1.5">Preview</p>
            <div
              className="rounded-lg border border-border p-3 h-[360px] overflow-y-auto prose prose-sm max-w-none"
              dangerouslySetInnerHTML={{ __html: renderMarkdown(f.body) }}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={saving}>
            <Save className="w-4 h-4" strokeWidth={1.75} />Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
