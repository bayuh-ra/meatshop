import type { UserType } from "../prisma/generated/enums";

// Where each kind of user logs in and lands. The meat shop's back office lives under /internal, riders under
// /rider, and LAP IT's platform console under /platform (never inside /internal).
export const LOGIN = { customer: "/login", staff: "/internal/login", rider: "/rider/login", platform: "/platform/login" } as const;
export const HOME = { staff: "/internal/dashboard", rider: "/rider", platform: "/platform" } as const;

/** The seeded role of the shop's own riders. */
export const RIDER_ROLE = "Rider";

/** Home of a logged-in account. Riders are branch staff, so only the role tells them apart. */
export function homeFor(userType: UserType, roleName: string): string {
  if (userType === "customer") return "/";
  if (userType === "super_admin") return HOME.platform;
  return roleName === RIDER_ROLE ? HOME.rider : HOME.staff;
}

/** Login page for a path: rider area -> rider login, /internal -> staff login, /platform -> platform login, else customer login. */
export function loginFor(path: string): string {
  const first = path.split(/[/?#]/).filter(Boolean)[0];
  if (first === "rider") return LOGIN.rider;
  if (first === "internal") return LOGIN.staff;
  if (first === "platform") return LOGIN.platform;
  return LOGIN.customer;
}

/** Where a staff, rider or platform account lands after login: a safe ?next= inside its own area, else its home. */
export function landingFor(kind: "staff" | "rider" | "platform", next: string | undefined): string {
  const area = { staff: "/internal", rider: "/rider", platform: "/platform" }[kind];
  if (next && !next.startsWith("//") && (next === area || next.startsWith(area + "/") || next.startsWith(area + "?"))) return next;
  return HOME[kind];
}
