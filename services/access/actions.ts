import type { ActionInput } from "../../schema/access";
import type { SessionUser } from "../../lib/auth/session";
import { findActionById, findActions, insertAction, removeAction } from "../../prisma/helper/action";
import { HttpError } from "../../lib/http";
import { assertCanWriteGlobalAccess, isForeignKeyViolation, isUniqueViolation, notFound } from "./shared";

export async function listActions() {
  return findActions();
}

export async function createAction(actor: SessionUser, input: ActionInput): Promise<{ id: string }> {
  assertCanWriteGlobalAccess(actor);
  try {
    const row = await insertAction({ key: input.key, name: input.name, description: input.description || null, createdById: actor.id });
    return { id: row.id };
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, "DUPLICATE", "An action with this key already exists", { key: ["Already exists"] });
    throw err;
  }
}

export async function deleteAction(actor: SessionUser, id: string): Promise<{ id: string }> {
  assertCanWriteGlobalAccess(actor);
  const action = await findActionById(id);
  if (!action) throw notFound("Action");
  if (action.isSystem) throw new HttpError(409, "SYSTEM_ACTION", "System actions cannot be deleted");
  if (action._count.permissions > 0) throw new HttpError(409, "ACTION_IN_USE", "This action is used by permissions. Remove them first.");
  try {
    await removeAction(id);
  } catch (err) {
    // A permission was created for it between the check and the delete.
    if (isForeignKeyViolation(err)) throw new HttpError(409, "ACTION_IN_USE", "This action is used by permissions. Remove them first.");
    throw err;
  }
  return { id };
}
