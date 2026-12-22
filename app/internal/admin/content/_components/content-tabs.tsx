'use client';

import { useState } from 'react';
import { FileText, Palette, Wrench, Bell, Moon, Save, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { Panel, inputClass } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Field, Toggle } from '@/app/internal/_components/admin-ui';
import { addAudit, mutate } from '@/contexts/store';
import { cn } from '@/lib/utils';
import { BannersManager } from './banners-manager';
import type { BannerRow } from '@/prisma/helper/banner';

type Branch = { id: string; name: string };

export function ContentTabs({ banners, branches, canEdit }: { banners: BannerRow[]; branches: Branch[]; canEdit: boolean }) {
  return (
    <>
      <p className="text-sm text-muted-foreground mb-4 flex items-start gap-1.5">
        <Smartphone className="w-4 h-4 mt-0.5 shrink-0" strokeWidth={1.75} />Remote configuration: everything here appears in the Customer and Rider apps without an app update.
      </p>
      <Tabs defaultValue="home" className="space-y-4">
        <TabsList className="max-w-full overflow-x-auto overflow-y-hidden justify-start">
          <TabsTrigger value="home">Home screen</TabsTrigger>
          <TabsTrigger value="pages">Static pages</TabsTrigger>
          <TabsTrigger value="brand">Brand &amp; app status</TabsTrigger>
          <TabsTrigger value="notif">Notification templates</TabsTrigger>
        </TabsList>
        <TabsContent value="home"><BannersManager banners={banners} branches={branches} canEdit={canEdit} /></TabsContent>
        <TabsContent value="pages"><PagesTab editable={canEdit} /></TabsContent>
        <TabsContent value="brand"><BrandTab editable={canEdit} /></TabsContent>
        <TabsContent value="notif"><NotifTab editable={canEdit} /></TabsContent>
      </Tabs>
    </>
  );
}

// ---------------------------------------------------------------- Static pages (demo — future slice)

function PagesTab({ editable }: { editable: boolean }) {
  const [pages, setPages] = useState([
    { name: 'Terms of Service', version: '3.2', updated: '2026-09-14', reaccept: true },
    { name: 'Privacy Policy', version: '2.4', updated: '2026-08-01', reaccept: true },
    { name: 'FAQ', version: '5.0', updated: '2026-10-28', reaccept: false },
    { name: 'About Jovanne’s Meat Shop', version: '1.3', updated: '2026-03-02', reaccept: false },
    { name: 'Contact us', version: '1.1', updated: '2026-05-19', reaccept: false },
  ]);
  const publish = (i: number) => {
    const p = pages[i];
    const [maj, min] = p.version.split('.').map(Number);
    const nv = `${maj}.${min + 1}`;
    setPages(pages.map((x, k) => (k === i ? { ...x, version: nv, updated: new Date().toISOString().slice(0, 10) } : x)));
    mutate((d) => addAudit(d, { module: 'Promotions', action: 'Publish page', detail: `${p.name} published${p.reaccept ? ' — customers must re-accept on next open' : ''}`, oldValue: `v${p.version}`, newValue: `v${nv}` }));
    toast.success(`${p.name} v${nv} published`, { description: p.reaccept ? 'Customers will be asked to accept the new version.' : undefined });
  };
  return (
    <Panel title={<h2 className="text-base font-semibold text-gray-900 flex items-center gap-2"><FileText className="w-4 h-4 text-primary" strokeWidth={1.75} />Static pages</h2>} bodyClass="p-0">
      <ul className="divide-y divide-gray-100">
        {pages.map((p, i) => (
          <li key={p.name} className="px-5 py-3 flex flex-wrap items-center gap-4">
            <div className="flex-1 min-w-[200px]">
              <p className="font-medium text-gray-900">{p.name}</p>
              <p className="text-xs text-gray-500">Version <b>v{p.version}</b> · updated {p.updated}</p>
            </div>
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <Toggle size="sm" checked={p.reaccept} disabled={!editable} onChange={(v) => setPages(pages.map((x, k) => (k === i ? { ...x, reaccept: v } : x)))} label="Require re-acceptance" />
              Require re-acceptance
            </label>
            {editable && <Button size="sm" variant="outline" onClick={() => publish(i)}>Publish new version</Button>}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

// ---------------------------------------------------------------- Brand (demo — real brand lives in Theme settings)

function BrandTab({ editable }: { editable: boolean }) {
  const [brand, setBrand] = useState({ name: 'Jovanne’s Meat Shop', color: '#e10600', logo: '🥩', tagline: 'Fresh meat, cut your way, delivered cold' });
  const [maintenance, setMaintenance] = useState(false);
  const [maintMsg, setMaintMsg] = useState('We are upgrading our systems. Back by 6:00 AM.');
  const [forced, setForced] = useState(false);
  const [minVersion, setMinVersion] = useState('2.4.0');
  const audit = (action: string, detail: string, oldValue?: string, newValue?: string) =>
    mutate((d) => addAudit(d, { module: 'Settings', action, detail, oldValue, newValue }));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <Panel title={<h2 className="text-base font-semibold text-gray-900 flex items-center gap-2"><Palette className="w-4 h-4 text-primary" strokeWidth={1.75} />Brand settings</h2>}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="App name"><input className={inputClass} disabled={!editable} value={brand.name} onChange={(e) => setBrand({ ...brand, name: e.target.value })} /></Field>
          <Field label="Logo (emoji / upload)"><input className={inputClass} disabled={!editable} value={brand.logo} onChange={(e) => setBrand({ ...brand, logo: e.target.value })} /></Field>
          <Field label="Primary colour">
            <div className="flex items-center gap-2">
              <input type="color" disabled={!editable} value={brand.color} onChange={(e) => setBrand({ ...brand, color: e.target.value })} className="h-9 w-12 rounded border border-gray-300" />
              <input className={cn(inputClass, 'flex-1 font-mono')} disabled={!editable} value={brand.color} onChange={(e) => setBrand({ ...brand, color: e.target.value })} />
            </div>
          </Field>
          <Field label="Tagline"><input className={inputClass} disabled={!editable} value={brand.tagline} onChange={(e) => setBrand({ ...brand, tagline: e.target.value })} /></Field>
        </div>
        <div className="mt-4 grid grid-cols-1 min-[420px]:grid-cols-2 gap-4">
          <div>
            <p className="text-xs text-gray-500 mb-1.5">Splash screen</p>
            <div className="rounded-2xl h-48 flex flex-col items-center justify-center text-white" style={{ background: brand.color }}>
              <span className="text-5xl">{brand.logo}</span>
              <p className="font-bold text-lg mt-2">{brand.name}</p>
              <p className="text-[11px] opacity-80">{brand.tagline}</p>
            </div>
          </div>
          <div>
            <p className="text-xs text-gray-500 mb-1.5">App header &amp; button</p>
            <div className="rounded-2xl h-48 border border-gray-200 overflow-hidden flex flex-col">
              <div className="px-3 py-3 text-white text-sm font-semibold flex items-center gap-2" style={{ background: brand.color }}><span>{brand.logo}</span>{brand.name}</div>
              <div className="flex-1 p-3 flex flex-col justify-end">
                <button className="h-9 rounded-lg text-white text-sm font-medium" style={{ background: brand.color }}>Checkout</button>
              </div>
            </div>
          </div>
        </div>
        {editable && <Button className="mt-4" onClick={() => { audit('Brand settings', `Brand updated: ${brand.name} · ${brand.color}`); toast.success('Brand published', { description: 'Apps pick it up on next launch — no app release needed.' }); }}><Save className="w-4 h-4" strokeWidth={1.75} />Publish brand</Button>}
      </Panel>

      <Panel title={<h2 className="text-base font-semibold text-gray-900 flex items-center gap-2"><Wrench className="w-4 h-4 text-primary" strokeWidth={1.75} />App status</h2>}>
        <div className="space-y-5">
          <div className="flex items-start gap-3">
            <Toggle checked={maintenance} disabled={!editable} onChange={(v) => { setMaintenance(v); audit('Maintenance mode', `Maintenance mode ${v ? 'ON' : 'OFF'}`, v ? 'off' : 'on', v ? 'on' : 'off'); toast[v ? 'warning' : 'success'](v ? 'Maintenance mode is ON' : 'Maintenance mode is OFF', { description: v ? 'Customers see the maintenance screen.' : 'Apps are open again.' }); }} label="Maintenance mode" />
            <div className="flex-1">
              <p className="font-medium text-sm text-gray-900">Maintenance mode</p>
              <p className="text-xs text-gray-500">Customer App shows a maintenance screen; ordering is blocked.</p>
              <input className={cn(inputClass, 'w-full mt-2')} disabled={!editable} value={maintMsg} onChange={(e) => setMaintMsg(e.target.value)} />
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Toggle checked={forced} disabled={!editable} onChange={(v) => { setForced(v); audit('Forced update', `Forced update ${v ? `ON (min v${minVersion})` : 'OFF'}`, v ? 'off' : 'on', v ? 'on' : 'off'); toast.success(v ? `Users below v${minVersion} must update` : 'Forced update off'); }} label="Forced update" />
            <div className="flex-1">
              <p className="font-medium text-sm text-gray-900">Forced update</p>
              <p className="text-xs text-gray-500">Users on an older app version must update before continuing.</p>
              <div className="flex items-center gap-2 mt-2"><span className="text-xs text-gray-500">Minimum version</span><input className={cn(inputClass, 'w-28 font-mono')} disabled={!editable} value={minVersion} onChange={(e) => setMinVersion(e.target.value)} /></div>
            </div>
          </div>
          {(maintenance || forced) && (
            <div className="rounded-2xl border border-gray-200 p-6 text-center bg-gray-50">
              <span className="text-4xl">{maintenance ? '🛠️' : '⬆️'}</span>
              <p className="font-semibold mt-2 text-gray-900">{maintenance ? 'We’ll be right back' : 'Update required'}</p>
              <p className="text-xs text-gray-500 mt-1">{maintenance ? maintMsg : `Please update ${brand.name} to v${minVersion} or later to keep ordering.`}</p>
              <p className="text-[10px] text-gray-400 mt-3">Preview of the customer screen</p>
            </div>
          )}
        </div>
      </Panel>
    </div>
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
