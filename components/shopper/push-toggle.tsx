'use client';

// Opt-in control for order web-push alerts, shown on the account Notifications page.
// Hidden when the browser can't do push or no VAPID public key is configured.
import { useEffect, useState } from 'react';
import { pushEnabled, pushSupported, subscribeToPush, unsubscribeFromPush } from '@/hooks/use-push';

export function PushToggle() {
  const [supported, setSupported] = useState(false);
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Browser-capability check: must run client-side after mount (touches navigator/window).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSupported(pushSupported());
    pushEnabled().then(setOn).catch(() => {});
  }, []);

  if (!supported) {
    return <p className="text-sm text-stone-500">Push alerts aren&apos;t available on this browser.</p>;
  }

  async function toggle() {
    setBusy(true);
    try {
      if (on) {
        await unsubscribeFromPush();
        setOn(false);
      } else {
        setOn(await subscribeToPush());
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <p className="text-sm font-medium text-stone-800">Order push alerts</p>
        <p className="text-sm text-stone-500">Get a notification when your order is confirmed and out for delivery.</p>
      </div>
      <button
        type="button"
        onClick={toggle}
        disabled={busy}
        className="shrink-0 rounded-full bg-brand-ink px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
      >
        {on ? 'Turn off' : 'Turn on'}
      </button>
    </div>
  );
}
