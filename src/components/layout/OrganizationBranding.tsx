'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { updateOrganizationBranding } from '@/lib/organizationBranding';

const pageTitles: Record<string, string> = {
  'payment-details': 'Payment Details',
  'admin-settings': 'Admin Settings',
  settings: 'Settings',
};

export function OrganizationBranding() {
  const { user } = useAuth();
  const pathname = usePathname();

  useEffect(() => {
    const organization = user?.organization;
    if (!organization) return;

    const page = pathname.split('/').filter(Boolean).pop() || 'dashboard';
    const title = pageTitles[page] || page.replace(/[-_]/g, ' ').replace(/\b\w/g, char => char.toUpperCase());
    updateOrganizationBranding(organization, title);
  }, [pathname, user]);

  return null;
}
