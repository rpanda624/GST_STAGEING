'use client';

import React from 'react';
import { PayoutsManagementView } from '@/components/payouts/PayoutsManagementView';

export default function DashboardPage() {
  return (
    <PayoutsManagementView
      title="Stripe Payment & Bank Transfer Dashboard"
      subtitle="Grouped Stripe bank payouts synced from your Stripe account. Click any payout row to view every client payment included in that bank transfer."
      presentation="dashboard"
    />
  );
}
