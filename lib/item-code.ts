/**
 * The code for the next new product, e.g. "Item-00034": the lowest missing number, or the last one + 1.
 * Counting starts at the lowest code in use, because iBS still has older items below it that the webapp doesn't know.
 */
export function nextItemCode(used: string[]): string {
  const numbers = new Set(used.map((c) => /^item-(\d{1,9})$/i.exec(c.trim())).filter((m) => m !== null).map((m) => Number(m[1])));
  let next = numbers.size ? [...numbers].reduce((a, b) => Math.min(a, b)) : 1;
  while (numbers.has(next)) next++;
  return `Item-${String(next).padStart(5, '0')}`;
}
