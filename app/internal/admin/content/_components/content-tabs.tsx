'use client';

import { useState } from 'react';
import { Bell, Moon, Save, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { Panel, inputClass } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Field, Toggle } from '@/app/internal/_components/admin-ui';
import { addAudit, mutate } from '@/contexts/store';
import { cn } from '@/lib/utils';
import { BannersManager } from './banners-manager';
import { PagesManager } from './pages-manager';
import type { BannerRow } from '@/prisma/helper/banner';
import type { PageRow } from '@/prisma/helper/page';

type Branch = { id: string; name: string };

export function ContentTabs({ banners, pages, branches, canEdit }: { banners: BannerRow[]; pages: PageRow[]; branches: Branch[]; canEdit: boolean }) {
  return (
    <>
      <p className="text-sm text-muted-foreground mb-4 flex items-start gap-1.5">
        <Smartphone className="w-4 h-4 mt-0.5 shrink-0" strokeWidth={1.75} />Remote configuration: everything here appears in the Customer and Rider apps without an app update.
      </p>
      <Tabs defaultValue="home" className="space-y-4">
        <TabsList className="max-w-full overflow-x-auto overflow-y-hidden justify-start">
          <TabsTrigger value="home">Home screen</TabsTrigger>
          <TabsTrigger value="pages">Static pages</TabsTrigger>
          <TabsTrigger value="notif">Notification templates</TabsTrigger>
        </TabsList>
        <TabsContent value="home"><BannersManager banners={banners} branches={branches} canEdit={canEdit} /></TabsContent>
        <TabsContent value="pages"><PagesManager pages={pages} canEdit={canEdit} /></TabsContent>
        <TabsContent value="notif"><NotifTab editable={canEdit} /></TabsContent>
      </Tabs>
    </>
  );
}

// ---------------------------------------------------------------- Notifications (demo — future slice)

const VARS = ['{customer_name}', '{order_number}', '{eta}', '{branch_name}', '{total}'];
const SAMPLE: Record<string, string> = { '{customer_name}': 'Maria', '{order_number}': 'DGS-10234', '{eta}': '3:45 PM', '{branch_name}': 'Digos', '{total}': '₱1,284.50' };

function NotifTab({ editable }: { editable: boolean }) {
  const [tpls, setTpls] = useState([
    { id: 'placed', name: 'Order placed', channels: { push: true, sms: false, email: true }, title: 'Order received 🥩', body: 'Hi {customer_name}, we got your order {order_number}. We’ll confirm it shortly.' },
    { id: 'confirmed', name: 'Order confirmed', channels: { push: true, sms: true, email: false }, title: 'Order confirmed ✅', body: '{branch_name} is preparing order {order_number}. Estimated arrival {eta}.' },
    { id: 'ofd', name: 'Out for delivery', channels: { push: true, sms: true, email: false }, title: 'On the way 🛵', body: 'Your rider is on the way with {order_number}, packed cold in an insulated bag. Arriving around {eta}.' },
    { id: 'delivered', name: 'Delivered', channels: { push: true, sms: false, email: true }, title: 'Delivered 🎉', body: 'Enjoy, {customer_name}! Order {order_number} ({total}) was delivered. Rate your experience.' },
  ]);
  const [sel, setSel] = useState('placed');
  const [quiet, setQuiet] = useState({ on: true, from: '21:00', to: '07:00' });
  const t = tpls.find((x) => x.id === sel)!;
  const upd = (patch: Partial<typeof t>) => setTpls(tpls.map((x) => (x.id === sel ? { ...x, ...patch } : x)));
  const render = (str: string) => VARS.reduce((a, v) => a.split(v).join(SAMPLE[v]), str);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)_300px] gap-5 items-start">
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-2">
        {tpls.map((x) => (
          <button key={x.id} onClick={() => setSel(x.id)} className={cn('w-full text-left px-3 py-2 rounded-lg text-sm', sel === x.id ? 'bg-primary/10 text-primary font-medium' : 'text-gray-700 hover:bg-gray-50')}>
            {x.name}
            <span className="block text-[10px] text-gray-400">{Object.entries(x.channels).filter(([, v]) => v).map(([k]) => k.toUpperCase()).join(' · ')}</span>
          </button>
        ))}
      </div>

      <Panel title={<h2 className="text-base font-semibold text-gray-900 flex items-center gap-2"><Bell className="w-4 h-4 text-primary" strokeWidth={1.75} />{t.name}</h2>}>
        <div className="space-y-3">
          <div className="flex gap-4">
            {(['push', 'sms', 'email'] as const).map((c) => (
              <label key={c} className="flex items-center gap-2 text-sm"><Toggle size="sm" disabled={!editable} checked={t.channels[c]} onChange={(v) => upd({ channels: { ...t.channels, [c]: v } })} label={c} />{c === 'sms' ? 'SMS' : c[0].toUpperCase() + c.slice(1)}</label>
            ))}
          </div>
          <Field label="Title"><input className={inputClass} disabled={!editable} value={t.title} onChange={(e) => upd({ title: e.target.value })} /></Field>
          <Field label="Message"><Textarea disabled={!editable} rows={4} value={t.body} onChange={(e) => upd({ body: e.target.value })} /></Field>
          <div className="flex flex-wrap gap-1.5 items-center">
            <span className="text-xs text-gray-500">Insert variable:</span>
            {VARS.map((v) => (
              <button key={v} disabled={!editable} onClick={() => upd({ body: `${t.body} ${v}` })} className="text-[11px] font-mono rounded bg-gray-100 hover:bg-primary/10 hover:text-primary px-1.5 py-0.5">{v}</button>
            ))}
          </div>
          {editable && <Button onClick={() => { mutate((d) => addAudit(d, { module: 'Settings', action: 'Notification template', detail: `Template “${t.name}” updated (${Object.entries(t.channels).filter(([, v]) => v).map(([k]) => k).join(', ')})` })); toast.success(`“${t.name}” template saved`); }}><Save className="w-4 h-4" strokeWidth={1.75} />Save template</Button>}
        </div>
      </Panel>

      <div className="space-y-4">
        <div>
          <p className="text-xs font-medium text-gray-500 mb-1.5">Push preview</p>
          <div className="rounded-2xl bg-gray-900/90 p-3 text-white shadow-lg">
            <div className="flex items-center gap-2 text-[10px] opacity-70"><span className="w-4 h-4 rounded bg-primary flex items-center justify-center text-[9px]">🥩</span>JOVANNE’S MEAT SHOP · now</div>
            <p className="text-sm font-semibold mt-1">{render(t.title)}</p>
            <p className="text-xs opacity-90 mt-0.5">{render(t.body)}</p>
          </div>
          {t.channels.sms && (
            <>
              <p className="text-xs font-medium text-gray-500 mt-3 mb-1.5">SMS preview</p>
              <div className="rounded-2xl rounded-bl-sm bg-gray-100 p-3 text-xs text-gray-800">Jovanne’s Meat Shop: {render(t.body)}</div>
            </>
          )}
        </div>
        <Panel title={<h2 className="text-sm font-semibold text-gray-900 flex items-center gap-2"><Moon className="w-4 h-4 text-primary" strokeWidth={1.75} />Quiet hours</h2>}>
          <label className="flex items-center gap-2 text-sm mb-3"><Toggle size="sm" disabled={!editable} checked={quiet.on} onChange={(v) => setQuiet({ ...quiet, on: v })} label="Quiet hours" />Hold promotional pushes</label>
          <div className="flex flex-wrap items-center gap-2">
            <input type="time" className={inputClass} disabled={!editable || !quiet.on} value={quiet.from} onChange={(e) => setQuiet({ ...quiet, from: e.target.value })} />
            <span className="text-gray-400 text-sm">to</span>
            <input type="time" className={inputClass} disabled={!editable || !quiet.on} value={quiet.to} onChange={(e) => setQuiet({ ...quiet, to: e.target.value })} />
          </div>
          <p className="text-[11px] text-gray-500 mt-2">Order updates are always delivered; only marketing messages wait until quiet hours end.</p>
          {editable && <Button size="sm" variant="outline" className="mt-3" onClick={() => { mutate((d) => addAudit(d, { module: 'Settings', action: 'Quiet hours', detail: quiet.on ? `Quiet hours ${quiet.from}–${quiet.to}` : 'Quiet hours off' })); toast.success('Quiet hours saved'); }}>Save</Button>}
        </Panel>
      </div>
    </div>
  );
}
