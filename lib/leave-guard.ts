// One page at a time can ask before its unsaved work is lost. Code that moves to another page
// without a link (menus, search) calls confirmLeave() first.

let message: string | null = null;

/** Set while there is unsaved work; null when there is none. */
export function setLeaveMessage(m: string | null) {
  message = m;
}

/** True when it is fine to leave: nothing would be lost, or the person agreed. */
export function confirmLeave(): boolean {
  return message === null || window.confirm(message);
}
