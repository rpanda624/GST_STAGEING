'use client';

import React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Box,
  Breadcrumbs,
  Button,
  Card,
  CardContent,
  CardHeader,
  Chip,
  Grid2 as Grid,
  Typography,
} from '@mui/material';
import { RowSelectionTable } from '@/components/react-table/RowSelectionTable';

function formatTitle(segments: string[]) {
  return segments
    .map(s =>
      s
        .split('-')
        .map(w => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ')
    )
    .join(' / ');
}

export default function DynamicDashboardSectionPage() {
  const params = useParams<{ lang?: string; slug?: string[] }>();
  const slug = Array.isArray(params?.slug) ? params.slug : [];
  const lastSegment = slug[slug.length - 1] || 'Dashboard';
  const title = lastSegment
    .split('-')
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');

  const stats = [
    { label: 'Total Records', value: '1,284', icon: 'ri-database-2-line', color: 'primary' as const },
    { label: 'Active Items', value: '842', icon: 'ri-checkbox-circle-line', color: 'success' as const },
    { label: 'Pending Review', value: '64', icon: 'ri-time-line', color: 'warning' as const },
    { label: 'Monthly Growth', value: '+18.4%', icon: 'ri-line-chart-line', color: 'info' as const },
  ];

  return (
    <Grid container spacing={6}>
      <Grid size={{ xs: 12 }}>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 2,
          }}
        >
          <Box>
            <Typography variant="h4" fontWeight={500} color="text.primary">
              {title}
            </Typography>
            <Breadcrumbs aria-label="breadcrumb" sx={{ mt: 1 }}>
              <Link href="/payment-details">Home</Link>
              <Typography color="text.primary">{formatTitle(slug)}</Typography>
            </Breadcrumbs>
          </Box>
          <Button
            component={Link}
            href="/payment-details"
            variant="contained"
            startIcon={<i className="ri-table-alt-line" />}
          >
            Go to Payment Details
          </Button>
        </Box>
      </Grid>

      {stats.map(st => (
        <Grid size={{ xs: 12, sm: 6, md: 3 }} key={st.label}>
          <Card>
            <CardContent sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <Box>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                  {st.label}
                </Typography>
                <Typography variant="h4" color="text.primary">
                  {st.value}
                </Typography>
              </Box>
              <Box
                sx={{
                  width: 44,
                  height: 44,
                  borderRadius: '8px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: `var(--mui-palette-${st.color}-lightOpacity)`,
                  color: `var(--mui-palette-${st.color}-main)`,
                  fontSize: '1.375rem',
                }}
              >
                <i className={st.icon} />
              </Box>
            </CardContent>
          </Card>
        </Grid>
      ))}

      <Grid size={{ xs: 12 }}>
        <Card>
          <CardHeader
            title={`${title} Overview`}
            subheader={`Route: /${params?.lang || 'en'}/${slug.join('/')}`}
            action={<Chip label="Active Module" variant="tonal" color="primary" size="small" />}
          />
          <CardContent>
            <Typography variant="body1" color="text.secondary">
              This section uses the Materio MUI layout shell, typography, and theme tokens. Use the sidebar or the button above to return to the Payment Details table.
            </Typography>
          </CardContent>
        </Card>
      </Grid>

      <Grid size={{ xs: 12 }}>
        <RowSelectionTable />
      </Grid>
    </Grid>
  );
}
