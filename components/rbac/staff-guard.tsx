import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { HttpError } from "@/lib/http";
import { requireInternal } from "@/lib/auth/session";
import { HOME, loginFor } from "@/constants/routes";

// Server guard for the shop's staff area. Logged out -> its login page (?next=…), LAP IT platform account ->
// /platform, customer -> /unauthorized, staff -> children.
export async function StaffGuard({ children }: { children: React.ReactNode }) {
  try {
    await requireInternal();
  } catch (err) {
    if (!(err instanceof HttpError)) throw err;
    if (err.status === 401) {
      const path = (await headers()).get("x-next-path") ?? HOME.staff;
      redirect(`${loginFor(path)}?next=${encodeURIComponent(path)}`);
    }
    if (err.code === "PLATFORM_ACCOUNT") redirect(HOME.platform);
    redirect("/unauthorized");
  }
  return <>{children}</>;
}
