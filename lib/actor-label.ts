// "Created/Modified by" text for master-data screens: the user's role, then their name.

type Actor = { name: string; role: { name: string } | null } | null;

/** "Super Admin · Bea"; just the name when the user has no role; null when the user was deleted. */
export function actorLabel(user: Actor): string | null {
  if (!user) return null;
  return user.role ? `${user.role.name} · ${user.name}` : user.name;
}

/** Prisma select for a createdBy/updatedBy relation that feeds actorLabel. */
export const ACTOR_SELECT = { select: { name: true, role: { select: { name: true } } } } as const;
