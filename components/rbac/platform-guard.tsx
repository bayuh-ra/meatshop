import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { HttpError } from "@/lib/http";
import { requirePlatform, type SessionUser } from "@/lib/auth/session";
import { HOME, LOGIN } from "@/constants/routes";
import { findIdentity } from "@/prisma/helper/user";
import { IdentityProvider } from "./identity";

// Logged out -> /platform/login (?next=…), anyone but the LAP IT platform account (super_admin) -> /unauthorized.
// Pages that load data must call this themselves too: Next.js renders a page alongside its layout,
// so the layout's guard alone does not stop the page's data from being sent.
export async function requirePlatformPage(): Promise<SessionUser> {
  try {
    return await requirePlatform();
  } catch (err) {
    if (!(err instanceof HttpError)) throw err;
    if (err.status === 401) {
      const path = (await headers()).get("x-next-path") ?? HOME.platform;
      redirect(`${LOGIN.platform}?next=${encodeURIComponent(path)}`);
    }
    redirect("/unauthorized");
  }
}

// Server guard for LAP IT's platform console.
export async function PlatformGuard({ children }: { children: React.ReactNode }) {
  const user = await requirePlatformPage();
  return <IdentityProvider value={await findIdentity(user.id, user.email)}>{children}</IdentityProvider>;
}
