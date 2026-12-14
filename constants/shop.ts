import type { Viewport } from 'next';

// Jovanne's Meat Shop customer website (phone, tablet and desktop).
export const shopViewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#e10600',
  // lets the header and bottom tab bar use the safe-area insets on notched phones
  viewportFit: 'cover',
};
