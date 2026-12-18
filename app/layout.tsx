import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'ClearDesk — Your paperwork, handled', template: '%s · ClearDesk' },
  description:
    'Bookkeeping, accounts and paperwork management for busy business owners. We handle the admin so you can run your business.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
