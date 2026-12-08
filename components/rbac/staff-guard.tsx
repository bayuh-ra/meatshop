import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { HttpError } from "@/lib/http";
import { requireInternal } from "@/lib/auth/session";
import { HOME, loginFor } from "@/constants/routes";

// Server guard for staff areas. Signed out -> its login page (?next=…), customer -> /unauthorized, staff -> children.
export async function StaffGuard({ children }: { children: React.ReactNode }) {
  try {
    await requireInternal();
  } catch (err) {
    if (!(err instanceof HttpError)) throw err;
    if (err.status === 401) {
      const path = (await headers()).get("x-next-path") ?? HOME.staff;
      redirect(`${loginFor(path)}?next=${encodeURIComponent(path)}`);
    }
    redirect("/unauthorized");
  }
  return <>{children}</>;
}
