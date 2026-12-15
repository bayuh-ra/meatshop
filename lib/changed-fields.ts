const same = (a: unknown, b: unknown): boolean =>
  Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((x, i) => Object.is(x, b[i])) : Object.is(a, b);

/** The fields that differ from what the form opened with. Saving only these never undoes someone else's change. */
export function changedFields<T extends Record<string, unknown>>(before: T, now: T): Partial<T> {
  return Object.fromEntries(Object.entries(now).filter(([k, v]) => !same(before[k], v))) as Partial<T>;
}
