'use client';

import { useState } from 'react';
import { Plus, Pencil, Trash2, ArrowUp, ArrowDown, Image as ImageIcon, Save } from 'lucide-react';
import { toast } from 'sonner';
import { Panel, Pill, inputClass, selectClass } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, Toggle } from '@/app/internal/_components/admin-ui';
import { cn } from '@/lib/utils';
import { useConfirm } from '@/components/providers/confirm-provider';
import { GRADIENTS } from '@/schema/banners';
import { useBanners, useDeleteBanner, useReorderBanners, useSaveBanner } from '@/hooks/use-banners';
import type { BannerRow } from '@/prisma/helper/banner';

type Branch = { id: string; name: string };
type CardLike = { title: string; subtitle?: string | null; color: string; emoji?: string | null };

function BannerCard({ b, small }: { b: CardLike; small?: boolean }) {
  return (
    <div className={cn('relative overflow-hidden rounded-2xl bg-gradient-to-r text-white shadow-sm', b.color, small ? 'p-3 h-20' : 'p-4 h-28')}>
      <div className="relative z-10 max-w-[70%]">
        <p className={cn('font-bold leading-tight', small ? 'text-sm' : 'text-base')}>{b.title || 'Banner title'}</p>
        <p className={cn('opacity-90 mt-0.5', small ? 'text-[11px]' : 'text-xs')}>{b.subtitle || 'Subtitle'}</p>
        {!small && <span className="inline-block mt-2 text-[10px] font-semibold bg-white/25 rounded-full px-2 py-0.5">Shop now</span>}
      </div>
      <span className={cn('absolute right-3 top-1/2 -translate-y-1/2', small ? 'text-4xl' : 'text-6xl')}>{b.emoji}</span>
    </div>
  );
}

export function BannersManager({ banners: initial, branches, canEdit }: { banners: BannerRow[]; branches: Branch[]; canEdit: boolean }) {
  const { data: banners = [] } = useBanners(initial);
  const save = useSaveBanner();
  const del = useDeleteBanner();
  const reorder = useReorderBanners();
  const confirm = useConfirm();
  const [dlg, setDlg] = useState<BannerRow | 'new' | null>(null);

  const branchName = (id: string | null) => (id ? branches.find((x) => x.id === id)?.name ?? 'Branch' : 'All branches');

  const toggleActive = (b: BannerRow) => {
    save.mutate(
      { id: b.id, active: !b.active },
      { onSuccess: () => toast.success(b.active ? 'Banner hidden' : 'Banner published', { description: 'The customer home updates on next load.' }) },
    );
  };

  const remove = async (b: BannerRow) => {
    if (!(await confirm({ title: `Delete banner “${b.title}”?`, description: 'It is removed from the customer home.', confirmLabel: 'Delete', destructive: true }))) return;
    del.mutate(b.id, { onSuccess: () => toast.success('Banner deleted') });
  };

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= banners.length) return;
    const ids = banners.map((b) => b.id);
    [ids[i], ids[j]] = [ids[j], ids[i]];
    reorder.mutate(ids.map((id, index) => ({ id, sort: index })));
  };

  const live = banners.filter((b) => b.active);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-5 items-start">
      <Panel
        title={<h2 className="text-base font-semibold text-foreground flex items-center gap-2"><ImageIcon className="w-4 h-4 text-primary" strokeWidth={1.75} />Banners</h2>}
        action={canEdit && <Button size="sm" onClick={() => setDlg('new')}><Plus className="w-4 h-4" strokeWidth={1.75} />New banner</Button>}
        bodyClass="p-0"
      >
        {banners.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted-foreground">No banners yet. Create one to show it on the customer home.</p>
        ) : (
          <ul className="divide-y divide-border">
            {banners.map((b, i) => (
              <li key={b.id} className="px-4 sm:px-5 py-3 flex flex-wrap items-center gap-3 sm:gap-4">
                <div className="w-full sm:w-56 shrink-0"><BannerCard b={b} small /></div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-foreground truncate">{b.title}</p>
                  <p className="text-xs text-muted-foreground truncate">{b.subtitle}</p>
                  <div className="mt-1 flex gap-1">
                    <Pill>{branchName(b.branchId)}</Pill>
                    <Pill className={b.active ? 'bg-green-100 text-green-800' : ''}>{b.active ? 'Live' : 'Hidden'}</Pill>
                  </div>
                </div>
                {canEdit && (
                  <div className="flex items-center gap-1">
                    <Toggle checked={b.active} onChange={() => toggleActive(b)} label="Active" />
                    <Button size="icon" variant="ghost" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="w-4 h-4" strokeWidth={1.75} /></Button>
                    <Button size="icon" variant="ghost" disabled={i === banners.length - 1} onClick={() => move(i, 1)}><ArrowDown className="w-4 h-4" strokeWidth={1.75} /></Button>
                    <Button size="icon" variant="ghost" onClick={() => setDlg(b)}><Pencil className="w-4 h-4" strokeWidth={1.75} /></Button>
                    <Button size="icon" variant="ghost" className="text-[#dc2626]" onClick={() => remove(b)}><Trash2 className="w-4 h-4" strokeWidth={1.75} /></Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {/* Live phone preview */}
      <div className="xl:sticky xl:top-20 space-y-2">
        <p className="text-sm font-medium text-muted-foreground">Live preview</p>
        <div className="rounded-[32px] bg-[#0f0f1a] p-2.5 shadow-xl">
          <div className="rounded-[24px] bg-white overflow-hidden h-[520px] overflow-y-auto">
            <div className="bg-primary text-white px-4 pt-6 pb-4">
              <p className="text-[11px] opacity-80">Deliver to · Home</p>
              <p className="font-semibold">Jovanne’s Meat Shop</p>
            </div>
            <div className="p-3 space-y-3">
              {live.length ? (
                <div className="flex gap-2 overflow-x-auto snap-x">
                  {live.map((b) => <div key={b.id} className="min-w-[260px] snap-start"><BannerCard b={b} /></div>)}
                </div>
              ) : (
                <p className="text-[11px] text-muted-foreground">No live banners</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {dlg && <BannerDialog banner={dlg === 'new' ? null : dlg} branches={branches} saving={save.isPending} onClose={() => setDlg(null)} onSave={(data, id) => {
        save.mutate({ id, ...data }, {
          onSuccess: () => { toast.success(id ? 'Banner updated' : 'Banner created', { description: data.active ? 'Live on the customer home now.' : 'Saved as hidden.' }); setDlg(null); },
          onError: (e) => toast.error(e instanceof Error ? e.message : 'Could not save the banner'),
        });
      }} />}
    </div>
  );
}

type FormData = { title: string; subtitle?: string; emoji?: string; color: string; href?: string; branchId: string | null; active: boolean };

function BannerDialog({ banner, branches, saving, onClose, onSave }: {
  banner: BannerRow | null;
  branches: Branch[];
  saving: boolean;
  onClose: () => void;
  onSave: (data: FormData, id?: string) => void;
}) {
  const [f, setF] = useState<FormData>({
    title: banner?.title ?? '',
    subtitle: banner?.subtitle ?? '',
    emoji: banner?.emoji ?? '🥩',
    color: banner?.color ?? GRADIENTS[0].value,
    href: banner?.href ?? '',
    branchId: banner?.branchId ?? null,
    active: banner?.active ?? true,
  });

  const submit = () => {
    if (!f.title.trim()) return toast.error('Title is required');
    if (f.href && (!/^\/(?!\/)[^\s\\]*$/.test(f.href))) return toast.error('Link must be an internal path starting with /');
    onSave(
      {
        title: f.title.trim(),
        subtitle: f.subtitle?.trim() || undefined,
        emoji: f.emoji?.trim() || undefined,
        color: f.color,
        href: f.href?.trim() || undefined,
        branchId: f.branchId,
        active: f.active,
      },
      banner?.id,
    );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>{banner ? 'Edit banner' : 'New banner'}</DialogTitle>
          <DialogDescription>Shown at the top of the customer home screen.</DialogDescription>
        </DialogHeader>
        <BannerCard b={f} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Title" className="col-span-2"><input className={inputClass} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Payday Pork Sale" /></Field>
          <Field label="Subtitle" className="col-span-2"><input className={inputClass} value={f.subtitle} onChange={(e) => setF({ ...f, subtitle: e.target.value })} placeholder="₱20 off per kg of liempo" /></Field>
          <Field label="Emoji"><input className={inputClass} value={f.emoji} onChange={(e) => setF({ ...f, emoji: e.target.value })} /></Field>
          <Field label="Branch">
            <select className={selectClass} value={f.branchId ?? ''} onChange={(e) => setF({ ...f, branchId: e.target.value || null })}>
              <option value="">All branches</option>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </Field>
          <Field label="Link (optional)" className="col-span-2"><input className={inputClass} value={f.href} onChange={(e) => setF({ ...f, href: e.target.value })} placeholder="/categories" /></Field>
          <div className="col-span-2">
            <p className="text-xs font-medium text-muted-foreground mb-1.5">Colour</p>
            <div className="flex flex-wrap gap-2">
              {GRADIENTS.map((g) => (
                <button key={g.value} type="button" title={g.label} onClick={() => setF({ ...f, color: g.value })}
                  className={cn('w-9 h-9 rounded-lg bg-gradient-to-r ring-offset-2', g.value, f.color === g.value && 'ring-2 ring-primary')} />
              ))}
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm col-span-2"><Toggle checked={f.active} onChange={(v) => setF({ ...f, active: v })} label="Active" />Publish immediately</label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={saving}><Save className="w-4 h-4" strokeWidth={1.75} />{banner ? 'Save' : 'Create banner'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
