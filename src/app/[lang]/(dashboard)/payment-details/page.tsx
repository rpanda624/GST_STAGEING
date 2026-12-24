'use client';

import { Box } from '@mui/material';
import { RowSelectionTable } from '@/components/react-table/RowSelectionTable';

export default function PaymentDetailsPage() {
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
      <Box sx={{ display: 'flex', flex: 1, flexDirection: 'column', minHeight: 0, minWidth: 0 }}>
        <RowSelectionTable />
      </Box>
    </Box>
  );
}
