// TanStack Query keys, one place so a change can invalidate exactly what it affects.
export const queryKeys = {
  actions: ['access', 'actions'] as const,
  permissions: ['access', 'permissions'] as const,
  roles: ['access', 'roles'] as const,
  users: ['access', 'users'] as const,
  branches: ['admin', 'branches'] as const,
  suppliers: ['admin', 'suppliers'] as const,
  categories: ['admin', 'categories'] as const,
  cuts: ['admin', 'cuts'] as const,
  products: ['admin', 'products'] as const,
  weightChoices: ['admin', 'weight-choices'] as const,
  customers: ['admin', 'customers'] as const,
  myAccount: ['shop', 'my-account'] as const,
  pricing: ['admin', 'pricing'] as const,
  inventory: ['admin', 'inventory'] as const,
  audit: ['admin', 'audit'] as const,
  settings: ['admin', 'settings'] as const,
};
