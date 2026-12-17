'use client';

import React, { createContext, useContext, useState, useMemo, useCallback, useEffect } from 'react';
import { ThemeProvider, CssBaseline } from '@mui/material';
import { AppRouterCacheProvider } from '@mui/material-nextjs/v15-appRouter';
import { createMaterioTheme } from '@/theme/materioTheme';

export type Mode = 'light' | 'dark';
export type Skin = 'default' | 'bordered';
export type LayoutMode = 'vertical' | 'collapsed';
export type ContentWidth = 'compact' | 'wide';

export interface Settings {
  mode: Mode;
  skin: Skin;
  layout: LayoutMode;
  semiDark: boolean;
  primaryColor: string;
  contentWidth: ContentWidth;
}

interface SettingsContextValue {
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
  resetSettings: () => void;
}

const DEFAULT_SETTINGS: Settings = {
  mode: 'light',
  skin: 'default',
  layout: 'vertical',
  semiDark: false,
  primaryColor: '#8C57FF',
  contentWidth: 'wide',
};

const SettingsContext = createContext<SettingsContextValue | undefined>(undefined);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings(prev => ({ ...prev, ...patch }));
  }, []);

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
  }, []);

  useEffect(() => {
    const html = document.documentElement;
    html.setAttribute('data-mui-color-scheme', settings.mode);
    html.setAttribute('data-skin', settings.skin);
  }, [settings.mode, settings.skin]);

  const theme = useMemo(
    () => createMaterioTheme(settings.mode, settings.skin, settings.primaryColor),
    [settings.mode, settings.skin, settings.primaryColor]
  );

  const value = useMemo(
    () => ({ settings, updateSettings, resetSettings }),
    [settings, updateSettings, resetSettings]
  );

  return (
    <AppRouterCacheProvider options={{ key: 'mui' }}>
      <SettingsContext.Provider value={value}>
        <ThemeProvider theme={theme} defaultMode="light" modeStorageKey="materio-gst-mode">
          <CssBaseline />
          {children}
        </ThemeProvider>
      </SettingsContext.Provider>
    </AppRouterCacheProvider>
  );
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used within SettingsProvider');
  return ctx;
}
