'use client';

import { useMemo, useState } from 'react';
import { Download, Lock, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { EmptyState, Panel, Pill, Toolbar, inputClass, selectClass } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { exportCsv, fmtDateTime, timeAgo } from '@/lib/logic';
import { useAuditLog } from '@/hooks/use-audit';
import type { AuditList } from '@/types/audit';
import { cn } from '@/lib/utils';

const MODULE_CLASS: Record<string, string> = {
  Orders: 'bg-red-100 text-red-800', Products: 'bg-indigo-100 text-indigo-800', 'Branch products': 'bg-indigo-100 text-indigo-800',
  Pricing: 'bg-violet-100 text-violet-800', Discounts: 'bg-violet-100 text-violet-800', 'Special discounts': 'bg-violet-100 text-violet-800',
  Inventory: 'bg-teal-100 text-teal-800', Suppliers: 'bg-teal-100 text-teal-800', Categories: 'bg-cyan-100 text-cyan-800',
  Riders: 'bg-orange-100 text-orange-800', Customers: 'bg-pink-100 text-pink-800', Refunds: 'bg-rose-100 text-rose-800',
  Wallet: 'bg-lime-100 text-lime-800', Settings: 'bg-amber-100 text-amber-800', Theme: 'bg-amber-100 text-amber-800',
  Users: 'bg-red-100 text-red-800', Roles: 'bg-red-100 text-red-800', Branches: 'bg-emerald-100 text-emerald-800',
  Support: 'bg-sky-100 text-sky-800', Reports: 'bg-slate-100 text-slate-800', 'Audit logs': 'bg-gray-100 text-gray-700',
};
const PAGE = 50;

/** Short one-line form of an old/new JSON snapshot for the table cell. */
function compact(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return s.length > 80 ? `${s.slice(0, 80)}…` : s;
}

export function AuditManager({ initial, window }: { initial: AuditList; window: number }) {
  const { data } = useAuditLog(window, initial);
  const list = data ?? initial;

  const [q, setQ] = useState('');
  const [user, setUser] = useState('all');
  const [mod, setMod] = useState('all');
  const [branch, setBranch] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [limit, setLimit] = useState(PAGE);

  const branches = useMemo(
    () => Array.from(new Set(list.entries.map((a) => a.branchName).filter((b): b is string => !!b))).sort(),
    [list.entries],
  );

  const rows = useMemo(() => {
    const fromT = from ? new Date(from + 'T00:00:00').getTime() : -Infinity;
    const toT = to ? new Date(to + 'T23:59:59').getTime() : Infinity;
    const needle = q.toLowerCase();
    return list.entries.filter((a) => {
      const t = new Date(a.at).getTime();
      return (user === 'all' || a.user === user) && (mod === 'all' || a.module === mod) &&
        (branch === 'all' || a.branchName === branch) && t >= fromT && t <= toT &&
        (!needle || `${a.action} ${a.detail} ${a.user} ${a.entity} ${compact(a.oldValues) ?? ''} ${compact(a.newValues) ?? ''}`.toLowerCase().includes(needle));
    });
  }, [list.entries, q, user, mod, branch, from, to]);

  const filtered = q || user !== 'all' || mod !== 'all' || branch !== 'all' || from || to;
  const clear = () => { setQ(''); setUser('all'); setMod('all'); setBranch('all'); setFrom(''); setTo(''); };
  const doExport = () => {
    exportCsv(`audit-log-${new Date().toISOString().slice(0, 10)}.csv`, [
      ['Time', 'User', 'Module', 'Action', 'Entity', 'Detail', 'Branch', 'Old value', 'New value'],
      ...rows.map((a) => [new Date(a.at).toLocaleString('en-PH'), a.user, a.module, a.action, a.entity, a.detail, a.branchName ?? '', compact(a.oldValues) ?? '', compact(a.newValues) ?? '']),
    ]);
    toast.success(`Exported ${rows.length} entries`);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700 flex items-start gap-2">
        <Lock className="w-4 h-4 mt-0.5 shrink-0 text-gray-500" strokeWidth={1.75} />
        <span><b>Entries are immutable — they cannot be edited or deleted.</b> Every price, stock, refund, setting, role and branch change is recorded with who, when, and the old → new value.</span>
      </div>

      <Panel bodyClass="p-0">
        <div className="p-4 pb-0">
          <Toolbar>
            <div className="relative w-full sm:w-auto">
              <Search className="w-4 h-4 absolute left-2.5 top-2.5 text-gray-400" strokeWidth={1.75} />
              <input className={cn(inputClass, 'pl-8 w-full sm:w-60')} placeholder="Search action, detail, value" value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} />
            </div>
            <select className={selectClass} value={user} onChange={(e) => setUser(e.target.value)}>
              <option value="all">All users</option>
              {list.users.map((u) => <option key={u}>{u}</option>)}
            </select>
            <select className={selectClass} value={mod} onChange={(e) => setMod(e.target.value)}>
              <option value="all">All modules</option>
              {list.modules.map((m) => <option key={m}>{m}</option>)}
            </select>
            <select className={selectClass} value={branch} onChange={(e) => setBranch(e.target.value)}>
              <option value="all">All branches</option>
              {branches.map((b) => <option key={b}>{b}</option>)}
            </select>
            <input type="date" className={inputClass} value={from} onChange={(e) => setFrom(e.target.value)} title="From" />
            <span className="text-gray-400 text-sm">to</span>
            <input type="date" className={inputClass} value={to} onChange={(e) => setTo(e.target.value)} title="To" />
            {filtered && <Button variant="ghost" size="sm" onClick={clear}><X className="w-3.5 h-3.5" strokeWidth={1.75} />Clear</Button>}
            <div className="flex-1" />
            <span className="text-sm text-gray-500"><b className="text-primary">{rows.length}</b> entries</span>
            <Button variant="outline" onClick={doExport}><Download className="w-4 h-4" strokeWidth={1.75} />Export CSV</Button>
          </Toolbar>
        </div>
        {rows.length === 0 ? <EmptyState title="No audit entries match" sub={filtered ? 'Try clearing the filters.' : 'Changes you make in the app will appear here.'} /> : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5 w-40">Time</TableHead>
                <TableHead>User</TableHead>
                <TableHead>Module</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Detail</TableHead>
                <TableHead>Branch</TableHead>
                <TableHead className="pr-5">Old → New</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.slice(0, limit).map((a) => {
                const oldV = compact(a.oldValues);
                const newV = compact(a.newValues);
                return (
                  <TableRow key={a.id}>
                    <TableCell className="pl-5 text-xs whitespace-nowrap">
                      <p className="text-gray-800">{fmtDateTime(a.at)}</p>
                      <p className="text-gray-400">{timeAgo(a.at)}</p>
                    </TableCell>
                    <TableCell className="text-sm text-gray-800 whitespace-nowrap">{a.user}</TableCell>
                    <TableCell><Pill className={MODULE_CLASS[a.module] ?? 'bg-gray-100 text-gray-700'}>{a.module}</Pill></TableCell>
                    <TableCell className="text-sm font-medium text-gray-900 whitespace-nowrap">{a.action}</TableCell>
                    <TableCell className="text-xs text-gray-600 max-w-[380px] whitespace-normal">{a.detail || <span className="text-gray-300">—</span>}</TableCell>
                    <TableCell className="text-xs text-gray-600 whitespace-nowrap">{a.branchName ?? '—'}</TableCell>
                    <TableCell className="pr-5 text-xs max-w-[280px]">
                      {oldV || newV ? (
                        <span className="flex flex-wrap items-center gap-1">
                          <span className="text-gray-400 line-through break-all" title={oldV ?? ''}>{oldV ?? '—'}</span>
                          <span className="text-gray-400">→</span>
                          <span className="font-semibold text-gray-900 break-all" title={newV ?? ''}>{newV ?? '—'}</span>
                        </span>
                      ) : <span className="text-gray-300">—</span>}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
        {rows.length > limit && (
          <div className="p-4 text-center border-t border-gray-100">
            <Button variant="outline" size="sm" onClick={() => setLimit((l) => l + PAGE)}>Show {Math.min(PAGE, rows.length - limit)} more</Button>
          </div>
        )}
        {list.entries.length >= window && (
          <p className="px-5 py-3 text-xs text-gray-400 border-t border-gray-100">Showing the most recent {window.toLocaleString('en-PH')} entries.</p>
        )}
      </Panel>
    </div>
  );
}
