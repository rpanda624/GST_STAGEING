import React from 'react';
import { ProtectedDashboard } from '@/components/layout/ProtectedDashboard';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <ProtectedDashboard>{children}</ProtectedDashboard>;
}
