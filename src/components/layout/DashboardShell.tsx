'use client';

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Box, IconButton, useMediaQuery, useTheme } from '@mui/material';
import { Sidebar } from './Sidebar';
import { useSettings } from '@/context/SettingsContext';
import { useLeads } from '@/context/LeadsContext';
import { TableSkeleton } from '@/components/react-table/TableSkeleton';
import { FormSkeleton } from './FormSkeleton';

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  const pathname = usePathname() || '/payment-details';
  const isLgDown = useMediaQuery(theme.breakpoints.down('lg'));
  const [mobileOpen, setMobileOpen] = useState(false);
  const { settings } = useSettings();
  const { navigatingTo } = useLeads();
  const [overlayTarget, setOverlayTarget] = useState<string | null>(null);
  const [overlayVisible, setOverlayVisible] = useState(false);

  useEffect(() => {
    if (navigatingTo) {
      setOverlayTarget(navigatingTo);
      const showTimer = setTimeout(() => {
        setOverlayVisible(true);
      }, 150);
      return () => clearTimeout(showTimer);
    }

    setOverlayVisible(false);
    if (overlayTarget) {
      const hideTimer = setTimeout(() => {
        setOverlayTarget(null);
      }, 180);
      return () => clearTimeout(hideTimer);
    }
  }, [navigatingTo, overlayTarget]);

  const showFormSkeleton =
    Boolean(overlayTarget?.includes('/forms/'))
    || overlayTarget === '/new-subscription'
    || Boolean(overlayTarget?.includes('/settings'))
    || overlayTarget === '/admin-settings';

  return (
    <Box
      sx={{
        display: 'flex',
        height: '100vh',
        width: '100%',
        overflow: 'hidden',
        backgroundColor: 'var(--mui-palette-background-default)',
      }}
    >
      <Sidebar mobileOpen={mobileOpen} onMobileClose={() => setMobileOpen(false)} />

      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          minWidth: 0,
          minHeight: 0,
          overflow: 'hidden',
        }}
      >
        {isLgDown && (
          <Box sx={{ padding: '10px 12px 0', flexShrink: 0 }}>
            <IconButton
              onClick={() => setMobileOpen(true)}
              sx={{ color: 'var(--mui-palette-text-primary)' }}
              aria-label="Open menu"
            >
              <i className="ri-menu-line" />
            </IconButton>
          </Box>
        )}

        <Box
          component="main"
          sx={{
            flex: 1,
            width: '100%',
            minHeight: 0,
            overflowY: 'auto',
            maxWidth: settings.contentWidth === 'compact' ? '1440px' : '100%',
            marginInline: 'auto',
            padding: { xs: '8px 8px 0 8px', sm: '10px 12px 0 10px' },
            display: 'flex',
            flexDirection: 'column',
            position: 'relative',
          }}
        >
          <Box
            key={pathname}
            className="page-smooth-enter"
            sx={{
              flex: 1,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {children}
          </Box>

          {overlayTarget && (
            <Box
              sx={{
                position: 'absolute',
                inset: { xs: '8px 8px 0 8px', sm: '10px 12px 0 10px' },
                zIndex: 20,
                display: 'flex',
                flexDirection: 'column',
                pointerEvents: overlayVisible ? 'auto' : 'none',
                opacity: overlayVisible ? 1 : 0,
                transition: 'opacity 200ms cubic-bezier(0.22, 1, 0.36, 1)',
                backgroundColor: 'var(--mui-palette-background-default)',
              }}
            >
              {showFormSkeleton ? <FormSkeleton /> : <TableSkeleton />}
            </Box>
          )}
        </Box>
      </Box>
    </Box>
  );
}
