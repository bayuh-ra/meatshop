// Where each kind of user logs in and lands. Back office lives under /internal, riders under /rider.
export const LOGIN = { customer: "/login", staff: "/internal/login", rider: "/rider/login" } as const;
export const HOME = { staff: "/internal/dashboard", rider: "/rider" } as const;

/** Login page for a path: rider area -> rider login, /internal -> staff login, else customer login. */
export function loginFor(path: string): string {
  const first = path.split(/[/?#]/).filter(Boolean)[0];
  if (first === "rider") return LOGIN.rider;
  if (first === "internal") return LOGIN.staff;
  return LOGIN.customer;
}

/** Where a staff or rider account lands after sign-in: a safe ?next= inside its own area, else its home. */
export function landingFor(kind: "staff" | "rider", next: string | undefined): string {
  const area = kind === "rider" ? "/rider" : "/internal";
  if (next && !next.startsWith("//") && (next === area || next.startsWith(area + "/") || next.startsWith(area + "?"))) return next;
  return HOME[kind];
}
