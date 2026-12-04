import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { HttpError } from "@/src/server/http";
import { requireInternal } from "@/src/server/auth/session";

// Server guard for staff areas. Signed out -> /login?next=…, customer -> 403 page, staff -> children.
export async function StaffGuard({ children }: { children: React.ReactNode }) {
  try {
    await requireInternal();
  } catch (err) {
    if (!(err instanceof HttpError)) throw err;
    if (err.status === 401) {
      const path = (await headers()).get("x-next-path") ?? "/dashboard";
      redirect(`/login?next=${encodeURIComponent(path)}`);
    }
    return (
      <div className="min-h-screen flex items-center justify-center px-4 bg-[#f5f1ec]">
        <div className="max-w-md text-center">
          <h1 className="text-2xl font-bold text-[#2a2322]">403 – Staff only</h1>
          <p className="text-sm text-[#5b5150] mt-2">Your account does not have access to this area.</p>
          <Link href="/" className="inline-block mt-5 text-sm font-medium text-[#c8151d] hover:underline">Back to the shop</Link>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}
