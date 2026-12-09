export type SupplierStatus = 'active' | 'inactive';

export type SupplierRow = {
  id: string; code: string; name: string; terms: string | null; accountNo: string | null; tin: string | null;
  contactPerson: string | null; phone: string | null; fax: string | null; email: string | null;
  address: string | null; note: string | null; status: SupplierStatus;
  /** createdByName/updatedByName: "Role · Name" (lib/actor-label.ts). */
  createdAt: string; updatedAt: string; createdByName: string | null; updatedByName: string | null;
};
