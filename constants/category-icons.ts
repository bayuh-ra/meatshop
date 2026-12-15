export type CategoryIconKey = 'chicken' | 'pork' | 'beef' | 'processed' | 'pet' | 'rice' | 'seafood' | 'egg' | 'other';

// First match wins: "Hot dogs" must be caught before pets, and "Processed pork" before the plain meats.
const RULES: [RegExp, CategoryIconKey][] = [
  [/\b(processed|frozen|hot ?dogs?|sausages?|longganisa)\b/i, 'processed'],
  [/\b(pets?|dogs?|cats?)\b/i, 'pet'],
  [/\b(chicken|poultry|manok)\b/i, 'chicken'],
  [/\b(pork|baboy)\b/i, 'pork'],
  [/\b(beef|baka)\b/i, 'beef'],
  [/\b(rice|bigas)\b/i, 'rice'],
  [/\b(seafoods?|fish|isda)\b/i, 'seafood'],
  [/\b(eggs?|itlog)\b/i, 'egg'],
];

/** Picks an icon from the category name; unknown names get the basket. */
export const categoryIconKey = (name: string): CategoryIconKey => RULES.find(([re]) => re.test(name))?.[1] ?? 'other';
