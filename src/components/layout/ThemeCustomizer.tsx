'use client';

import React from 'react';
import Link from 'next/link';
import { Box, Tooltip } from '@mui/material';

export function ThemeCustomizer() {
  return (
    <Tooltip title="Add Lead" placement="left" arrow>
      <Box
        component={Link}
        href="/new-subscription"
        aria-label="Add Lead"
        sx={{
          position: 'fixed',
          insetInlineEnd: 0,
          top: '38%',
          zIndex: 'var(--customizer-z-index)',
          backgroundColor: 'var(--mui-palette-primary-main)',
          color: 'var(--mui-palette-primary-contrastText)',
          padding: '8px 10px',
          borderStartStartRadius: '6px',
          borderEndStartRadius: '6px',
          boxShadow: 'var(--mui-customShadows-md)',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transition: 'background-color 150ms ease, transform 150ms ease',
          '&:hover': {
            backgroundColor: 'var(--mui-palette-primary-dark)',
            transform: 'translateX(-2px)',
          },
        }}
      >
        <i className="ri-add-line" style={{ fontSize: '1.375rem' }} />
      </Box>
    </Tooltip>
  );
}
