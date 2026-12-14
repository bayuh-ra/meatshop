import type { MetadataRoute } from 'next';

// Installed to a phone's home screen, the site opens with a red splash (no in-browser splash).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Jovanne’s Meat Shop',
    short_name: 'Jovanne’s',
    start_url: '/',
    display: 'standalone',
    background_color: '#e10600',
    theme_color: '#e10600',
    icons: [{ src: '/icon.png', sizes: 'any', type: 'image/png' }],
  };
}
