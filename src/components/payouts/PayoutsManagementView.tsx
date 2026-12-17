'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Collapse,
  Grid2 as Grid,
  IconButton,
  InputAdornment,
  Skeleton,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  CircularCountryFlag,
  PayPalIcon,
  StripeIcon,
  resolveCountryDisplay,
} from '@/components/icons/PaymentAndFlagIcons';
import { apiFetch } from '@/lib/api';
import { useLeads } from '@/context/LeadsContext';

export interface PayoutLinkedPayment {
  id: number;
  leadId: string;
  clientName: string;
  email: string;
  country: string;
  amountProcessed: number | null;
  amountReceived: number | null;
  paymentCurrency: string;
  settlementGross: number | null;
  settlementFee: number | null;
  settlementNet: number | null;
  settlementCurrency: string;
  receivedDate: string;
  serviceType: string;
  invoiceNo: string;
  paymentMethod: string;
  stripeChargeId: string;
  gatewayTransactionId?: string;
  allocatedAmount?: number;
  matchingMethod?: 'direct_reference' | 'cumulative_fifo';
}

export interface GroupedStripePayout {
  id: number;
  stripePayoutId: string;
  amount: number;
  currency: string;
  status: string;
  arrivalDate: string;
  createdDate: string;
  destinationLabel: string;
  transactionCount: number;
  summary: {
    totalProcessedUsd: number;
    totalFee: number;
    totalNet: number;
  };
  payments: PayoutLinkedPayment[];
}

interface PayPalPayoutDatePayment {
  id: number;
  leadId: string;
  clientName: string;
  email: string;
  transactionId: string;
  originalPaymentDate: string;
  customerPaid: number | null;
  customerPaidCurrency: string;
  grossAllocatedAmount: number | null;
  grossCurrency: string;
  feeAllocatedAmount: number | null;
  feeCurrency: string;
  paypalFee: number | null;
  paypalStatus: string;
  relatedWithdrawalIds: string[];
  withdrawalStatus: string;
  allocatedNetAmount: number;
  pendingNetAmount: number;
  netCurrency: string;
  matchingMethods: string[];
  matchingMethod: string;
}

interface PayPalPayoutDateGroup {
  date: string;
  label: string;
  payments: PayPalPayoutDatePayment[];
  withdrawals: {
    transactionId: string;
    eventLabel: string;
    amount: number;
    currency: string;
    bankReferenceId: string;
  }[];
  grossByCurrency: { currency: string; amount: number }[];
  feesByCurrency: { currency: string; amount: number }[];
  netByCurrency: { currency: string; amount: number }[];
  withdrawalsByCurrency: {
    currency: string;
    total: number;
    allocatedNetAmount: number;
    unallocatedAmount: number;
    withdrawalCount: number;
    transactionIds: string[];
    bankReferenceIds: string[];
  }[];
  withdrawalCount: number;
  paymentCount: number;
  pendingPaymentCount: number;
  grossUnavailableCount: number;
  feesUnavailableCount: number;
}

interface GroupedPayPalPayout {
  id: number;
  transactionId: string;
  eventCode: string;
  eventLabel: string;
  amount: number;
  currency: string;
  status: string;
  statusLabel: string;
  transactionDate: string;
  bankReferenceId: string;
  transactionCount: number;
  allocatedAmount: number;
  unallocatedAmount: number;
  matchingStatus: 'matched' | 'partial' | 'unallocated';
  matchingMethod: 'direct_reference' | 'cumulative_fifo' | 'mixed' | '';
  payments: PayoutLinkedPayment[];
}

interface PayoutSummary {
  totalPaidAmount: number;
  totalPendingAmount: number;
  totalPayouts: number;
  totalLinkedPayments: number;
  primaryCurrency: string;
  unsettledCount: number;
  unsettledAmount: number;
}

interface PayoutsApiResponse {
  data?: GroupedStripePayout[];
  paypalData?: GroupedPayPalPayout[];
  paypalDateGroups?: PayPalPayoutDateGroup[];
  summary?: PayoutSummary;
  needsSync?: boolean;
  paypalNeedsSync?: boolean;
  error?: string;
}

const PAYOUTS_CACHE_KEY = 'materio-gst-payouts-cache-v4';

function formatMoney(amount: number | null | undefined, currency?: string, withCode = false) {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return '—';
  }
  const code = String(currency || 'USD').toUpperCase();
  const formatted = amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  if (code === 'INR') {
    const base = `₹${amount.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
    return withCode ? `${base} INR` : base;
  }

  const symbol = code === 'AUD' ? 'A$' : code === 'EUR' ? '€' : code === 'GBP' ? '£' : '$';
  return withCode ? `${symbol}${formatted} ${code}` : `${symbol}${formatted}`;
}

function formatTransactionDate(value: string) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function getStatusConfig(status: string): {
  label: string;
  color: 'success' | 'info' | 'warning' | 'error' | 'default';
} {
  switch (String(status).toLowerCase()) {
    case 'paid':
      return { label: 'Paid', color: 'success' };
    case 'in_transit':
      return { label: 'In Transit', color: 'info' };
    case 'pending':
      return { label: 'Pending', color: 'warning' };
    case 'failed':
      return { label: 'Failed', color: 'error' };
    case 'canceled':
      return { label: 'Canceled', color: 'default' };
    default:
      return { label: status || 'Unknown', color: 'default' };
  }
}

function getPayPalStatusConfig(
  status: string,
  eventCode: string,
  label: string
): {
  label: string;
  color: 'success' | 'info' | 'warning' | 'error' | 'default';
} {
  if (eventCode === 'T1101' || status === 'V') {
    return { label: 'Reversed', color: 'default' };
  }
  if (status === 'S') {
    return { label: label || 'Completed by PayPal', color: 'success' };
  }
  if (status === 'P') {
    return { label: label || 'Processing', color: 'info' };
  }
  if (status === 'I') {
    return { label: label || 'Withdrawal Initiated', color: 'warning' };
  }
  if (status === 'D' || status === 'F') {
    return { label: label || 'Failed', color: 'error' };
  }
  return { label: label || 'Unknown', color: 'default' };
}

export function PayoutsManagementView({
  title = 'Stripe & PayPal Bank Transfers and Payouts',
  subtitle = 'Expand a payout to inspect linked client payments. PayPal cumulative FIFO allocations are clearly marked as inferred.',
  presentation = 'payouts',
}: {
  title?: string;
  subtitle?: string;
  presentation?: 'dashboard' | 'payouts';
}) {
  const isDashboard = presentation === 'dashboard';
  const [payouts, setPayouts] = useState<GroupedStripePayout[]>([]);
  const [paypalPayouts, setPaypalPayouts] = useState<GroupedPayPalPayout[]>([]);
  const [paypalDateGroups, setPaypalDateGroups] = useState<PayPalPayoutDateGroup[]>([]);
  const [summary, setSummary] = useState<PayoutSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [paypalStatusFilter, setPaypalStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [showIndividualWithdrawals, setShowIndividualWithdrawals] = useState(isDashboard);
  const { isSyncingPayments } = useLeads();
  const paymentSyncWasActive = useRef(false);

  const saveCache = useCallback(
    (payload: {
      data: GroupedStripePayout[];
      paypalData: GroupedPayPalPayout[];
      paypalDateGroups: PayPalPayoutDateGroup[];
      summary: PayoutSummary | null;
    }) => {
      try {
        sessionStorage.setItem(PAYOUTS_CACHE_KEY, JSON.stringify(payload));
      } catch {
        // Ignore quota errors
      }
    },
    []
  );

  const loadPayouts = useCallback(
    async (hasCached = false) => {
      if (!hasCached) {
        setIsLoading(true);
      }
      setErrorMsg(null);
      try {
        const res = await apiFetch('/api/stripe/payouts');
        const json: PayoutsApiResponse = await res.json();
        if (!res.ok) {
          throw new Error(json?.error || `HTTP ${res.status}`);
        }
        const rows = Array.isArray(json.data) ? json.data : [];
        const paypalRows = Array.isArray(json.paypalData) ? json.paypalData : [];
        const paypalGroups = Array.isArray(json.paypalDateGroups) ? json.paypalDateGroups : [];
        const sum = json.summary ?? null;
        setPayouts(rows);
        setPaypalPayouts(paypalRows);
        setPaypalDateGroups(paypalGroups);
        setSummary(sum);
        saveCache({
          data: rows,
          paypalData: paypalRows,
          paypalDateGroups: paypalGroups,
          summary: sum,
        });
        setIsLoading(false);

        if (json.needsSync) {
          setTimeout(() => {
            void apiFetch('/api/stripe/payouts?refresh=1')
              .then(r => (r.ok ? r.json() : null))
              .then((fresh: PayoutsApiResponse | null) => {
                if (!fresh || !Array.isArray(fresh.data)) return;
                setPayouts(fresh.data);
                const freshPaypal = Array.isArray(fresh.paypalData) ? fresh.paypalData : [];
                const freshPaypalGroups = Array.isArray(fresh.paypalDateGroups)
                  ? fresh.paypalDateGroups
                  : [];
                setPaypalPayouts(freshPaypal);
                setPaypalDateGroups(freshPaypalGroups);
                if (fresh.summary) setSummary(fresh.summary);
                saveCache({
                  data: fresh.data,
                  paypalData: freshPaypal,
                  paypalDateGroups: freshPaypalGroups,
                  summary: fresh.summary ?? sum,
                });
              })
              .catch(() => {
                // Silent background refresh
              });
          }, 1200);
        }
      } catch (err) {
        if (!hasCached) {
          setErrorMsg(err instanceof Error ? err.message : 'Failed to load Stripe payouts');
        }
        setIsLoading(false);
      }
    },
    [saveCache]
  );

  useEffect(() => {
    let hasCached = false;
    try {
      const raw = sessionStorage.getItem(PAYOUTS_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.data)) {
          setPayouts(parsed.data);
          setPaypalPayouts(Array.isArray(parsed.paypalData) ? parsed.paypalData : []);
          setPaypalDateGroups(
            Array.isArray(parsed.paypalDateGroups) ? parsed.paypalDateGroups : []
          );
          setSummary(parsed.summary ?? null);
          setIsLoading(false);
          hasCached = true;
        }
      }
    } catch {
      // Ignore bad cache
    }
    void loadPayouts(hasCached);
  }, [loadPayouts]);

  useEffect(() => {
    if (isSyncingPayments) {
      paymentSyncWasActive.current = true;
      return;
    }

    if (paymentSyncWasActive.current) {
      paymentSyncWasActive.current = false;
      void loadPayouts(true);
    }
  }, [isSyncingPayments, loadPayouts]);

  const toggleRow = useCallback((payoutId: string) => {
    setExpandedIds(prev => ({ ...prev, [payoutId]: !prev[payoutId] }));
  }, []);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredPayouts = useMemo(() => {
    return payouts.filter(po => {
      if (statusFilter !== 'all' && po.status.toLowerCase() !== statusFilter) {
        return false;
      }
      if (!normalizedQuery) return true;

      const payoutMatches =
        po.stripePayoutId.toLowerCase().includes(normalizedQuery) ||
        po.destinationLabel.toLowerCase().includes(normalizedQuery) ||
        po.arrivalDate.toLowerCase().includes(normalizedQuery) ||
        po.createdDate.toLowerCase().includes(normalizedQuery) ||
        po.amount.toFixed(2).includes(normalizedQuery) ||
        po.status.toLowerCase().includes(normalizedQuery);

      if (payoutMatches) return true;

      return po.payments.some(
        p =>
          p.clientName.toLowerCase().includes(normalizedQuery) ||
          p.email.toLowerCase().includes(normalizedQuery) ||
          p.leadId.toLowerCase().includes(normalizedQuery) ||
          p.invoiceNo.toLowerCase().includes(normalizedQuery) ||
          String(p.amountProcessed ?? '').includes(normalizedQuery) ||
          String(p.settlementNet ?? '').includes(normalizedQuery)
      );
    });
  }, [payouts, statusFilter, normalizedQuery]);

  const filteredPaypalDateGroups = useMemo(() => {
    if (!normalizedQuery) return paypalDateGroups;

    return paypalDateGroups.flatMap(group => {
      const matchesGroup = [
        group.date,
        group.label,
        ...group.withdrawals.flatMap(withdrawal => [
          withdrawal.transactionId,
          withdrawal.eventLabel,
          withdrawal.bankReferenceId,
          String(withdrawal.amount),
        ]),
      ]
        .join(' ')
        .toLowerCase()
        .includes(normalizedQuery);
      if (matchesGroup) return [group];

      const matchingPayments = group.payments.filter(payment =>
        [
          payment.clientName,
          payment.email,
          payment.leadId,
          payment.transactionId,
          payment.originalPaymentDate,
          String(payment.customerPaid ?? ''),
        ]
          .join(' ')
          .toLowerCase()
          .includes(normalizedQuery)
      );

      return matchingPayments.length > 0 ? [{ ...group, payments: matchingPayments }] : [];
    });
  }, [paypalDateGroups, normalizedQuery]);

  const filteredPaypalPayouts = useMemo(() => {
    return paypalPayouts.filter(po => {
      const status = po.status.toUpperCase();
      const isCompleted = status === 'S' && po.eventCode !== 'T1101';
      const isPending = status === 'I' || status === 'P';
      if (paypalStatusFilter === 'completed' && !isCompleted) return false;
      if (paypalStatusFilter === 'pending' && !isPending) return false;
      if (!normalizedQuery) return true;

      return [
        po.transactionId,
        po.eventLabel,
        po.bankReferenceId,
        po.transactionDate,
        po.amount.toFixed(2),
        po.statusLabel,
        ...po.payments.flatMap(payment => [
          payment.clientName,
          payment.email,
          payment.leadId,
          payment.invoiceNo,
          payment.gatewayTransactionId ?? '',
        ]),
      ]
        .join(' ')
        .toLowerCase()
        .includes(normalizedQuery);
    });
  }, [paypalPayouts, paypalStatusFilter, normalizedQuery]);

  const allExpanded =
    filteredPayouts.length > 0 && filteredPayouts.every(po => Boolean(expandedIds[po.stripePayoutId]));

  const toggleExpandAll = () => {
    if (allExpanded) {
      setExpandedIds({});
    } else {
      const next: Record<string, boolean> = {};
      filteredPayouts.forEach(po => {
        next[po.stripePayoutId] = true;
      });
      setExpandedIds(next);
    }
  };

  const allPaypalExpanded =
    filteredPaypalPayouts.length > 0 &&
    filteredPaypalPayouts.every(po => Boolean(expandedIds[`paypal:${po.transactionId}`]));
  const completedPaypalCount = paypalPayouts.filter(
    po => po.status.toUpperCase() === 'S' && po.eventCode !== 'T1101'
  ).length;
  const pendingPaypalCount = paypalPayouts.filter(
    po => ['I', 'P'].includes(po.status.toUpperCase())
  ).length;
  const togglePaypalExpandAll = () => {
    if (allPaypalExpanded) {
      setExpandedIds(prev => {
        const next = { ...prev };
        filteredPaypalPayouts.forEach(po => {
          delete next[`paypal:${po.transactionId}`];
        });
        return next;
      });
    } else {
      setExpandedIds(prev => {
        const next = { ...prev };
        filteredPaypalPayouts.forEach(po => {
          next[`paypal:${po.transactionId}`] = true;
        });
        return next;
      });
    }
  };

  const currency = summary?.primaryCurrency || payouts[0]?.currency || 'AUD';

  const statCards = [
    {
      label: isDashboard ? 'Total Paid Bank Transfers' : 'Stripe Paid Bank Transfers',
      value: isLoading ? null : formatMoney(summary?.totalPaidAmount ?? 0, currency, true),
      sub: `${payouts.filter(p => p.status === 'paid').length} completed payouts`,
      icon: 'ri-bank-line',
      color: 'success' as const,
    },
    {
      label: isDashboard ? 'Pending / In Transit Payouts' : 'Stripe Pending / In Transit Payouts',
      value: isLoading ? null : formatMoney(summary?.totalPendingAmount ?? 0, currency, true),
      sub:
        summary && summary.unsettledCount > 0
          ? `${summary.unsettledCount} charges (${formatMoney(summary.unsettledAmount, 'USD')}) awaiting next payout`
          : 'All Stripe charges settled',
      icon: 'ri-time-line',
      color: 'warning' as const,
    },
    {
      label: 'Grouped Stripe Payouts',
      value: isLoading ? null : String(summary?.totalPayouts ?? payouts.length),
      sub: 'Combined transfers from Stripe account',
      icon: 'ri-stack-line',
      color: 'primary' as const,
    },
    {
      label: 'Clients Payments Settled',
      value: isLoading ? null : String(summary?.totalLinkedPayments ?? 0),
      sub: 'Individual payments included in payouts',
      icon: 'ri-group-line',
      color: 'info' as const,
    },
  ];

  return (
    <Box
      sx={{
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        paddingBottom: '20px',
      }}
    >
      <Grid container spacing={3}>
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
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                  <StripeIcon size={28} />
                  {!isDashboard && <PayPalIcon size={28} />}
                </Box>
                <Typography variant="h5" fontWeight={600} color="text.primary">
                  {title}
                </Typography>
              </Box>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                {subtitle}
              </Typography>
            </Box>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
              <Button
                component={Link}
                href="/payment-details"
                variant="outlined"
                color="secondary"
                size="small"
                startIcon={<i className="ri-table-alt-line" />}
              >
                {isDashboard ? 'All Payment Data' : 'All Payment Details'}
              </Button>
            </Box>
          </Box>
        </Grid>

        {statCards.map(card => (
          <Grid size={{ xs: 12, sm: 6, lg: 3 }} key={card.label}>
            <Card sx={{ height: '100%' }}>
              <CardContent
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 2,
                  padding: '16px 20px !important',
                }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="body2" color="text.secondary" noWrap>
                    {card.label}
                  </Typography>
                  {card.value === null ? (
                    <Skeleton variant="rounded" width={120} height={28} sx={{ my: 0.75 }} />
                  ) : (
                    <Typography variant="h5" fontWeight={600} color="text.primary" sx={{ my: 0.5 }}>
                      {card.value}
                    </Typography>
                  )}
                  <Typography variant="caption" color="text.secondary">
                    {card.sub}
                  </Typography>
                </Box>

                <Box
                  sx={{
                    width: 44,
                    height: 44,
                    borderRadius: '10px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    bgcolor: `var(--mui-palette-${card.color}-lightOpacity)`,
                    color: `var(--mui-palette-${card.color}-main)`,
                    fontSize: '1.375rem',
                  }}
                >
                  <i className={card.icon} />
                </Box>
              </CardContent>
            </Card>
          </Grid>
        ))}

        {errorMsg && (
          <Grid size={{ xs: 12 }}>
            <Alert severity="error">{errorMsg}</Alert>
          </Grid>
        )}

        <Grid size={{ xs: 12 }}>
          <Card sx={{ overflow: 'hidden' }}>
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 2,
                padding: '12px 20px',
                borderBottom: '1px solid var(--mui-palette-divider)',
              }}
            >
              <Tabs
                value={statusFilter}
                onChange={(_, val) => setStatusFilter(val)}
                sx={{ minHeight: '36px', '& .MuiTab-root': { minHeight: '36px', py: 0.5 } }}
              >
                <Tab label={`All (${payouts.length})`} value="all" />
                <Tab
                  label={`Paid (${payouts.filter(p => p.status === 'paid').length})`}
                  value="paid"
                />
                <Tab
                  label={`Pending (${payouts.filter(p => p.status === 'pending' || p.status === 'in_transit').length})`}
                  value="pending"
                />
              </Tabs>

              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
                <TextField
                  size="small"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Search payout ID, client name, email, date..."
                  sx={{ minWidth: { xs: '220px', sm: '300px' } }}
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <i className="ri-search-line" />
                        </InputAdornment>
                      ),
                      endAdornment: searchQuery ? (
                        <InputAdornment position="end">
                          <IconButton size="small" onClick={() => setSearchQuery('')}>
                            <i className="ri-close-line" />
                          </IconButton>
                        </InputAdornment>
                      ) : undefined,
                    },
                  }}
                />
                <Button
                  size="small"
                  variant="outlined"
                  color="secondary"
                  onClick={toggleExpandAll}
                  disabled={filteredPayouts.length === 0}
                  startIcon={<i className={allExpanded ? 'ri-contract-up-down-line' : 'ri-expand-up-down-line'} />}
                >
                  {allExpanded ? 'Collapse All' : 'Expand All'}
                </Button>
              </Box>
            </Box>

            <Box sx={{ overflowX: 'auto' }}>
              <table className="materio-table" style={{ width: '100%', minWidth: '860px' }}>
                <thead>
                  <tr>
                    <th style={{ width: '48px' }} />
                    <th>Stripe Bank Transfer</th>
                    <th>Payout Date</th>
                    <th>Clients Included</th>
                    <th>Total Payout Amount</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading && payouts.length === 0 ? (
                    [0, 1, 2].map(idx => (
                      <tr key={idx}>
                        <td colSpan={6} style={{ padding: '14px 20px' }}>
                          <Skeleton variant="rounded" height={34} />
                        </td>
                      </tr>
                    ))
                  ) : filteredPayouts.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: '36px 20px' }}>
                        <Typography variant="body2" color="text.secondary">
                          {normalizedQuery
                            ? `No Stripe payouts or client transactions matching "${searchQuery}".`
                            : 'No Stripe payouts found in this account yet.'}
                        </Typography>
                      </td>
                    </tr>
                  ) : (
                    filteredPayouts.map(po => {
                      const isOpen =
                        Boolean(expandedIds[po.stripePayoutId]) ||
                        (Boolean(normalizedQuery) &&
                          po.payments.some(
                            p =>
                              p.clientName.toLowerCase().includes(normalizedQuery) ||
                              p.email.toLowerCase().includes(normalizedQuery) ||
                              p.leadId.toLowerCase().includes(normalizedQuery)
                          ));
                      const statusCfg = getStatusConfig(po.status);

                      const visibleClients = normalizedQuery
                        ? po.payments.filter(
                            p =>
                              p.clientName.toLowerCase().includes(normalizedQuery) ||
                              p.email.toLowerCase().includes(normalizedQuery) ||
                              p.leadId.toLowerCase().includes(normalizedQuery) ||
                              p.invoiceNo.toLowerCase().includes(normalizedQuery) ||
                              po.stripePayoutId.toLowerCase().includes(normalizedQuery) ||
                              po.arrivalDate.toLowerCase().includes(normalizedQuery)
                          )
                        : po.payments;

                      const uniqueNames = Array.from(
                        new Set(po.payments.map(p => p.clientName).filter(Boolean))
                      );
                      const previewNames =
                        uniqueNames.length > 3
                          ? `${uniqueNames.slice(0, 3).join(', ')} +${uniqueNames.length - 3} more`
                          : uniqueNames.join(', ');

                      return (
                        <React.Fragment key={po.stripePayoutId}>
                          <tr
                            onClick={() => toggleRow(po.stripePayoutId)}
                            style={{
                              cursor: 'pointer',
                              backgroundColor: isOpen
                                ? 'var(--mui-palette-action-selected)'
                                : undefined,
                            }}
                          >
                            <td style={{ width: '48px', paddingRight: 0 }}>
                              <Tooltip title={isOpen ? 'Hide client payments' : 'Show client payments'} arrow>
                                <IconButton
                                  size="small"
                                  aria-label="Toggle payout breakdown"
                                  onClick={e => {
                                    e.stopPropagation();
                                    toggleRow(po.stripePayoutId);
                                  }}
                                >
                                  <i
                                    className="ri-arrow-right-s-line"
                                    style={{
                                      fontSize: '1.25rem',
                                      transform: isOpen ? 'rotate(90deg)' : 'rotate(0deg)',
                                      transition: 'transform 180ms ease',
                                    }}
                                  />
                                </IconButton>
                              </Tooltip>
                            </td>

                            <td>
                              <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                                <Typography variant="body2" fontWeight={600} color="text.primary">
                                  {po.stripePayoutId}
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                  {po.destinationLabel}
                                </Typography>
                              </Box>
                            </td>

                            <td>
                              <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                                <Typography variant="body2" fontWeight={500} color="text.primary">
                                  {po.arrivalDate || '—'}
                                </Typography>
                                {po.createdDate && (
                                  <Typography variant="caption" color="text.secondary">
                                    Scheduled: {po.createdDate}
                                  </Typography>
                                )}
                              </Box>
                            </td>

                            <td style={{ maxWidth: '340px' }}>
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                                <Chip
                                  size="small"
                                  color="primary"
                                  variant="tonal"
                                  label={`${po.transactionCount} Payments`}
                                />
                                {previewNames && (
                                  <Typography
                                    variant="caption"
                                    color="text.secondary"
                                    sx={{
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                      whiteSpace: 'nowrap',
                                      maxWidth: '210px',
                                    }}
                                  >
                                    {previewNames}
                                  </Typography>
                                )}
                              </Box>
                            </td>

                            <td>
                              <Typography variant="body1" fontWeight={700} color="text.primary">
                                {formatMoney(po.amount, po.currency, true)}
                              </Typography>
                            </td>

                            <td>
                              <Chip
                                size="small"
                                label={statusCfg.label}
                                color={statusCfg.color}
                                variant="tonal"
                              />
                            </td>
                          </tr>

                          <tr>
                            <td
                              colSpan={6}
                              style={{
                                padding: 0,
                                blockSize: 'auto',
                                height: 'auto',
                                borderBlockEnd: isOpen
                                  ? '1px solid var(--mui-palette-divider)'
                                  : 'none',
                              }}
                            >
                              <Collapse in={isOpen} timeout={220} unmountOnExit>
                                <Box
                                  sx={{
                                    padding: '12px 24px 18px 56px',
                                    backgroundColor: 'var(--mui-palette-action-hover)',
                                    borderTop: '1px dashed var(--mui-palette-divider)',
                                  }}
                                >
                                  <Box
                                    sx={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'space-between',
                                      flexWrap: 'wrap',
                                      gap: 1,
                                      mb: 1.5,
                                    }}
                                  >
                                    <Typography variant="subtitle2" fontWeight={600} color="text.primary">
                                      Client Payments Included in {po.stripePayoutId} ({visibleClients.length}
                                      {visibleClients.length !== po.payments.length
                                        ? ` of ${po.payments.length}`
                                        : ''}
                                      )
                                    </Typography>
                                    <Typography variant="caption" color="text.secondary">
                                      Bank Transfer Date: {po.arrivalDate} • Sum of Net Amounts:{' '}
                                      <strong>{formatMoney(po.summary.totalNet, po.currency, true)}</strong>
                                    </Typography>
                                  </Box>

                                  <Box
                                    sx={{
                                      backgroundColor: 'var(--mui-palette-background-paper)',
                                      borderRadius: '8px',
                                      border: '1px solid var(--mui-palette-divider)',
                                      overflowX: 'auto',
                                    }}
                                  >
                                    {visibleClients.length === 0 ? (
                                      <Box sx={{ p: 2 }}>
                                        <Typography variant="body2" color="text.secondary">
                                          No linked client transactions found for this payout.
                                        </Typography>
                                      </Box>
                                    ) : (
                                      <table
                                        className="materio-table"
                                        style={{ width: '100%', minWidth: '780px' }}
                                      >
                                        <thead>
                                          <tr>
                                            <th style={{ width: '56px' }}>Sl No</th>
                                            <th>Lead ID</th>
                                            <th>Client Name</th>
                                            <th>Country</th>
                                            <th>Payment Date</th>
                                            <th>Processed (Settlement)</th>
                                            <th>Stripe Fee</th>
                                            <th>Net in Payout</th>
                                            <th>Invoice No</th>
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {visibleClients.map((item, idx) => {
                                            const { label: countryLabel } = resolveCountryDisplay(
                                              item.country
                                            );
                                            return (
                                              <tr key={item.id}>
                                                <td>{idx + 1}</td>
                                                <td>{item.leadId || '—'}</td>
                                                <td>
                                                  <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                                                    <Typography
                                                      variant="body2"
                                                      fontWeight={500}
                                                      color="text.primary"
                                                    >
                                                      {item.clientName || 'Stripe Client'}
                                                    </Typography>
                                                    {item.email && (
                                                      <Typography variant="caption" color="text.secondary">
                                                        {item.email}
                                                      </Typography>
                                                    )}
                                                  </Box>
                                                </td>
                                                <td>
                                                  {countryLabel ? (
                                                    <Box
                                                      sx={{
                                                        display: 'inline-flex',
                                                        alignItems: 'center',
                                                        gap: '8px',
                                                      }}
                                                    >
                                                      <CircularCountryFlag
                                                        country={item.country}
                                                        size={18}
                                                      />
                                                      <span>{countryLabel}</span>
                                                    </Box>
                                                  ) : (
                                                    '—'
                                                  )}
                                                </td>
                                                <td>{item.receivedDate || '—'}</td>
                                                <td>
                                                  {formatMoney(
                                                    item.settlementGross ?? item.amountProcessed,
                                                    item.settlementCurrency || item.paymentCurrency
                                                  )}
                                                </td>
                                                <td style={{ color: 'var(--mui-palette-error-main)' }}>
                                                  {item.settlementFee !== null
                                                    ? `-${formatMoney(item.settlementFee, item.settlementCurrency)}`
                                                    : '—'}
                                                </td>
                                                <td>
                                                  <Typography
                                                    variant="body2"
                                                    fontWeight={600}
                                                    color="success.main"
                                                  >
                                                    {formatMoney(
                                                      item.settlementNet,
                                                      item.settlementCurrency,
                                                      true
                                                    )}
                                                  </Typography>
                                                </td>
                                                <td>{item.invoiceNo || '—'}</td>
                                              </tr>
                                            );
                                          })}
                                        </tbody>
                                      </table>
                                    )}
                                  </Box>
                                </Box>
                              </Collapse>
                            </td>
                          </tr>
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </Box>
          </Card>
        </Grid>
        {!isDashboard && (
        <Grid size={{ xs: 12 }}>
          <Card sx={{ overflow: 'hidden' }}>
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 2,
                padding: '16px 20px',
                borderBottom: '1px solid var(--mui-palette-divider)',
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
                <PayPalIcon size={26} />
                <Box>
                  <Typography variant="h6" fontWeight={600} color="text.primary">
                    PayPal Payouts by Date
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {paypalDateGroups.length} payout and payment dates
                  </Typography>
                </Box>
              </Box>
              <Button
                size="small"
                variant="outlined"
                onClick={() => setShowIndividualWithdrawals(value => !value)}
              >
                {showIndividualWithdrawals
                  ? 'Hide individual withdrawals'
                  : 'Show individual withdrawals'}
              </Button>
            </Box>
            <Alert severity="info" sx={{ mx: 2, mt: 2 }}>
              Customer transactions are grouped by their PayPal-reported payment date and
              allocations by completed withdrawal date. Gross and fees are apportioned to the net
              allocated on each date. FIFO matches are inferred; PayPal completion does not confirm
              a bank posting.
            </Alert>
            <Box sx={{ p: 2 }}>
              {isLoading && paypalDateGroups.length === 0 ? (
                [0, 1].map(index => (
                  <Skeleton key={index} variant="rounded" height={150} sx={{ mb: 2 }} />
                ))
              ) : filteredPaypalDateGroups.length === 0 ? (
                <Typography variant="body2" color="text.secondary" sx={{ py: 3, textAlign: 'center' }}>
                  {normalizedQuery
                    ? `No PayPal payout-date details match "${searchQuery}".`
                    : 'No PayPal withdrawals or customer transactions are available.'}
                </Typography>
              ) : (
                filteredPaypalDateGroups.map(group => (
                  <Card
                    key={group.date}
                    variant="outlined"
                    sx={{ mb: 2, overflow: 'hidden', '&:last-child': { mb: 0 } }}
                  >
                    <Box
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 1,
                        px: 2,
                        py: 1.5,
                        borderBottom: '1px solid var(--mui-palette-divider)',
                      }}
                    >
                      <Box>
                        <Typography variant="subtitle1" fontWeight={700}>
                          {group.withdrawalCount > 0
                            ? `PayPal payout date: ${group.label}`
                            : `PayPal payment date: ${group.label}`}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {group.paymentCount} allocated customer transactions
                          {group.pendingPaymentCount > 0
                            ? ` · ${group.pendingPaymentCount} with a pending balance`
                            : ''}
                        </Typography>
                      </Box>
                      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                        <Chip
                          size="small"
                          color="success"
                          variant="tonal"
                          label={`${group.withdrawalCount} completed withdrawals`}
                        />
                        {group.pendingPaymentCount > 0 && (
                          <Chip
                            size="small"
                            color="warning"
                            variant="tonal"
                            label={`${group.pendingPaymentCount} pending`}
                          />
                        )}
                      </Box>
                    </Box>
                    <Box
                      sx={{
                        display: 'grid',
                        gridTemplateColumns: {
                          xs: '1fr',
                          sm: 'repeat(2, minmax(0, 1fr))',
                          lg: 'repeat(4, minmax(0, 1fr))',
                        },
                        gap: 1.5,
                        p: 2,
                      }}
                    >
                      {[
                        {
                          label: 'Known customer gross allocated',
                          items: group.grossByCurrency,
                          color: 'text.primary',
                          unavailableCount: group.grossUnavailableCount,
                        },
                        {
                          label: 'Known PayPal fees allocated',
                          items: group.feesByCurrency,
                          color: 'error.main',
                          unavailableCount: group.feesUnavailableCount,
                        },
                        {
                          label: 'Net allocated to payouts',
                          items: group.netByCurrency,
                          color: 'success.main',
                          unavailableCount: 0,
                        },
                      ].map(metric => (
                        <Card key={metric.label} variant="outlined">
                          <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                            <Typography variant="caption" color="text.secondary">
                              {metric.label}
                            </Typography>
                            {metric.items.length > 0 ? (
                              metric.items.map(item => (
                                <Typography
                                  key={`${metric.label}-${item.currency}`}
                                  variant="body1"
                                  fontWeight={700}
                                  color={metric.color}
                                >
                                  {formatMoney(item.amount, item.currency, true)}
                                </Typography>
                              ))
                            ) : (
                              <Typography variant="body1" fontWeight={700} color="text.secondary">
                                {metric.unavailableCount > 0 ? 'Unavailable' : '—'}
                              </Typography>
                            )}
                            {metric.unavailableCount > 0 && (
                              <Typography variant="caption" color="text.secondary">
                                {metric.unavailableCount} allocation
                                {metric.unavailableCount === 1 ? '' : 's'} lack comparable data
                              </Typography>
                            )}
                          </CardContent>
                        </Card>
                      ))}
                      <Card variant="outlined">
                        <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                          <Typography variant="caption" color="text.secondary">
                            PayPal-reported withdrawals
                          </Typography>
                          {group.withdrawalsByCurrency.length > 0 ? (
                            group.withdrawalsByCurrency.map(item => (
                              <Box key={item.currency}>
                                <Typography variant="body1" fontWeight={700}>
                                  {formatMoney(item.total, item.currency, true)}
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                  {item.withdrawalCount} withdrawal
                                  {item.withdrawalCount === 1 ? '' : 's'}
                                </Typography>
                                {item.unallocatedAmount > 0 && (
                                  <Typography variant="caption" color="warning.main" display="block">
                                    {formatMoney(item.unallocatedAmount, item.currency, true)} not
                                    linked to customer transactions
                                  </Typography>
                                )}
                              </Box>
                            ))
                          ) : (
                            <Typography variant="body1" fontWeight={700} color="text.secondary">
                              None reported
                            </Typography>
                          )}
                        </CardContent>
                      </Card>
                    </Box>
                    {group.withdrawals.length > 0 && (
                      <Box sx={{ px: 2, pb: 2 }}>
                        <Typography variant="caption" color="text.secondary" display="block" mb={0.75}>
                          PayPal-reported withdrawal details (not confirmed bank postings)
                        </Typography>
                        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                          {group.withdrawals.map(withdrawal => (
                            <Chip
                              key={withdrawal.transactionId}
                              size="small"
                              variant="outlined"
                              label={`${withdrawal.eventLabel} · ${withdrawal.transactionId} · ${formatMoney(withdrawal.amount, withdrawal.currency, true)}${withdrawal.bankReferenceId ? ` · Ref ${withdrawal.bankReferenceId}` : ''}`}
                            />
                          ))}
                        </Box>
                      </Box>
                    )}
                    <Box sx={{ overflowX: 'auto', borderTop: '1px solid var(--mui-palette-divider)' }}>
                      <table
                        className="materio-table"
                        style={{ width: '100%', minWidth: '1320px' }}
                      >
                        <thead>
                          <tr>
                            <th style={{ width: '56px' }}>S.No.</th>
                            <th>Customer</th>
                            <th>PayPal transaction ID</th>
                            <th>Customer paid</th>
                            <th>Gross allocated</th>
                            <th>Fee allocated</th>
                            <th>PayPal status</th>
                            <th>Related withdrawal ID</th>
                            <th>Withdrawal status</th>
                            <th>Net allocated</th>
                            <th>Net pending</th>
                            <th>Match method</th>
                          </tr>
                        </thead>
                        <tbody>
                          {group.payments.length === 0 ? (
                            <tr>
                              <td colSpan={12} style={{ textAlign: 'center', padding: '24px' }}>
                                <Typography variant="body2" color="text.secondary">
                                  No customer transactions are linked to this payout date.
                                </Typography>
                              </td>
                            </tr>
                          ) : (
                            group.payments.map((payment, index) => {
                              const methodLabel =
                                payment.matchingMethod === 'direct_reference'
                                  ? 'Direct reference'
                                  : payment.matchingMethod === 'cumulative_fifo'
                                    ? 'Inferred FIFO'
                                    : payment.matchingMethod === 'mixed'
                                      ? 'Mixed'
                                      : 'Not allocated';
                              const hasAllocation = payment.allocatedNetAmount > 0;
                              return (
                                <tr key={`${group.date}-${payment.id}-${index}`}>
                                  <td>{index + 1}</td>
                                  <td>
                                    <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                                      <Typography variant="body2" fontWeight={500}>
                                        {payment.clientName || 'PayPal customer'}
                                      </Typography>
                                      {payment.email && (
                                        <Typography variant="caption" color="text.secondary">
                                          {payment.email}
                                        </Typography>
                                      )}
                                    </Box>
                                  </td>
                                  <td>
                                    <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                                      <Typography variant="body2">
                                        {payment.transactionId || '—'}
                                      </Typography>
                                      <Typography variant="caption" color="text.secondary">
                                        Original payment date: {payment.originalPaymentDate || '—'}
                                      </Typography>
                                    </Box>
                                  </td>
                                  <td>
                                    {formatMoney(
                                      payment.customerPaid,
                                      payment.customerPaidCurrency,
                                      true
                                    )}
                                  </td>
                                  <td>
                                    {payment.grossAllocatedAmount !== null
                                      ? formatMoney(
                                          payment.grossAllocatedAmount,
                                          payment.grossCurrency,
                                          true
                                        )
                                      : '—'}
                                  </td>
                                  <td style={{ color: 'var(--mui-palette-error-main)' }}>
                                    {payment.feeAllocatedAmount !== null
                                      ? `-${formatMoney(payment.feeAllocatedAmount, payment.feeCurrency, true)}`
                                      : '—'}
                                  </td>
                                  <td>
                                    <Chip
                                      size="small"
                                      color="success"
                                      variant="tonal"
                                      label={payment.paypalStatus}
                                    />
                                  </td>
                                  <td>{payment.relatedWithdrawalIds.join(', ') || '—'}</td>
                                  <td>
                                    <Chip
                                      size="small"
                                      color={
                                        payment.pendingNetAmount > 0
                                          ? 'warning'
                                          : hasAllocation
                                            ? 'success'
                                            : 'warning'
                                      }
                                      variant="tonal"
                                      label={payment.withdrawalStatus}
                                    />
                                  </td>
                                  <td>
                                    {hasAllocation
                                      ? formatMoney(
                                          payment.allocatedNetAmount,
                                          payment.netCurrency,
                                          true
                                        )
                                      : '—'}
                                  </td>
                                  <td>
                                    {payment.pendingNetAmount > 0
                                      ? formatMoney(
                                          payment.pendingNetAmount,
                                          payment.netCurrency,
                                          true
                                        )
                                      : '—'}
                                  </td>
                                  <td>
                                    <Chip
                                      size="small"
                                      color={
                                        payment.matchingMethod === 'direct_reference'
                                          ? 'success'
                                          : payment.matchingMethod
                                            ? 'warning'
                                            : 'default'
                                      }
                                      variant="tonal"
                                      label={methodLabel}
                                    />
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </Box>
                  </Card>
                ))
              )}
            </Box>
          </Card>
        </Grid>
        )}
        <Collapse in={showIndividualWithdrawals} sx={{ width: '100%' }}>
          <Grid size={{ xs: 12 }}>
          <Card sx={{ overflow: 'hidden' }}>
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 2,
                padding: '16px 20px',
                borderBottom: '1px solid var(--mui-palette-divider)',
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
                <PayPalIcon size={26} />
                <Box>
                  <Typography variant="h6" fontWeight={600} color="text.primary">
                    PayPal Bank Withdrawals
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {paypalPayouts.length} PayPal withdrawal records
                  </Typography>
                </Box>
              </Box>
            </Box>
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 2,
                padding: '12px 20px',
                borderBottom: '1px solid var(--mui-palette-divider)',
              }}
            >
              <Tabs
                value={paypalStatusFilter}
                onChange={(_, value) => setPaypalStatusFilter(value)}
                sx={{ minHeight: '36px', '& .MuiTab-root': { minHeight: '36px', py: 0.5 } }}
              >
                <Tab label={`All (${paypalPayouts.length})`} value="all" />
                <Tab label={`Completed (${completedPaypalCount})`} value="completed" />
                <Tab label={`Pending (${pendingPaypalCount})`} value="pending" />
              </Tabs>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
                <TextField
                  size="small"
                  value={searchQuery}
                  onChange={event => setSearchQuery(event.target.value)}
                  placeholder="Search PayPal withdrawal, client, email, date..."
                  sx={{ minWidth: { xs: '220px', sm: '300px' } }}
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <i className="ri-search-line" />
                        </InputAdornment>
                      ),
                      endAdornment: searchQuery ? (
                        <InputAdornment position="end">
                          <IconButton size="small" onClick={() => setSearchQuery('')}>
                            <i className="ri-close-line" />
                          </IconButton>
                        </InputAdornment>
                      ) : undefined,
                    },
                  }}
                />
                <Button
                  size="small"
                  variant="outlined"
                  color="secondary"
                  onClick={togglePaypalExpandAll}
                  disabled={filteredPaypalPayouts.length === 0}
                  startIcon={
                    <i
                      className={
                        allPaypalExpanded ? 'ri-contract-up-down-line' : 'ri-expand-up-down-line'
                      }
                    />
                  }
                >
                  {allPaypalExpanded ? 'Collapse All' : 'Expand All'}
                </Button>
              </Box>
            </Box>
            <Alert severity="info" sx={{ mx: 2, mt: 2 }}>
              PayPal statuses are provider-reported and do not confirm a bank posting. Exact
              transaction references are marked direct; cumulative FIFO payment allocations are
              inferred estimates.
            </Alert>
            <Box sx={{ overflowX: 'auto', mt: 1 }}>
              <table className="materio-table" style={{ width: '100%', minWidth: '900px' }}>
                <thead>
                  <tr>
                    <th style={{ width: '48px' }} />
                    <th>PayPal Withdrawal</th>
                    <th>Transaction Date</th>
                    <th>Clients Included</th>
                    <th>Withdrawal Amount</th>
                    <th>PayPal Status</th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading && paypalPayouts.length === 0 ? (
                    [0, 1, 2].map(idx => (
                      <tr key={idx}>
                        <td colSpan={6} style={{ padding: '14px 20px' }}>
                          <Skeleton variant="rounded" height={34} />
                        </td>
                      </tr>
                    ))
                  ) : filteredPaypalPayouts.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: '36px 20px' }}>
                        <Typography variant="body2" color="text.secondary">
                          {normalizedQuery
                            ? `No PayPal withdrawals or client transactions matching "${searchQuery}".`
                            : 'No PayPal bank withdrawals found in this account yet.'}
                        </Typography>
                      </td>
                    </tr>
                  ) : (
                    filteredPaypalPayouts.map(po => {
                      const rowKey = `paypal:${po.transactionId}`;
                      const isOpen =
                        Boolean(expandedIds[rowKey]) ||
                        (Boolean(normalizedQuery) &&
                          po.payments.some(
                            payment =>
                              payment.clientName.toLowerCase().includes(normalizedQuery) ||
                              payment.email.toLowerCase().includes(normalizedQuery) ||
                              payment.leadId.toLowerCase().includes(normalizedQuery)
                          ));
                      const statusCfg = getPayPalStatusConfig(
                        po.status,
                        po.eventCode,
                        po.statusLabel
                      );
                      const matchingLabel =
                        po.matchingMethod === 'direct_reference'
                          ? 'Direct reference'
                          : po.matchingMethod === 'cumulative_fifo'
                            ? 'Inferred FIFO'
                            : po.matchingMethod === 'mixed'
                              ? 'Mixed'
                              : 'Not reconciled';
                      const visiblePayments = normalizedQuery
                        ? po.payments.filter(
                            payment =>
                              payment.clientName.toLowerCase().includes(normalizedQuery) ||
                              payment.email.toLowerCase().includes(normalizedQuery) ||
                              payment.leadId.toLowerCase().includes(normalizedQuery) ||
                              payment.invoiceNo.toLowerCase().includes(normalizedQuery) ||
                              (payment.gatewayTransactionId ?? '')
                                .toLowerCase()
                                .includes(normalizedQuery)
                          )
                        : po.payments;
                      const uniqueNames = Array.from(
                        new Set(po.payments.map(payment => payment.clientName).filter(Boolean))
                      );
                      const previewNames =
                        uniqueNames.length > 3
                          ? `${uniqueNames.slice(0, 3).join(', ')} +${uniqueNames.length - 3} more`
                          : uniqueNames.join(', ');

                      return (
                        <React.Fragment key={rowKey}>
                          <tr
                            onClick={() => toggleRow(rowKey)}
                            style={{
                              cursor: 'pointer',
                              backgroundColor: isOpen
                                ? 'var(--mui-palette-action-selected)'
                                : undefined,
                            }}
                          >
                            <td style={{ width: '48px', paddingRight: 0 }}>
                              <Tooltip
                                title={isOpen ? 'Hide client payments' : 'Show client payments'}
                                arrow
                              >
                                <IconButton
                                  size="small"
                                  aria-label="Toggle PayPal payout breakdown"
                                  onClick={event => {
                                    event.stopPropagation();
                                    toggleRow(rowKey);
                                  }}
                                >
                                  <i
                                    className="ri-arrow-right-s-line"
                                    style={{
                                      fontSize: '1.25rem',
                                      transform: isOpen ? 'rotate(90deg)' : 'rotate(0deg)',
                                      transition: 'transform 180ms ease',
                                    }}
                                  />
                                </IconButton>
                              </Tooltip>
                            </td>
                            <td>
                              <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                                <Typography variant="body2" fontWeight={600} color="text.primary">
                                  {po.eventLabel}
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                  Transaction: {po.transactionId}
                                </Typography>
                                {po.bankReferenceId && (
                                  <Typography variant="caption" color="text.secondary">
                                    Bank reference: {po.bankReferenceId}
                                  </Typography>
                                )}
                              </Box>
                            </td>
                            <td>{formatTransactionDate(po.transactionDate)}</td>
                            <td style={{ maxWidth: '340px' }}>
                              <Box
                                sx={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 1,
                                  flexWrap: 'wrap',
                                }}
                              >
                                <Chip
                                  size="small"
                                  color="primary"
                                  variant="tonal"
                                  label={`${po.transactionCount} Payments`}
                                />
                                {previewNames && (
                                  <Typography
                                    variant="caption"
                                    color="text.secondary"
                                    sx={{
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                      whiteSpace: 'nowrap',
                                      maxWidth: '210px',
                                    }}
                                  >
                                    {previewNames}
                                  </Typography>
                                )}
                              </Box>
                              {po.transactionCount > 0 && (
                                <Typography variant="caption" color="text.secondary">
                                  {matchingLabel}
                                </Typography>
                              )}
                            </td>
                            <td>
                              <Typography variant="body1" fontWeight={700} color="text.primary">
                                {formatMoney(po.amount, po.currency, true)}
                              </Typography>
                              {po.allocatedAmount > 0 && (
                                <Typography variant="caption" color="text.secondary">
                                  Allocated: {formatMoney(po.allocatedAmount, po.currency)}
                                </Typography>
                              )}
                            </td>
                            <td>
                              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                                <Chip
                                  size="small"
                                  label={statusCfg.label}
                                  color={statusCfg.color}
                                  variant="tonal"
                                  sx={{ alignSelf: 'flex-start' }}
                                />
                                {po.transactionCount > 0 && (
                                  <Chip
                                    size="small"
                                    label={
                                      po.matchingStatus === 'matched'
                                        ? 'Allocated'
                                        : po.matchingStatus === 'partial'
                                          ? 'Partially allocated'
                                          : 'Unallocated'
                                    }
                                    color={po.matchingStatus === 'matched' ? 'success' : 'warning'}
                                    variant="tonal"
                                    sx={{ alignSelf: 'flex-start' }}
                                  />
                                )}
                              </Box>
                            </td>
                          </tr>
                          <tr>
                            <td
                              colSpan={6}
                              style={{
                                padding: 0,
                                blockSize: 'auto',
                                height: 'auto',
                                borderBlockEnd: isOpen
                                  ? '1px solid var(--mui-palette-divider)'
                                  : 'none',
                              }}
                            >
                              <Collapse in={isOpen} timeout={220} unmountOnExit>
                                <Box
                                  sx={{
                                    padding: '12px 24px 18px 56px',
                                    backgroundColor: 'var(--mui-palette-action-hover)',
                                    borderTop: '1px dashed var(--mui-palette-divider)',
                                  }}
                                >
                                  <Box
                                    sx={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'space-between',
                                      flexWrap: 'wrap',
                                      gap: 1,
                                      mb: 1.5,
                                    }}
                                  >
                                    <Typography variant="subtitle2" fontWeight={600}>
                                      Payments allocated to {po.transactionId} (
                                      {visiblePayments.length}
                                      {visiblePayments.length !== po.payments.length
                                        ? ` of ${po.payments.length}`
                                        : ''}
                                      )
                                    </Typography>
                                    <Typography variant="caption" color="text.secondary">
                                      Provider-reported status: {statusCfg.label} • Remaining
                                      unallocated: {formatMoney(po.unallocatedAmount, po.currency)}
                                    </Typography>
                                  </Box>
                                  <Box
                                    sx={{
                                      backgroundColor: 'var(--mui-palette-background-paper)',
                                      borderRadius: '8px',
                                      border: '1px solid var(--mui-palette-divider)',
                                      overflowX: 'auto',
                                    }}
                                  >
                                    {visiblePayments.length === 0 ? (
                                      <Box sx={{ p: 2 }}>
                                        <Typography variant="body2" color="text.secondary">
                                          No payment allocations are available for this withdrawal.
                                        </Typography>
                                      </Box>
                                    ) : (
                                      <table
                                        className="materio-table"
                                        style={{ width: '100%', minWidth: '1100px' }}
                                      >
                                        <thead>
                                          <tr>
                                            <th style={{ width: '56px' }}>Sl No</th>
                                            <th>Lead ID</th>
                                            <th>Client Name</th>
                                            <th>Country</th>
                                            <th>Payment Date</th>
                                            <th>Payment Gross</th>
                                            <th>PayPal Fee</th>
                                            <th>Payment Net</th>
                                            <th>Allocated to Withdrawal</th>
                                            <th>Match Method</th>
                                            <th>Invoice No</th>
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {visiblePayments.map((item, idx) => {
                                            const { label: countryLabel } = resolveCountryDisplay(
                                              item.country
                                            );
                                            const methodLabel =
                                              item.matchingMethod === 'direct_reference'
                                                ? 'Direct reference'
                                                : 'Inferred FIFO';
                                            return (
                                              <tr key={`${po.transactionId}:${item.id}`}>
                                                <td>{idx + 1}</td>
                                                <td>{item.leadId || '—'}</td>
                                                <td>
                                                  <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                                                    <Typography
                                                      variant="body2"
                                                      fontWeight={500}
                                                      color="text.primary"
                                                    >
                                                      {item.clientName || 'PayPal Client'}
                                                    </Typography>
                                                    {item.email && (
                                                      <Typography variant="caption" color="text.secondary">
                                                        {item.email}
                                                      </Typography>
                                                    )}
                                                  </Box>
                                                </td>
                                                <td>
                                                  {countryLabel ? (
                                                    <Box
                                                      sx={{
                                                        display: 'inline-flex',
                                                        alignItems: 'center',
                                                        gap: '8px',
                                                      }}
                                                    >
                                                      <CircularCountryFlag
                                                        country={item.country}
                                                        size={18}
                                                      />
                                                      <span>{countryLabel}</span>
                                                    </Box>
                                                  ) : (
                                                    '—'
                                                  )}
                                                </td>
                                                <td>{item.receivedDate || '—'}</td>
                                                <td>
                                                  {formatMoney(
                                                    item.settlementGross ?? item.amountProcessed,
                                                    item.settlementCurrency || item.paymentCurrency
                                                  )}
                                                </td>
                                                <td style={{ color: 'var(--mui-palette-error-main)' }}>
                                                  {item.settlementFee !== null
                                                    ? `-${formatMoney(item.settlementFee, item.settlementCurrency)}`
                                                    : '—'}
                                                </td>
                                                <td>
                                                  {formatMoney(
                                                    item.settlementNet ?? item.amountReceived,
                                                    item.settlementCurrency || item.paymentCurrency
                                                  )}
                                                </td>
                                                <td>
                                                  <Typography variant="body2" fontWeight={600}>
                                                    {formatMoney(item.allocatedAmount, po.currency, true)}
                                                  </Typography>
                                                </td>
                                                <td>
                                                  <Chip
                                                    size="small"
                                                    label={methodLabel}
                                                    color={
                                                      item.matchingMethod === 'direct_reference'
                                                        ? 'success'
                                                        : 'warning'
                                                    }
                                                    variant="tonal"
                                                  />
                                                </td>
                                                <td>{item.invoiceNo || '—'}</td>
                                              </tr>
                                            );
                                          })}
                                        </tbody>
                                      </table>
                                    )}
                                  </Box>
                                </Box>
                              </Collapse>
                            </td>
                          </tr>
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </Box>
          </Card>
          </Grid>
        </Collapse>
      </Grid>
    </Box>
  );
}
