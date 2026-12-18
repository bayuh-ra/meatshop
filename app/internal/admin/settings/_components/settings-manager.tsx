'use client';

// Real shop settings: values persist in the database, global or per-branch.
// receivingApprovalAbove keeps its own saved row via ApprovalLimitRow.
import { useMemo, useState } from 'react';
import { Globe2, RotateCcw, Search, Store } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Panel, inputClass, selectClass } from '@/components/common';
import { Toggle } from '@/app/internal/_components/admin-ui';
import { ApprovalLimitRow } from '@/app/internal/admin/settings/_components/approval-limit-row';
import { useResetSetting, useSaveSetting, useSettings } from '@/hooks/use-settings';
import { errorMessage } from '@/lib/api-client';
import type { ResolvedSetting } from '@/services/settings';
import type { SettingGroup, SettingValue } from '@/schema/settings';
import { cn } from '@/lib/utils';

type Scope = 'global' | 'branch';
type Branch = { id: string; name: string };

const GROUP_ORDER: SettingGroup[] = [
  'Order confirmation', 'Order rules', 'Meat & cold chain', 'Fulfillment', 'Delivery fees', 'Payments',
  'Pricing & tax', 'Inventory', 'Riders', 'Support', 'Feature flags', 'Security',
];

const fmt = (v: SettingValue, unit?: string) =>
  typeof v === 'boolean' ? (v ? 'On' : 'Off') : unit === '₱' ? `₱${Number(v).toLocaleString('en-PH')}` : unit ? `${v} ${unit}` : String(v);

export function SettingsManager({ branches, canEdit }: { branches: Branch[]; canEdit: boolean }) {
  const [scope, setScope] = useState<Scope>('global');
  const [branchId, setBranchId] = useState(branches[0]?.id ?? '');
  const [group, setGroup] = useState(GROUP_ORDER[0]);
  const [q, setQ] = useState('');

  const activeBranch = scope === 'branch' ? branchId : null;
  const { data, isLoading, error } = useSettings(activeBranch);
  const save = useSaveSetting();
  const reset = useResetSetting();

  const settings = data?.settings ?? [];
  const groups = useMemo(() => {
    const present = new Set(settings.map((s) => s.group));
    return GROUP_ORDER.filter((g) => present.has(g));
  }, [settings]);

  const list = q
    ? settings.filter((s) => `${s.label} ${s.key}`.toLowerCase().includes(q.toLowerCase()))
    : settings.filter((s) => s.group === group);

  const scopeName = scope === 'global' ? 'Global default' : branches.find((b) => b.id === branchId)?.name ?? '—';

  function change(s: ResolvedSetting, value: SettingValue) {
    if (!canEdit) return toast.error('You do not have permission to change settings');
    save.mutate(
      { key: s.key, value, branchId: activeBranch },
      {
        onSuccess: () => toast.success('Setting saved', { description: `${s.label} @ ${scopeName}: ${fmt(value, s.unit)}` }),
        onError: (err) => toast.error(errorMessage(err)),
      },
    );
  }

  function removeOverride(s: ResolvedSetting) {
    if (!canEdit || !activeBranch) return;
    reset.mutate(
      { key: s.key, branchId: activeBranch },
      {
        onSuccess: () => toast.success('Override removed', { description: `${s.label} now inherits the global value.` }),
        onError: (err) => toast.error(errorMessage(err)),
      },
    );
  }

  return (
    <div className="space-y-5">
      {/* Scope + search */}
      <div className="flex flex-wrap items-end gap-4 rounded-xl border border-border bg-card p-4">
        <div>
          <p className="mb-1 text-xs font-medium text-muted-foreground">Editing scope</p>
          <div className="inline-flex rounded-lg border border-border bg-muted p-0.5">
            {([['global', 'Global', Globe2], ['branch', 'Branch', Store]] as const).map(([k, label, Icon]) => (
              <button
                key={k}
                onClick={() => setScope(k)}
                className={cn('flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors', scope === k ? 'bg-background text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground')}
              >
                <Icon className="h-4 w-4" strokeWidth={1.75} />
                {label}
              </button>
            ))}
          </div>
        </div>
        {scope === 'branch' && (
          <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
            Branch
            <select className={selectClass} value={branchId} onChange={(e) => setBranchId(e.target.value)}>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </label>
        )}
        <div className="relative w-full sm:ml-auto sm:w-auto">
          <Search className="absolute top-2.5 left-2.5 h-4 w-4 text-muted-foreground" strokeWidth={1.75} />
          <input className={cn(inputClass, 'w-full pl-8 sm:w-64')} placeholder="Search all settings" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <p className="basis-full text-xs text-muted-foreground">
          Editing <b className="text-primary">{scopeName}</b>. Branch overrides win over the global default. Changes save to the database; most do not change app behavior yet — each takes effect as its feature is built.
        </p>
      </div>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
        {/* Groups */}
        <nav className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-card p-2 lg:sticky lg:top-20 lg:block">
          {groups.map((g) => (
            <button
              key={g}
              onClick={() => { setGroup(g); setQ(''); }}
              className={cn('shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-left text-sm transition-colors lg:w-full', !q && group === g ? 'bg-primary/10 font-medium text-primary' : 'text-foreground hover:bg-muted')}
            >
              {g}
            </button>
          ))}
        </nav>

        <Panel title={q ? `Search results (${list.length})` : group} bodyClass="p-0">
          {error ? (
            <p role="alert" className="px-5 py-6 text-sm text-destructive">{errorMessage(error)}</p>
          ) : isLoading ? (
            <p className="px-5 py-6 text-sm text-muted-foreground">Loading…</p>
          ) : (
            <ul className="divide-y divide-border">
              {list.map((s) =>
                s.managed ? (
                  <ApprovalLimitRow key={s.key} label={s.label} isGlobal={scope === 'global'} />
                ) : (
                  <SettingRow
                    key={s.key}
                    s={s}
                    scope={scope}
                    disabled={!canEdit || save.isPending}
                    onChange={(v) => change(s, v)}
                    onReset={() => removeOverride(s)}
                  />
                ),
              )}
              {list.length === 0 && <li className="px-5 py-6 text-sm text-muted-foreground">No settings here.</li>}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

function SettingRow({ s, scope, disabled, onChange, onReset }: {
  s: ResolvedSetting;
  scope: Scope;
  disabled: boolean;
  onChange: (v: SettingValue) => void;
  onReset: () => void;
}) {
  const displayed: SettingValue = scope === 'branch' ? s.branch ?? s.global ?? s.default : s.global ?? s.default;
  const overridden = scope === 'branch' && s.branch !== null;
  const source = overridden ? 'Branch override' : scope === 'branch' ? (s.global !== null ? 'Global' : 'Default') : s.global !== null ? 'Global' : 'Default';

  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-4 sm:gap-4 sm:px-5">
      <div className="min-w-[200px] flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-medium text-foreground">{s.label}</p>
          <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase', overridden ? 'bg-amber-100 text-amber-800' : 'bg-muted text-muted-foreground')}>{source}</span>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Editor s={s} value={displayed} disabled={disabled} onChange={onChange} />
        {overridden ? (
          <Button size="sm" variant="ghost" disabled={disabled} onClick={onReset} title="Remove this override">
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
            Reset
          </Button>
        ) : (
          <span className="hidden w-[92px] sm:block" />
        )}
      </div>
    </li>
  );
}

function Editor({ s, value, disabled, onChange }: { s: ResolvedSetting; value: SettingValue; disabled: boolean; onChange: (v: SettingValue) => void }) {
  const [text, setText] = useState(String(value));
  const [synced, setSynced] = useState(value);
  if (synced !== value) {
    setSynced(value);
    setText(String(value));
  }

  if (s.type === 'boolean') return <Toggle checked={!!value} disabled={disabled} onChange={onChange} label={s.label} />;

  if (s.type === 'select') {
    return (
      <select className={cn(selectClass, 'w-56 max-w-full')} disabled={disabled} value={String(value)} onChange={(e) => onChange(e.target.value)} aria-label={s.label}>
        {(s.options ?? []).map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    );
  }

  const commit = () => {
    if (s.type === 'number') {
      const n = Number(text);
      if (text.trim() === '' || Number.isNaN(n)) {
        setText(String(value));
        return toast.error('Enter a number');
      }
      if (n !== value) onChange(n);
    } else if (text !== value) {
      onChange(text);
    }
  };

  return (
    <div className="flex items-center gap-1.5">
      {s.unit === '₱' && <span className="text-sm text-muted-foreground">₱</span>}
      <input
        aria-label={s.label}
        className={cn(inputClass, s.type === 'number' ? 'w-24 text-right' : 'w-56 max-w-full')}
        type={s.type === 'number' ? 'number' : 'text'}
        disabled={disabled}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      {s.unit && s.unit !== '₱' && <span className="w-10 text-xs text-muted-foreground">{s.unit}</span>}
    </div>
  );
}
