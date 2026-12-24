'use client';

import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useMemo,
  useEffect,
} from 'react';
import { usePathname } from 'next/navigation';
import { type PayPalWithdrawal, type TablePerson } from '@/data/tableData';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/api';

const CACHE_KEY = 'materio-gst-stripe-cache-v12';

export type OptimisticTablePerson = TablePerson & { _uiKey?: string };
export type PaymentMethodFilter = 'all' | 'PayPal' | 'Stripe';

interface LeadsContextValue {
  leads: OptimisticTablePerson[];
  paypalWithdrawals: PayPalWithdrawal[];
  isSyncingPayments: boolean;
  paymentSyncError: string | null;
  isLoading: boolean;
  navigatingTo: string | null;
  startNavigation: (href: string) => void;
  addLead: (lead: Omit<TablePerson, 'id'>) => Promise<void>;
  deleteLeads: (ids: number[]) => Promise<void>;
  refreshPayments: () => Promise<void>;
  lastAddedMessage: string | null;
  lastAddedSeverity: 'success';
  clearLastAddedMessage: () => void;
  recentlyAddedKey: string | null;
  clearRecentlyAddedKey: () => void;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  toggleSearch: () => void;
  paymentMethodFilter: PaymentMethodFilter;
  setPaymentMethodFilter: (filter: PaymentMethodFilter) => void;
}

const LeadsContext = createContext<LeadsContextValue | undefined>(undefined);

export function LeadsProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, loading: authLoading } = useAuth();
  const cacheKey = user
    ? `${CACHE_KEY}-user-${user.id}-org-${user.organization?.id ?? 'all'}`
    : CACHE_KEY;
  const [leads, setLeads] = useState<OptimisticTablePerson[]>([]);
  const [paypalWithdrawals, setPayPalWithdrawals] = useState<PayPalWithdrawal[]>([]);
  const [isSyncingPayments, setIsSyncingPayments] = useState(false);
  const [paymentSyncError, setPaymentSyncError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [navigatingTo, setNavigatingTo] = useState<string | null>(null);
  const [lastAddedMessage, setLastAddedMessage] = useState<string | null>(null);
  const [recentlyAddedKey, setRecentlyAddedKey] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<PaymentMethodFilter>('all');
  const paymentSyncInProgress = React.useRef(false);
  const lastAutoPollAt = React.useRef(0);

  useEffect(() => {
    setNavigatingTo(null);
  }, [pathname]);

  const startNavigation = useCallback(
    (href: string) => {
      if (href && href !== pathname) {
        setNavigatingTo(href);
      }
    },
    [pathname]
  );

  const saveCache = useCallback((rows: TablePerson[]) => {
    try {
      sessionStorage.setItem(cacheKey, JSON.stringify(rows));
    } catch {
      // Ignore storage quota errors
    }
  }, [cacheKey]);

  const applyPaymentResponse = useCallback(
    (json: { data?: TablePerson[]; paypalWithdrawals?: PayPalWithdrawal[] }) => {
      if (Array.isArray(json.data)) {
        const incoming = json.data;
        setLeads(prev => {
          const pending = prev.filter(item => item.id < 0);
          const next = pending.length > 0 ? [...pending, ...incoming] : incoming;
          saveCache(next);
          return next;
        });
      }
      if (Array.isArray(json.paypalWithdrawals)) {
        setPayPalWithdrawals(json.paypalWithdrawals);
      }
    },
    [saveCache]
  );

  const syncPaymentsInBackground = useCallback(async (options?: { silent?: boolean }) => {
    if (paymentSyncInProgress.current) return;
    paymentSyncInProgress.current = true;
    if (!options?.silent) {
      setIsSyncingPayments(true);
    }
    setPaymentSyncError(null);

    try {
      for (let attempt = 0; attempt < 100; attempt++) {
        if (attempt > 0) {
          await new Promise(resolve => setTimeout(resolve, 500));
        }

        const endpoint =
          attempt === 0
            ? '/api/payments?refresh=1'
            : '/api/payments?refresh=1&paypal_only=1';
        const res = await apiFetch(endpoint);
        const json: {
          data?: TablePerson[];
          paypalWithdrawals?: PayPalWithdrawal[];
          paypalNeedsSync?: boolean;
        } | null = await res.json().catch(() => null);

        if (!res.ok || !json) {
          return;
        }

        applyPaymentResponse(json);
        if (!json.paypalNeedsSync) return;
      }
    } catch {
      // Process background payment sync quietly without surfacing transient gateway alerts.
    } finally {
      paymentSyncInProgress.current = false;
      if (!options?.silent) {
        setIsSyncingPayments(false);
      }
    }
  }, [applyPaymentResponse]);

  const refreshPayments = useCallback(
    async (hasCached = false, options?: { silent?: boolean }) => {
      if (!user) {
        setLeads([]);
        setPayPalWithdrawals([]);
        setPaymentSyncError(null);
        setIsLoading(false);
        return;
      }
      lastAutoPollAt.current = Date.now();
      if (!hasCached) {
        setIsLoading(true);
      }
      try {
        const res = await apiFetch('/api/payments');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json: {
          data?: TablePerson[];
          paypalWithdrawals?: PayPalWithdrawal[];
          needsSync?: boolean;
          paypalNeedsSync?: boolean;
        } = await res.json();
        applyPaymentResponse(json);
        setIsLoading(false);

        if (json?.needsSync) {
          setTimeout(() => {
            void syncPaymentsInBackground({ silent: options?.silent });
          }, 0);
        }
      } catch (err) {
        if (!hasCached) {
          setLeads([]);
        }
        setPaymentSyncError(
          err instanceof Error ? `Unable to load payment data: ${err.message}` : 'Unable to load payment data.'
        );
        setIsLoading(false);
      }
    },
    [applyPaymentResponse, syncPaymentsInBackground, user]
  );

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLeads([]);
      setPayPalWithdrawals([]);
      setPaymentSyncError(null);
      setIsLoading(false);
      return;
    }

    setPayPalWithdrawals([]);
    setPaymentSyncError(null);
    let hasCached = false;
    try {
      sessionStorage.removeItem('materio-gst-payments-cache-v1');
      sessionStorage.removeItem('materio-gst-stripe-cache-v2');
      sessionStorage.removeItem('materio-gst-stripe-cache-v3');
      sessionStorage.removeItem('materio-gst-stripe-cache-v4');
      sessionStorage.removeItem('materio-gst-stripe-cache-v5');
      sessionStorage.removeItem('materio-gst-stripe-cache-v6');
      sessionStorage.removeItem('materio-gst-stripe-cache-v7');
      sessionStorage.removeItem('materio-gst-stripe-cache-v8');
      sessionStorage.removeItem('materio-gst-stripe-cache-v9');
      sessionStorage.removeItem('materio-gst-stripe-cache-v10');
      const cached = sessionStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setLeads(parsed);
          setIsLoading(false);
          hasCached = true;
        }
      }
    } catch {
      // Ignore invalid cache
    }
    void refreshPayments(hasCached);
  }, [authLoading, cacheKey, refreshPayments, user]);

  useEffect(() => {
    if (authLoading || !user) return;

    const triggerAutoPull = () => {
      if (document.visibilityState !== 'visible' || paymentSyncInProgress.current) return;
      if (Date.now() - lastAutoPollAt.current < 20_000) return;
      void refreshPayments(true, { silent: true });
    };

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !paymentSyncInProgress.current) {
        void refreshPayments(true, { silent: true });
      }
    }, 45_000);

    window.addEventListener('focus', triggerAutoPull);
    document.addEventListener('visibilitychange', triggerAutoPull);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', triggerAutoPull);
      document.removeEventListener('visibilitychange', triggerAutoPull);
    };
  }, [authLoading, refreshPayments, user]);

  const addLead = useCallback(
    async (lead: Omit<TablePerson, 'id'>) => {
      const tempId = -Date.now();
      const uiKey = `opt-${Math.abs(tempId)}-${Math.random().toString(36).slice(2, 6)}`;
      const optimisticRow: OptimisticTablePerson = {
        ...lead,
        id: tempId,
        _uiKey: uiKey,
      };

      setLeads(prev => {
        const next = [optimisticRow, ...prev];
        saveCache(next);
        return next;
      });
      setIsLoading(false);
      setRecentlyAddedKey(uiKey);

      try {
        const res = await apiFetch('/api/payments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(lead),
        });

        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          throw new Error(errBody?.message || `Failed to save record (HTTP ${res.status})`);
        }

        const json = await res.json();
        const created: TablePerson | undefined = json?.data;
        if (created) {
          setLeads(prev => {
            const exists = prev.some(item => item._uiKey === uiKey);
            const next = exists
              ? prev.map(item => (item._uiKey === uiKey ? { ...created, _uiKey: uiKey } : item))
              : [{ ...created, _uiKey: uiKey }, ...prev];
            saveCache(next);
            return next;
          });
        }
        const gatewayNote = json?.stripeIntentId
          ? ` (Stripe: ${json.stripeIntentId})`
          : json?.paypalTransactionId
            ? ` (PayPal: ${json.paypalTransactionId})`
            : '';
        setLastAddedMessage(`Client "${lead.clientName}" added to top of list${gatewayNote}`);
      } catch (err) {
        setLeads(prev => {
          const next = prev.filter(item => item._uiKey !== uiKey);
          saveCache(next);
          return next;
        });
        setRecentlyAddedKey(prev => (prev === uiKey ? null : prev));
        throw err;
      }
    },
    [saveCache]
  );

  const deleteLeads = useCallback(
    async (ids: number[]) => {
      const idSet = new Set(ids);
      setLeads(prev => {
        const next = prev.filter(item => !idSet.has(item.id));
        saveCache(next);
        return next;
      });
      try {
        await apiFetch('/api/payments', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ ids }),
        });
      } catch {
        // Best-effort sync
      }
    },
    [saveCache]
  );

  const clearLastAddedMessage = useCallback(() => {
    setLastAddedMessage(null);
  }, []);

  const clearRecentlyAddedKey = useCallback(() => {
    setRecentlyAddedKey(null);
  }, []);

  const toggleSearch = useCallback(() => {
    setSearchOpen(prev => !prev);
  }, []);

  const value = useMemo(
    () => ({
      leads,
      paypalWithdrawals,
      isSyncingPayments,
      paymentSyncError,
      isLoading,
      navigatingTo,
      startNavigation,
      addLead,
      deleteLeads,
      refreshPayments: () => refreshPayments(false),
      lastAddedMessage,
      lastAddedSeverity: 'success' as const,
      clearLastAddedMessage,
      recentlyAddedKey,
      clearRecentlyAddedKey,
      searchOpen,
      setSearchOpen,
      toggleSearch,
      paymentMethodFilter,
      setPaymentMethodFilter,
    }),
    [
      leads,
      paypalWithdrawals,
      isSyncingPayments,
      paymentSyncError,
      isLoading,
      navigatingTo,
      startNavigation,
      addLead,
      deleteLeads,
      refreshPayments,
      lastAddedMessage,
      clearLastAddedMessage,
      recentlyAddedKey,
      clearRecentlyAddedKey,
      searchOpen,
      toggleSearch,
      paymentMethodFilter,
    ]
  );

  return <LeadsContext.Provider value={value}>{children}</LeadsContext.Provider>;
}

export function useLeads() {
  const ctx = useContext(LeadsContext);
  if (!ctx) throw new Error('useLeads must be used within LeadsProvider');
  return ctx;
}
