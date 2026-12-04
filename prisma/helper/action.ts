// Database queries for actions. Rules (who may do what) live in services/access/actions.ts.
import { prisma } from "../../lib/db";

export function findActions() {
  return prisma.action.findMany({
    select: { id: true, key: true, name: true, description: true, isSystem: true, _count: { select: { permissions: true } } },
    orderBy: [{ isSystem: "desc" }, { key: "asc" }],
  });
}

/** Id, key and name of every action, system actions first (grid columns). */
export function findActionOptions() {
  return prisma.action.findMany({ select: { id: true, key: true, name: true }, orderBy: [{ isSystem: "desc" }, { key: "asc" }] });
}

export function findActionById(id: string) {
  return prisma.action.findUnique({ where: { id }, select: { id: true, isSystem: true, _count: { select: { permissions: true } } } });
}

export function insertAction(data: { key: string; name: string; description: string | null; createdById: string }) {
  return prisma.action.create({ data: { ...data, isSystem: false }, select: { id: true } });
}

export function removeAction(id: string) {
  return prisma.action.delete({ where: { id } });
}
