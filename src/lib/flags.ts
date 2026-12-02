// Client-safe feature flags (NEXT_PUBLIC_* is inlined at build time).
// Google sign-in is disabled by default; the UI code is kept behind this flag.
export const googleSignInEnabled = process.env.NEXT_PUBLIC_GOOGLE_SIGNIN_ENABLED === 'true';
