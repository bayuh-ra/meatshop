// One page at a time can ask before its unsaved work is lost. Code that moves to another page
// without a link (menus, search) calls confirmLeave() first.

let message: string | null = null;
// Set by the app's ConfirmProvider so the ask uses the in-app dialog, not the browser's grey box.
let asker: ((message: string) => Promise<boolean>) | null = null;

/** Set while there is unsaved work; null when there is none. */
export function setLeaveMessage(m: string | null) {
  message = m;
}

/** The ConfirmProvider registers how to ask; it is cleared when that provider unmounts. */
export function setLeaveAsker(fn: ((message: string) => Promise<boolean>) | null) {
  asker = fn;
}

/** True when it is fine to leave: nothing would be lost, or the person agreed. */
export async function confirmLeave(): Promise<boolean> {
  if (message === null) return true;
  if (asker) return asker(message);
  // Before the provider has mounted there is still the browser's own box, so nothing is lost silently.
  return window.confirm(message);
}
