// Deployment assumption: production runs behind exactly one reverse proxy that APPENDS
// the connecting address to X-Forwarded-For, so the right-most entry is the only one the
// client cannot forge. Left-most entries are client-controlled and are ignored.
export function clientIp(headers: Headers): string {
  const xff = headers.get("x-forwarded-for");
  if (xff) {
    const last = xff.split(",").pop()?.trim();
    if (last) return last;
  }
  return headers.get("x-real-ip")?.trim() || "unknown";
}
