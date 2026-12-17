'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '@/lib/api';

export interface AuthUser {
  id: number;
  name: string;
  zid: string;
  email: string;
  role: 'admin' | 'user';
  organization: {
    id: number;
    name: string;
    short_name: string;
    logo_url: string | null;
  } | null;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  setAuthenticatedUser: (user: AuthUser) => void;
  refreshUser: () => Promise<AuthUser | null>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const response = await apiFetch('/api/auth/me');
      if (!response.ok) {
        setUser(null);
        return null;
      }

      const body = (await response.json()) as { user: AuthUser };
      setUser(body.user);
      return body.user;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser().catch(() => setUser(null));
    const handleExpired = () => setUser(null);
    window.addEventListener('crgst:unauthenticated', handleExpired);

    return () => window.removeEventListener('crgst:unauthenticated', handleExpired);
  }, [refreshUser]);

  const setAuthenticatedUser = useCallback((authenticatedUser: AuthUser) => {
    setUser(authenticatedUser);
    setLoading(false);
  }, []);

  const logout = useCallback(async () => {
    setUser(null);
    const response = await apiFetch('/api/auth/logout', { method: 'POST' });
    if (!response.ok) throw new Error('Could not complete the logout request.');
  }, []);

  const value = useMemo(
    () => ({ user, loading, setAuthenticatedUser, refreshUser, logout }),
    [user, loading, setAuthenticatedUser, refreshUser, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
