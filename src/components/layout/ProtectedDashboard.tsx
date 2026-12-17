'use client';

import React, { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Box, CircularProgress } from '@mui/material';
import { useAuth } from '@/context/AuthContext';
import { DashboardShell } from './DashboardShell';

export function ProtectedDashboard({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname() || '/payment-details';
  const adminOnlyPath = ['/payouts', '/dashboard', '/admin', '/admin-settings', '/forms', '/new-subscription', '/settings']
    .some(path => pathname.includes(path));

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    } else if (!loading && user?.role !== 'admin' && adminOnlyPath) {
      router.replace('/payment-details');
    }
  }, [loading, user, adminOnlyPath, pathname, router]);

  if (loading || !user || (user.role !== 'admin' && adminOnlyPath)) {
    return (
      <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        <CircularProgress size={28} />
      </Box>
    );
  }

  return <DashboardShell>{children}</DashboardShell>;
}
