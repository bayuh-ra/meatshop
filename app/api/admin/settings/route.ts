import { listSettings, resetBranchSetting, saveSetting } from '../../../../services/settings';
import { requirePermission } from '../../../../lib/rbac/can';
import { withApi } from '../../../../lib/http';

// The settings list for a scope. ?branchId=<id> returns that branch's view; omit it for the global defaults.
export const GET = withApi(async (req) => {
  const actor = await requirePermission('settings', 'read');
  const branchId = new URL(req.url).searchParams.get('branchId');
  return Response.json(await listSettings(actor, branchId || null));
});

// Change one setting. Body: { key, value, branchId? } to set, or { key, branchId, reset: true } to drop a branch override.
export const PATCH = withApi(async (req) => {
  const actor = await requirePermission('settings', 'update');
  const body = (await req.json().catch(() => ({}))) as { key?: string; value?: unknown; branchId?: string | null; reset?: boolean };
  if (body.reset) {
    return Response.json(await resetBranchSetting(actor, { key: String(body.key), branchId: String(body.branchId) }));
  }
  return Response.json(await saveSetting(actor, { key: String(body.key), branchId: body.branchId ?? null, value: body.value }));
});
