export type RouteKind = "public" | "customer" | "staff" | "rider" | "platform" | "api-admin";

const CUSTOMER = ["account", "my-orders", "checkout", "credits"];
// Login pages inside the staff, rider and platform areas must stay reachable while logged out.
const AUTH_PAGES = ["login", "forgot-password", "reset-password"];

// Matches by whole path segment: "/internal/orders" matches, "/internalx" does not.
export function classifyPath(pathname: string): RouteKind {
  const segments = pathname.split("/").filter(Boolean);
  const [first, second] = segments;
  if (first === "api") return second === "admin" ? "api-admin" : "public";
  if (!first) return "public";
  if (CUSTOMER.includes(first)) return "customer";
  if (first === "internal" || first === "rider" || first === "platform") {
    if (second && AUTH_PAGES.includes(second)) return "public";
    return first === "internal" ? "staff" : first;
  }
  return "public";
}
