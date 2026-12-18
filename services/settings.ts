// Shop settings read and write. Values persist in the `settings` table, global or per-branch.
// Rules: an all-branches admin may change the global default and any branch; branch staff may
// change only their own branch. `receivingApprovalAbove` is managed by its own endpoint and is
// read-only here. Every change writes one audit_logs row under the Settings module.
import type { SessionUser } from '../lib/auth/session';
import { SCOPE_RANK, actorRank, forbidden, invalid } from './access/shared';
import {
  GENERIC_SETTING_DEFS,
  SETTING_DEFS,
  getSettingDef,
  settingValueSchema,
  type SettingDef,
  type SettingValue,
} from '../schema/settings';
import {
  deleteBranchSetting,
  findSettingValue,
  listSettingRows,
  saveBranchSetting,
  saveShopSetting,
  writeSettingAudit,
} from '../prisma/helper/setting';

export interface ResolvedSetting {
  key: string;
  label: string;
  group: SettingDef['group'];
  type: SettingDef['type'];
  options?: string[];
  unit?: string;
  default: SettingValue;
  managed: boolean;
  /** The shop-wide value, or null when the default still applies. */
  global: SettingValue | null;
  /** The branch override, or null when the branch inherits. Always null when no branch is in view. */
  branch: SettingValue | null;
  /** branch ?? global ?? default — what this scope actually uses. */
  effective: SettingValue;
}

export interface SettingsView {
  branchId: string | null;
  settings: ResolvedSetting[];
}

const asValue = (raw: unknown): SettingValue | null => {
  const t = typeof raw;
  return t === 'string' || t === 'number' || t === 'boolean' ? (raw as SettingValue) : null;
};

/** The whole settings list resolved for a scope: no branchId = the global defaults, a branchId = that branch's view. */
export async function listSettings(_actor: SessionUser, branchId?: string | null): Promise<SettingsView> {
  const scope = branchId ?? null;
  const rows = await listSettingRows(scope);
  const globals = new Map<string, SettingValue | null>();
  const branches = new Map<string, SettingValue | null>();
  for (const r of rows) {
    if (r.branchId === null) globals.set(r.key, asValue(r.value));
    else branches.set(r.key, asValue(r.value));
  }

  const settings: ResolvedSetting[] = SETTING_DEFS.map((def) => {
    if (def.managed) {
      return { ...base(def), managed: true, global: null, branch: null, effective: def.default };
    }
    const global = globals.has(def.key) ? globals.get(def.key)! : null;
    const branch = scope && branches.has(def.key) ? branches.get(def.key)! : null;
    const effective = branch ?? global ?? def.default;
    return { ...base(def), managed: false, global, branch, effective };
  });

  return { branchId: scope, settings };
}

const base = (def: SettingDef) => ({
  key: def.key,
  label: def.label,
  group: def.group,
  type: def.type,
  options: def.options,
  unit: def.unit,
  default: def.default,
});

export interface SaveSettingInput {
  key: string;
  branchId?: string | null;
  value: unknown;
}

/** Changes one setting's global value, or a branch override when branchId is given. */
export async function saveSetting(actor: SessionUser, input: SaveSettingInput): Promise<{ key: string; branchId: string | null; value: SettingValue }> {
  const def = editableDef(input.key);
  const branchId = input.branchId ?? null;
  assertCanEdit(actor, branchId);

  const parsed = settingValueSchema(def).safeParse(input.value);
  if (!parsed.success) throw invalid(def.key, `${def.label}: invalid value`);
  const value = parsed.data as SettingValue;

  const old = asValue(await findSettingValue(def.key, branchId));
  if (branchId) await saveBranchSetting(def.key, value, branchId, actor.id);
  else await saveShopSetting(def.key, value, actor.id);

  await writeSettingAudit({
    userId: actor.id,
    action: 'update',
    branchId,
    detail: `${def.label}${branchId ? ' (branch override)' : ''}`,
    oldValues: old === null ? null : { value: old },
    newValues: { value },
  });

  return { key: def.key, branchId, value };
}

/** Removes a branch override so the branch inherits the global value again. */
export async function resetBranchSetting(actor: SessionUser, input: { key: string; branchId: string }): Promise<{ key: string; branchId: string }> {
  const def = editableDef(input.key);
  if (!input.branchId) throw invalid('branchId', 'A branch is required to reset an override');
  assertCanEdit(actor, input.branchId);

  const old = asValue(await findSettingValue(def.key, input.branchId));
  await deleteBranchSetting(def.key, input.branchId);

  await writeSettingAudit({
    userId: actor.id,
    action: 'reset',
    branchId: input.branchId,
    detail: `${def.label} (branch override removed)`,
    oldValues: old === null ? null : { value: old },
    newValues: null,
  });

  return { key: def.key, branchId: input.branchId };
}

function editableDef(key: string): SettingDef {
  const def = getSettingDef(key);
  if (!def) throw invalid('key', 'Unknown setting');
  if (def.managed) throw invalid('key', `${def.label} is changed on its own screen`);
  return def;
}

/** Global edits need an all-branches admin; branch edits allow that branch's own staff too. */
function assertCanEdit(actor: SessionUser, branchId: string | null): void {
  if (actorRank(actor) >= SCOPE_RANK.all_branches) return;
  if (branchId && actor.branchId === branchId) return;
  throw forbidden(branchId ? 'You can only change settings for your own branch' : 'Only an all-branches admin can change the global default');
}

/** Exposed for callers that need the full definition list (e.g. tests, UI bootstrap). */
export const settingDefs = GENERIC_SETTING_DEFS;
