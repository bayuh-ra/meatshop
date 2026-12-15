// The shop's list of weights that staff tick from when they set up a per-kilo product.
// Changing the list never changes products that already have a weight.
import type { SessionUser } from '../lib/auth/session';
import { findShopSetting, saveShopSetting } from '../prisma/helper/setting';
import { DEFAULT_WEIGHT_CHOICES, weightChoicesSchema } from '../schema/weight-choices';

const KEY = 'weight_choices';

export async function listWeightChoices(): Promise<number[]> {
  const saved = weightChoicesSchema.safeParse({ choices: await findShopSetting(KEY) });
  return saved.success ? saved.data.choices : DEFAULT_WEIGHT_CHOICES;
}

export async function saveWeightChoices(actor: SessionUser, choices: number[]): Promise<number[]> {
  await saveShopSetting(KEY, choices, actor.id);
  return choices;
}
