'use client';

import React from 'react';
import { Box } from '@mui/material';
import { useSettings } from '@/context/SettingsContext';
import { useAuth } from '@/context/AuthContext';

interface MaterioLogoProps {
  collapsed?: boolean;
  color?: string;
}

export function MaterioLogo({ collapsed = false, color }: MaterioLogoProps) {
  const { settings } = useSettings();
  const { user } = useAuth();
  const organization = user?.organization;

  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        minBlockSize: '28px',
        userSelect: 'none',
      }}
    >
      <Box
        component="img"
        src={organization?.logo_url || '/images/logo.png'}
        alt={organization?.name || 'CRGST logo'}
        sx={{
          height: collapsed ? 28 : 32,
          width: 'auto',
          display: 'block',
          flexShrink: 0,
          objectFit: 'contain',
          filter: settings.mode === 'dark' ? 'invert(1)' : 'none',
        }}
      />
      <Box
        component="span"
        sx={{
          color: color || 'var(--mui-palette-text-primary)',
          fontSize: '1.125rem',
          lineHeight: 1.2,
          fontWeight: 600,
          letterSpacing: '0.15px',
          textTransform: 'uppercase',
          transition: 'margin-inline-start 300ms ease-in-out, opacity 300ms ease-in-out',
          ...(collapsed
            ? { opacity: 0, marginInlineStart: 0, width: 0, overflow: 'hidden' }
            : { opacity: 1, marginInlineStart: '10px' }),
        }}
      >

        {organization?.short_name || 'CRGST'}
      </Box>
    </Box>
  );
}
