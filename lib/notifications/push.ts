// Web push send. Best-effort: never throws. No-ops when VAPID keys are unset
// (so dev and an un-keyed production both run). A send that comes back 404/410
// means the browser dropped the subscription, so we prune it.
import { setVapidDetails, sendNotification } from "web-push";
import { env } from "../env";
import { deleteSubscription, listSubscriptions } from "../../prisma/helper/push";

let configured = false;

function configure(): boolean {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return false;
  if (!configured) {
    setVapidDetails(env.VAPID_SUBJECT ?? "mailto:noreply@localhost", env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
    configured = true;
  }
  return true;
}

export async function sendOrderPush(userId: string, payload: { title: string; body: string; url: string }): Promise<void> {
  if (!configure()) return;
  const subs = await listSubscriptions(userId);
  const body = JSON.stringify(payload);
  await Promise.all(
    subs.map(async (s) => {
      try {
        await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body);
      } catch (err) {
        const code = (err as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await deleteSubscription(s.endpoint);
        else console.error("[push] send failed", s.endpoint, code ?? err);
      }
    }),
  );
}
