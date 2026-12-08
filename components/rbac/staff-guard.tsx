import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { HttpError } from "@/lib/http";
import { findIdentity } from "@/prisma/helper/user";
import { requireInternal, type SessionUser } from "@/lib/auth/session";
import { HOME, loginFor } from "@/constants/routes";
import { IdentityProvider } from "./identity";

// Server guard for the shop's staff area. Logged out -> its login page (?next=…), LAP IT platform account ->
// /platform, customer -> /unauthorized, staff -> children (with their real name and role for the header).
export async function StaffGuard({ children }: { children: React.ReactNode }) {
  let user: SessionUser;
  try {
    user = await requireInternal();
  } catch (err) {
    if (!(err instanceof HttpError)) throw err;
    if (err.status === 401) {
      const path = (await headers()).get("x-next-path") ?? HOME.staff;
      redirect(`${loginFor(path)}?next=${encodeURIComponent(path)}`);
    }
    if (err.code === "PLATFORM_ACCOUNT") redirect(HOME.platform);
    redirect("/unauthorized");
  }
  return <IdentityProvider value={await findIdentity(user.id, user.email)}>{children}</IdentityProvider>;
}
