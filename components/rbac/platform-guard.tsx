import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { HttpError } from "@/lib/http";
import { requirePlatform } from "@/lib/auth/session";
import { HOME, LOGIN } from "@/constants/routes";

// Server guard for LAP IT's platform console. Logged out -> /platform/login (?next=…), anyone but the
// LAP IT platform account (super_admin) -> /unauthorized.
export async function PlatformGuard({ children }: { children: React.ReactNode }) {
  try {
    await requirePlatform();
  } catch (err) {
    if (!(err instanceof HttpError)) throw err;
    if (err.status === 401) {
      const path = (await headers()).get("x-next-path") ?? HOME.platform;
      redirect(`${LOGIN.platform}?next=${encodeURIComponent(path)}`);
    }
    redirect("/unauthorized");
  }
  return <>{children}</>;
}
