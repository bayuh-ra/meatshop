/** One audit entry shaped for the admin Audit Log screen. */
export type AuditEntry = {
  id: string;
  at: string;
  user: string;
  module: string;
  action: string;
  entity: string;
  detail: string;
  branchId: string | null;
  branchName: string | null;
  oldValues: unknown;
  newValues: unknown;
};

export type AuditList = {
  entries: AuditEntry[];
  /** Distinct user and module names present in `entries`, for the filter dropdowns. */
  users: string[];
  modules: string[];
};
