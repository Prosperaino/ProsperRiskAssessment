import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Prosper Risk Assessment',
  description: 'Multi-agent lovlighetsanalyse for norske eiendommer.',
  icons: { icon: '/logo-mark.svg' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="no">
      <body>{children}</body>
    </html>
  );
}
