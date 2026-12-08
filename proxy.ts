import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { classifyPath } from "./lib/route-access";
import { loginFor } from "./constants/routes";

// Optimistic gate only: checks that a session cookie exists. The real checks are requireInternal()
// and requirePlatform() in the staff and platform layouts and requirePermission() in every admin API.
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const kind = classifyPath(pathname);
  const hasCookie = !!getSessionCookie(request);

  if (kind === "api-admin" && !hasCookie) {
    return NextResponse.json({ error: "UNAUTHENTICATED", message: "Login required" }, { status: 401 });
  }
  if ((kind === "staff" || kind === "rider" || kind === "platform" || kind === "customer") && !hasCookie) {
    const url = request.nextUrl.clone();
    url.pathname = loginFor(pathname);
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }

  // Lets server layouts build a ?next= redirect for a stale or invalid cookie.
  const headers = new Headers(request.headers);
  headers.set("x-next-path", pathname + search);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.png|.*\\.(?:png|jpg|jpeg|svg|webp|gif|ico)$).*)"],
};
