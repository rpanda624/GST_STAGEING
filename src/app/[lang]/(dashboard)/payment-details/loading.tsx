'use client';

import React from 'react';
import { Grid2 as Grid } from '@mui/material';
import { TableSkeleton } from '@/components/react-table/TableSkeleton';

export default function PaymentDetailsLoading() {
  return (
    <Grid container spacing={6} sx={{ flex: 1, minHeight: 0, height: '100%', overflow: 'hidden' }}>
      <Grid
        size={{ xs: 12 }}
        sx={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}
      >
        <TableSkeleton />
      </Grid>
    </Grid>
  );
}
