'use client';

import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Fade } from '@mui/material';
import { RowSelectionTable } from '@/components/react-table/RowSelectionTable';
import { useLeads } from '@/context/LeadsContext';

export default function PaymentDetailsPage() {
  const { isSyncingPayments, paymentSyncError } = useLeads();
  const [syncNotice, setSyncNotice] = useState<{
    severity: 'info' | 'error';
    message: string;
  } | null>(null);
  const syncNoticeTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const notice = paymentSyncError
      ? { severity: 'error' as const, message: paymentSyncError }
      : isSyncingPayments
        ? {
            severity: 'info' as const,
            message: 'Syncing PayPal transaction history. Existing payment data remains available.',
          }
        : null;
    if (!notice) return;

    setSyncNotice(notice);
    if (syncNoticeTimeout.current) clearTimeout(syncNoticeTimeout.current);
    syncNoticeTimeout.current = setTimeout(() => {
      setSyncNotice(null);
      syncNoticeTimeout.current = null;
    }, 5000);
  }, [isSyncingPayments, paymentSyncError]);

  useEffect(
    () => () => {
      if (syncNoticeTimeout.current) clearTimeout(syncNoticeTimeout.current);
    },
    []
  );

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        flex: 1,
        minHeight: 0,
        minWidth: 0,
        height: '100%',
        overflow: 'hidden',
      }}
    >
      <Fade in={Boolean(syncNotice)} timeout={600} unmountOnExit>
        <Alert severity={syncNotice?.severity ?? 'info'} sx={{ mb: 1, flexShrink: 0 }}>
          {syncNotice?.message ?? ''}
        </Alert>
      </Fade>
      <Box sx={{ display: 'flex', flex: 1, flexDirection: 'column', minHeight: 0, minWidth: 0 }}>
        <RowSelectionTable />
      </Box>
    </Box>
  );
}
