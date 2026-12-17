'use client';

import React from 'react';
import { Box, Typography } from '@mui/material';
import { useSettings } from '@/context/SettingsContext';

export function Footer() {
  const { settings } = useSettings();

  return (
    <Box component="footer" sx={{ width: '100%', mt: 'auto' }}>
      <Box
        sx={{
          width: '100%',
          maxWidth: settings.contentWidth === 'compact' ? '1440px' : '100%',
          marginInline: 'auto',
          paddingBlock: '15px',
          paddingInline: { xs: '12px', sm: '12px 16px' },
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          flexWrap: 'wrap',
          gap: '16px',
        }}
      >
        <Typography variant="body1" color="text.secondary">
          {`© ${new Date().getFullYear()} Corporate ranking`}
        </Typography>
      </Box>
    </Box>
  );
}
