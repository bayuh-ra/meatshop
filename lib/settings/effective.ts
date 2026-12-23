// The value one setting has for a branch: its own row, else the shop-wide row, else the definition's default.
// Takes the database as an argument and no actor, so customer paths can use it (listSettings needs staff).
import type { Prisma, PrismaClient } from '../../prisma/generated/client';
import { getSettingDef, settingValueSchema, type SettingDef, type SettingValue } from '../../schema/settings';

type Db = PrismaClient | Prisma.TransactionClient;

function definition(key: string): SettingDef {
  const def = getSettingDef(key);
  // Managed settings have their own storage format (cents), so they are not read through here.
  if (!def || def.managed) throw new Error(`Unknown or managed setting: ${key}`);
  return def;
}

/** The stored value as saved (money in pesos). A row of the wrong type is skipped. branchId null = shop-wide. */
export async function effectiveSetting(db: Db, key: string, branchId: string | null): Promise<SettingValue> {
  const def = definition(key);
  const rows = await db.setting.findMany({
    where: { key, OR: [{ branchId }, { branchId: null }] },
    select: { branchId: true, value: true },
  });
  const valid = settingValueSchema(def);
  for (const scope of [branchId, null]) {
    const row = rows.find((r) => r.branchId === scope);
    if (row && valid.safeParse(row.value).success) return row.value as SettingValue;
  }
  return def.default;
}

/** A money setting in integer centavos. */
export async function effectiveSettingCents(db: Db, key: string, branchId: string | null): Promise<number> {
  if (definition(key).unit !== '₱') throw new Error(`${key} is not a money setting`);
  return Math.round(Number(await effectiveSetting(db, key, branchId)) * 100);
}
