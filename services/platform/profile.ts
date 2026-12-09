// The logged-in platform account's own profile. Password changes go through Better Auth's
// change-password endpoint (it checks the current password).
import { prisma } from "../../lib/db";

export function findOwnProfile(id: string) {
  return prisma.user.findUnique({ where: { id }, select: { name: true, username: true, email: true, role: { select: { name: true } } } });
}

export async function updateOwnName(id: string, name: string): Promise<{ name: string }> {
  await prisma.user.update({ where: { id }, data: { name } });
  return { name };
}
