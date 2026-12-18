import type { Metadata, Viewport } from 'next';
import { Inter, Oswald, Lobster } from 'next/font/google';
import { Toaster } from 'sonner';
import './globals.css';
import { StoreProvider } from '@/contexts/store';
import { QueryProvider } from '@/components/providers/query-provider';
import { ConfirmProvider } from '@/components/providers/confirm-provider';

// Jovanne's Meat Shop brand fonts:
// Inter for body/UI/forms, Oswald (condensed block letters, like "JOVANNE'S" in the logo)
// for headings, Lobster (script, like "Meat Shop") for the wordmark only.
const inter = Inter({ variable: '--font-inter', subsets: ['latin'], weight: ['400', '500', '600', '700'] });
const oswald = Oswald({ variable: '--font-oswald', subsets: ['latin'], weight: ['400', '500', '600', '700'] });
const lobster = Lobster({ variable: '--font-lobster', subsets: ['latin'], weight: ['400'] });

export const metadata: Metadata = {
  title: { default: 'Jovanne’s Meat Shop', template: '%s | Jovanne’s Meat Shop' },
  description: 'Premium quality meats from Jovanne’s Meat Shop, Digos City — order online for delivery or pickup.',
  icons: { icon: '/images/jovannes-icon.png', apple: '/images/jovannes-icon.png' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#1a1a1a',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${inter.variable} ${oswald.variable} ${lobster.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <QueryProvider>
          <StoreProvider>
            <ConfirmProvider>{children}</ConfirmProvider>
          </StoreProvider>
        </QueryProvider>
        <Toaster richColors position="top-right" closeButton />
      </body>
    </html>
  );
}
