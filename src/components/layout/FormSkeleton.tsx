'use client';

import React from 'react';
import { Box, Card, CardContent, Divider, Grid2 as Grid, Skeleton } from '@mui/material';

export function FormSkeleton() {
  return (
    <Card sx={{ width: '100%' }}>
      <Box
        sx={{
          padding: '20px 24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 2,
        }}
      >
        <Box>
          <Skeleton variant="rounded" animation="wave" width={140} height={22} sx={{ mb: 1 }} />
          <Skeleton variant="rounded" animation="wave" width={230} height={15} />
        </Box>
        <Skeleton variant="rounded" animation="wave" width={128} height={32} />
      </Box>
      <Divider />
      <CardContent sx={{ p: 5 }}>
        <Skeleton variant="rounded" animation="wave" width={180} height={16} sx={{ mb: 3 }} />
        <Grid container spacing={4}>
          {Array.from({ length: 8 }).map((_, idx) => (
            <Grid size={{ xs: 12, sm: idx < 3 ? 4 : 6 }} key={idx}>
              <Skeleton
                variant="rounded"
                animation="wave"
                width="100%"
                height={52}
                sx={{ borderRadius: '6px' }}
              />
            </Grid>
          ))}
          <Grid size={{ xs: 12 }}>
            <Box sx={{ display: 'flex', gap: 2, pt: 1 }}>
              <Skeleton variant="rounded" animation="wave" width={140} height={38} />
              <Skeleton variant="rounded" animation="wave" width={90} height={38} />
              <Skeleton variant="rounded" animation="wave" width={90} height={38} />
            </Box>
          </Grid>
        </Grid>
      </CardContent>
    </Card>
  );
}
