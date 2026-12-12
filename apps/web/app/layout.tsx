import type { ReactNode } from 'react';
import './globals.css';

export const metadata = {
  title: 'Collab Workspace',
  description: 'Real-time collaborative documents',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
