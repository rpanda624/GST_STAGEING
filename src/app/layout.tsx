import type { Metadata } from 'next';
import './globals.css';
import { SettingsProvider } from '@/context/SettingsContext';
import { LeadsProvider } from '@/context/LeadsContext';
import { AuthProvider } from '@/context/AuthContext';
import { OrganizationBranding } from '@/components/layout/OrganizationBranding';

export const metadata: Metadata = {
  title: 'CRGST',
  description: 'CRGST payment management',
  icons: { icon: '/images/logo.png' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-mui-color-scheme="light" data-skin="default" suppressHydrationWarning>
      <body>
        <AuthProvider>
          <OrganizationBranding />
          <SettingsProvider>
            <LeadsProvider>{children}</LeadsProvider>
          </SettingsProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
