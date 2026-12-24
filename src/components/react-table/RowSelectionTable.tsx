'use client';

import React, {
  Suspense,
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Alert,
  Box,
  Card,
  Chip,
  Collapse,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  Snackbar,
  SvgIcon,
  TablePagination,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
} from '@tanstack/react-table';
import { type TablePerson } from '@/data/tableData';
import { useLeads, type OptimisticTablePerson } from '@/context/LeadsContext';
import {
  CircularCountryFlag,
  PayPalIcon,
  resolveCountryDisplay,
  StripeIcon,
} from '@/components/icons/PaymentAndFlagIcons';
import { TableSkeleton } from './TableSkeleton';

const columnHelper = createColumnHelper<TablePerson>();

const DEFAULT_COLUMN_WIDTHS: Record<string, number> = {
  slNo: 76,
  leadId: 136,
  clientName: 215,
  email: 280,
  clientNameGateway: 230,
  emailGateway: 280,
  country: 190,
  address: 320,
  amountProcessed: 172,
  amountReceived: 168,
  settlementFee: 150,
  receivedDate: 196,
  scheduleDate: 200,
  reflectDate: 194,
  creditedAtBank: 190,
  transferDate: 155,
  serviceType: 205,
  invoiceNo: 160,
  invoiceDate: 165,
  paymentMethod: 156,
  gatewayTransactionId: 260,
};

const DEFAULT_COLUMN_ORDER = Object.keys(DEFAULT_COLUMN_WIDTHS);
const COLUMN_ORDER_STORAGE_KEY = 'materio-gst-column-order-v1';

function formatPaymentCurrency(amount: number | null | undefined, currency?: string) {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return '';
  }

  const code = String(currency || 'USD').toUpperCase();
  const locale = code === 'INR' ? 'en-IN' : code === 'AUD' ? 'en-AU' : 'en-US';

  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: code,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

function formatSettlementCurrency(amount: number | null | undefined, currency?: string) {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return '';
  }

  const code = String(currency || '').toUpperCase();
  if (code === 'INR') {
    return `₹${amount.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }

  const formatted = amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  if (code === 'AUD') return `A$${formatted}`;
  if (code && code !== 'USD') return `${formatted} ${code}`;
  return `$${formatted}`;
}

function payoutGroupId(person: Pick<TablePerson, 'stripePayoutId' | 'paypalPayoutId'>): string {
  if (person.paypalPayoutId) return `paypal:${person.paypalPayoutId}`;
  if (person.stripePayoutId) return `stripe:${person.stripePayoutId}`;
  return '';
}

const ROW_HEIGHT = 50;
const VIRTUAL_THRESHOLD = 60;
const VIRTUAL_OVERSCAN = 14;

function PayoutCreditedAtBank({
  person,
  count,
}: {
  person: OptimisticTablePerson;
  count: number;
}) {
  const formatted = formatSettlementCurrency(person.creditedAtBank, person.settlementCurrency);
  return (
    <div
      style={{
        display: 'inline-flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '2px',
        lineHeight: 1.15,
      }}
    >
      <span
        style={{
          fontSize: '0.8125rem',
          fontWeight: 700,
          color: 'var(--mui-palette-text-primary)',
        }}
      >
        {formatted}
        {person.settlementCurrency ? ` ${person.settlementCurrency}` : ''}
      </span>
      {count > 0 && (
        <Chip
          size="small"
          color="success"
          variant="tonal"
          label={`${count} ${count === 1 ? 'client' : 'clients'} • View`}
          sx={{ height: '18px', fontSize: '0.6875rem', cursor: 'pointer' }}
        />
      )}
    </div>
  );
}

function RowSelectionTableInner() {
  const {
    leads,
    isLoading,
    lastAddedMessage,
    lastAddedSeverity,
    clearLastAddedMessage,
    recentlyAddedKey,
    clearRecentlyAddedKey,
    searchOpen,
    setSearchOpen,
    paymentMethodFilter,
    setPaymentMethodFilter,
  } = useLeads();
  const [globalFilter, setGlobalFilter] = useState('');
  const [sorting, setSorting] = useState<SortingState>([]);
  const [tableHovered, setTableHovered] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [colWidths, setColWidths] = useState<Record<string, number>>(DEFAULT_COLUMN_WIDTHS);
  const [columnOrder, setColumnOrder] = useState<string[]>(DEFAULT_COLUMN_ORDER);
  const [orderHydrated, setOrderHydrated] = useState(false);
  const [draggedColId, setDraggedColId] = useState<string | null>(null);
  const [dragOverColId, setDragOverColId] = useState<string | null>(null);
  const [selectedPayoutId, setSelectedPayoutId] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const tableContainerRef = useRef<HTMLDivElement>(null);
  const bodyScrollRef = useRef<HTMLDivElement>(null);
  const headerTableRef = useRef<HTMLTableElement>(null);
  const bodyTableRef = useRef<HTMLTableElement>(null);
  const scrollAlphaRef = useRef(0);
  const horizAnimRef = useRef(0);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(COLUMN_ORDER_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const valid = parsed.filter(
            (id): id is string => typeof id === 'string' && DEFAULT_COLUMN_ORDER.includes(id)
          );
          const missing = DEFAULT_COLUMN_ORDER.filter(id => !valid.includes(id));
          const merged = [...valid, ...missing];
          if (merged.length === DEFAULT_COLUMN_ORDER.length) {
            setColumnOrder(merged);
          }
        }
      }
    } catch {
      // Ignore storage read errors
    } finally {
      setOrderHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!orderHydrated) return;
    try {
      localStorage.setItem(COLUMN_ORDER_STORAGE_KEY, JSON.stringify(columnOrder));
    } catch {
      // Ignore storage write errors
    }
  }, [columnOrder, orderHydrated]);

  const reorderColumns = useCallback((sourceId: string, targetId: string) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    setColumnOrder(prev => {
      const next = [...prev];
      const fromIndex = next.indexOf(sourceId);
      const toIndex = next.indexOf(targetId);
      if (fromIndex === -1 || toIndex === -1) return prev;
      next.splice(fromIndex, 1);
      next.splice(toIndex, 0, sourceId);
      return next;
    });
  }, []);

  const filteredLeads = useMemo(() => {
    if (paymentMethodFilter === 'all') return leads;
    return leads.filter(lead => lead.paymentMethod === paymentMethodFilter);
  }, [leads, paymentMethodFilter]);

  const totalTableWidth = useMemo(
    () => Object.values(colWidths).reduce((sum, w) => sum + w, 0),
    [colWidths]
  );

  const updateScrollButtons = useCallback(() => {
    const el = tableContainerRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 1);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
  }, []);

  const handleHorizontalScroll = useCallback(
    (direction: 'left' | 'right') => {
      const el = tableContainerRef.current;
      if (!el) return;
      if (horizAnimRef.current) cancelAnimationFrame(horizAnimRef.current);

      const startLeft = el.scrollLeft;
      const maxLeft = Math.max(0, el.scrollWidth - el.clientWidth);
      const delta = direction === 'left' ? -320 : 320;
      const targetLeft = Math.min(maxLeft, Math.max(0, startLeft + delta));
      const startTime = performance.now();
      const duration = 220;

      const step = (now: number) => {
        const progress = Math.min((now - startTime) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        el.scrollLeft = startLeft + (targetLeft - startLeft) * eased;
        updateScrollButtons();
        if (progress < 1) {
          horizAnimRef.current = requestAnimationFrame(step);
        } else {
          horizAnimRef.current = 0;
        }
      };

      horizAnimRef.current = requestAnimationFrame(step);
    },
    [updateScrollButtons]
  );

  useEffect(() => {
    return () => {
      if (horizAnimRef.current) cancelAnimationFrame(horizAnimRef.current);
    };
  }, []);

  useEffect(() => {
    const el = tableContainerRef.current;
    if (!el) return;
    updateScrollButtons();

    const observer = new ResizeObserver(() => {
      updateScrollButtons();
    });
    observer.observe(el);
    window.addEventListener('resize', updateScrollButtons);

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateScrollButtons);
    };
  }, [updateScrollButtons, filteredLeads.length, globalFilter, totalTableWidth]);

  useEffect(() => {
    const el = tableContainerRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null;
      const inHeader = Boolean(target?.closest('thead'));
      const rect = el.getBoundingClientRect();
      const nearBottomBar = e.clientY >= rect.bottom - 14;

      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 0) {
        e.preventDefault();
        el.scrollLeft += e.deltaX;
        updateScrollButtons();
        return;
      }

      if (e.shiftKey && Math.abs(e.deltaY) > 0) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
        updateScrollButtons();
        return;
      }

      if ((inHeader || nearBottomBar) && Math.abs(e.deltaY) > 0) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
        updateScrollButtons();
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheel);
    };
  }, [updateScrollButtons]);

  useEffect(() => {
    const el = tableContainerRef.current;
    if (!el) return;

    let rafId = 0;
    const startAlpha = scrollAlphaRef.current;
    const targetAlpha = tableHovered ? 0.22 : 0;
    const duration = tableHovered ? 220 : 260;
    const startTime = performance.now();

    const step = (now: number) => {
      const progress = Math.min((now - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const nextAlpha = startAlpha + (targetAlpha - startAlpha) * eased;
      scrollAlphaRef.current = nextAlpha;
      el.style.setProperty('--table-scroll-alpha', nextAlpha.toFixed(3));
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [tableHovered]);

  useEffect(() => {
    if (searchOpen) {
      const timer = setTimeout(() => {
        searchInputRef.current?.focus();
      }, 40);
      return () => clearTimeout(timer);
    } else {
      setGlobalFilter('');
    }
  }, [searchOpen]);

  const columns = useMemo(
    () => [
      columnHelper.display({
        id: 'slNo',
        header: 'Sl No',
        cell: ({ row, table }) => {
          const { pageIndex: currentPageIndex, pageSize: currentPageSize } =
            table.getState().pagination;
          return currentPageIndex * currentPageSize + row.index + 1;
        },
      }),
      columnHelper.accessor('leadId', {
        header: 'Lead ID',
        enableSorting: true,
        sortingFn: (rowA, rowB, columnId) =>
          String(rowA.getValue(columnId) ?? '').localeCompare(
            String(rowB.getValue(columnId) ?? ''),
            undefined,
            {
              numeric: true,
              sensitivity: 'base',
            }
          ),
        cell: info => info.getValue(),
      }),
      columnHelper.accessor('clientName', {
        header: 'Client Name',
        cell: info => info.getValue(),
      }),
      columnHelper.accessor('email', {
        header: 'Email',
        cell: info => info.getValue(),
      }),
      columnHelper.accessor('clientNameGateway', {
        header: 'Client Name (Gateway)',
        cell: info => info.getValue(),
      }),
      columnHelper.accessor('emailGateway', {
        header: 'Email (Gateway)',
        cell: info => info.getValue(),
      }),
      columnHelper.accessor('country', {
        header: 'Country (Gateway)',
        cell: info => {
          const country = info.getValue();
          if (!country) {
            return null;
          }

          const { label } = resolveCountryDisplay(country);
          return (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              <CircularCountryFlag country={country} size={22} />
              <span>{label}</span>
            </span>
          );
        },
      }),
      columnHelper.accessor('address', {
        header: 'Address (Gateway)',
        cell: info => info.getValue(),
      }),
      columnHelper.accessor('amountProcessed', {
        header: 'Amount Processed',
        cell: info => {
          const row = info.row.original;
          const settlementGross = row.settlementGross;
          return formatPaymentCurrency(
            settlementGross ?? info.getValue(),
            settlementGross !== null && settlementGross !== undefined
              ? row.settlementCurrency || row.paymentCurrency
              : row.paymentCurrency
          );
        },
      }),
      columnHelper.accessor('amountReceived', {
        header: 'Amount Received',
        cell: info => {
          const row = info.row.original;
          const settlementNet = row.settlementNet;
          return formatPaymentCurrency(
            settlementNet ?? info.getValue(),
            settlementNet !== null && settlementNet !== undefined
              ? row.settlementCurrency || row.paymentCurrency
              : row.paymentCurrency
          );
        },
      }),
      columnHelper.accessor('settlementFee', {
        header: 'Gateway Fee',
        cell: info => {
          const row = info.row.original;
          return formatPaymentCurrency(
            info.getValue(),
            row.settlementCurrency || row.paymentCurrency
          );
        },
      }),
      columnHelper.accessor('receivedDate', {
        header: 'Payment Received Date',
        cell: info => info.getValue(),
      }),
      columnHelper.accessor('scheduleDate', {
        header: 'Payment Schedule Date',
        cell: info => info.getValue(),
      }),
      columnHelper.accessor('reflectDate', {
        header: 'Payment Reflect Date',
        cell: info => info.getValue(),
      }),
      columnHelper.accessor('creditedAtBank', {
        header: 'Credited at Bank',
        cell: info => {
          const val = info.getValue();
          if (val === null || val === undefined || Number.isNaN(val)) {
            return '';
          }
          const orig = info.row.original;
          const formatted = formatSettlementCurrency(val, orig.settlementCurrency);
          const count = orig.payoutTransactionCount || 0;
          if (!orig.stripePayoutId && !orig.paypalPayoutId) {
            return formatted;
          }

          return <PayoutCreditedAtBank person={orig} count={count} />;
        },
      }),
      columnHelper.accessor('transferDate', {
        header: 'Transfer Date',
        cell: info => info.getValue(),
      }),
      columnHelper.accessor('serviceType', {
        header: 'Service Type',
        cell: info => info.getValue(),
      }),
      columnHelper.accessor('invoiceNo', {
        header: 'Invoice No',
        cell: info => info.getValue(),
      }),
      columnHelper.accessor('invoiceDate', {
        header: 'Invoice Date',
        cell: info => info.getValue(),
      }),
      columnHelper.accessor('paymentMethod', {
        header: 'Payment Method',
        cell: info => {
          const method = info.getValue();
          if (!method) {
            return null;
          }

          return (
            <div
              title={method}
              aria-label={method}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '100%',
              }}
            >
              {method === 'PayPal' ? <PayPalIcon size={24} /> : <StripeIcon size={24} />}
            </div>
          );
        },
      }),
      columnHelper.accessor('gatewayTransactionId', {
        header: 'Gateway Transaction ID',
        cell: info => {
          const transactionId = info.getValue();
          if (!transactionId) return '';

          return (
            <span
              title={transactionId}
              style={{
                display: 'block',
                fontSize: '0.875rem',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {transactionId}
            </span>
          );
        },
      }),
    ],
    []
  );

  const deferredGlobalFilter = useDeferredValue(globalFilter);

  const table = useReactTable({
    data: filteredLeads,
    columns,
    defaultColumn: {
      enableSorting: false,
    },
    state: {
      globalFilter: deferredGlobalFilter,
      columnOrder,
      sorting,
    },
    initialState: {
      pagination: {
        pageSize: 50,
      },
    },
    getRowId: row => {
      const person = row as OptimisticTablePerson;
      return person._uiKey
        ?? (person.payoutAllocationId !== null && person.payoutAllocationId !== undefined
          ? `payout-allocation-${person.payoutAllocationId}`
          : String(row.id));
    },
    onGlobalFilterChange: setGlobalFilter,
    onColumnOrderChange: setColumnOrder,
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    globalFilterFn: 'includesString',
    getColumnCanGlobalFilter: column => column.id !== 'slNo',
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  const pageIndex = table.getState().pagination.pageIndex;
  const pageSize = table.getState().pagination.pageSize;
  const pageRows = table.getRowModel().rows;
  const isVirtualized = pageRows.length > VIRTUAL_THRESHOLD;
  const [scrollWindow, setScrollWindow] = useState({ start: 0, end: 40 });
  const scrollRafRef = useRef(0);

  const updateScrollWindow = useCallback(() => {
    const el = bodyScrollRef.current;
    const total = pageRows.length;
    if (!el || total <= VIRTUAL_THRESHOLD) {
      setScrollWindow(prev => (prev.start === 0 && prev.end === total ? prev : { start: 0, end: total }));
      return;
    }
    const visibleCount = Math.max(12, Math.ceil((el.clientHeight || 720) / ROW_HEIGHT));
    const startIdx = Math.max(0, Math.floor(el.scrollTop / ROW_HEIGHT) - VIRTUAL_OVERSCAN);
    const endIdx = Math.min(total, startIdx + visibleCount + VIRTUAL_OVERSCAN * 2);
    setScrollWindow(prev => (prev.start === startIdx && prev.end === endIdx ? prev : { start: startIdx, end: endIdx }));
  }, [pageRows.length]);

  useEffect(() => {
    if (bodyScrollRef.current) {
      bodyScrollRef.current.scrollTop = 0;
    }
    updateScrollWindow();
  }, [pageIndex, pageSize, paymentMethodFilter, globalFilter, updateScrollWindow]);

  useEffect(() => {
    const el = bodyScrollRef.current;
    if (!el) return;
    updateScrollWindow();

    const onScroll = () => {
      if (scrollRafRef.current) return;
      scrollRafRef.current = requestAnimationFrame(() => {
        scrollRafRef.current = 0;
        updateScrollWindow();
      });
    };

    const observer = new ResizeObserver(updateScrollWindow);
    observer.observe(el);
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      observer.disconnect();
      el.removeEventListener('scroll', onScroll);
      if (scrollRafRef.current) {
        cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = 0;
      }
    };
  }, [updateScrollWindow]);

  const { mergedSpanByRowIdx, renderStartIdx, renderEndIdx } = useMemo(() => {
    const spans = pageRows.map((r, i) => {
      const pid = payoutGroupId(r.original);
      const canMerge = Boolean(pid && r.original.creditedAtBank !== null);
      if (!canMerge) {
        return { skip: false, span: 1 };
      }
      if (
        i > 0 &&
        payoutGroupId(pageRows[i - 1].original) === pid &&
        pageRows[i - 1].original.creditedAtBank !== null
      ) {
        return { skip: true, span: 0 };
      }
      let span = 1;
      while (
        i + span < pageRows.length &&
        payoutGroupId(pageRows[i + span].original) === pid &&
        pageRows[i + span].original.creditedAtBank !== null
      ) {
        span++;
      }
      return { skip: false, span };
    });

    if (!isVirtualized) {
      return {
        mergedSpanByRowIdx: spans,
        renderStartIdx: 0,
        renderEndIdx: pageRows.length,
      };
    }

    // Keep merged rowSpan groups atomic so top/bottom virtual spacers never slice across a group.
    let start = Math.max(0, Math.min(scrollWindow.start, pageRows.length));
    while (start > 0 && spans[start]?.skip) {
      start--;
    }

    let end = Math.max(start, Math.min(scrollWindow.end, pageRows.length));
    if (end > start && end < pageRows.length) {
      while (end < pageRows.length && spans[end]?.skip) {
        end++;
      }
    }

    return {
      mergedSpanByRowIdx: spans,
      renderStartIdx: start,
      renderEndIdx: end,
    };
  }, [pageRows, isVirtualized, scrollWindow.start, scrollWindow.end]);

  useEffect(() => {
    if (!recentlyAddedKey) return;
    setPaymentMethodFilter('all');
    setSorting([]);
    table.setPageIndex(0);
    bodyScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    tableContainerRef.current?.scrollTo({ left: 0, behavior: 'smooth' });

    const timer = setTimeout(() => {
      clearRecentlyAddedKey();
    }, 2400);
    return () => clearTimeout(timer);
  }, [recentlyAddedKey, clearRecentlyAddedKey, setPaymentMethodFilter, table]);

  useEffect(() => {
    table.setPageIndex(0);
  }, [paymentMethodFilter, table]);

  useLayoutEffect(() => {
    const bodyTable = bodyTableRef.current;
    const headerTable = headerTableRef.current;
    if (!bodyTable || !headerTable) return;

    const headerCells = Array.from(headerTable.querySelectorAll('thead th'));
    const bodyRows = Array.from(bodyTable.querySelectorAll('tbody tr'));
    if (headerCells.length === 0) return;

    const colIds = table.getVisibleLeafColumns().map(col => col.id);
    const nextWidths: Record<string, number> = { ...colWidths };
    let changed = false;

    colIds.forEach((colId, idx) => {
      let maxW = Math.max(DEFAULT_COLUMN_WIDTHS[colId] ?? 160, nextWidths[colId] ?? 160);
      const th = headerCells[idx] as HTMLElement | undefined;
      if (th && th.scrollWidth > th.clientWidth + 1) {
        maxW = Math.max(maxW, Math.ceil(th.scrollWidth) + 4);
      }
      // Measure only the currently mounted window of rows (<= ~50 rows) so 500-row pages never stall layout.
      for (const tr of bodyRows) {
        const td = tr.querySelector(`td[data-col-id="${colId}"]`) as HTMLTableCellElement | null;
        if (td && td.colSpan === 1 && td.scrollWidth > td.clientWidth + 1) {
          maxW = Math.max(maxW, Math.ceil(td.scrollWidth) + 4);
        }
      }
      if (maxW !== colWidths[colId]) {
        changed = true;
      }
      nextWidths[colId] = maxW;
    });

    if (changed) {
      setColWidths(nextWidths);
    }
  }, [filteredLeads, globalFilter, pageIndex, pageSize, renderStartIdx, renderEndIdx, colWidths, columnOrder, table]);

  const dataReady = !isLoading || leads.length > 0;
  const [mountSkeletonOverlay, setMountSkeletonOverlay] = useState(!dataReady);
  const [showSkeletonOverlay, setShowSkeletonOverlay] = useState(!dataReady);

  useEffect(() => {
    if (!dataReady) {
      setMountSkeletonOverlay(true);
      setShowSkeletonOverlay(true);
      return;
    }

    const rafId = requestAnimationFrame(() => {
      setShowSkeletonOverlay(false);
    });
    const timer = setTimeout(() => {
      setMountSkeletonOverlay(false);
    }, 260);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(timer);
    };
  }, [dataReady]);

  return (
    <Box
      sx={{
        position: 'relative',
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <Card
        sx={{
          overflow: 'hidden',
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          borderBottomLeftRadius: 0,
          borderBottomRightRadius: 0,
        }}
      >
        <Collapse in={searchOpen} timeout={150} sx={{ flexShrink: 0 }}>
          <Box
            sx={{
              padding: '12px 20px',
              borderBottom: '1px solid var(--mui-palette-divider)',
              backgroundColor: 'var(--mui-palette-background-paper)',
            }}
          >
            <TextField
              inputRef={searchInputRef}
              size="small"
              fullWidth
              value={globalFilter}
              onChange={e => setGlobalFilter(e.target.value)}
              placeholder="Search payment by lead id, client name, email, gateway, country, address, service type, invoice no, payment method..."
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <i className="ri-search-line" />
                    </InputAdornment>
                  ),
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton
                        size="small"
                        aria-label="Close search"
                        onClick={() => setSearchOpen(false)}
                      >
                        <i className="ri-close-line" />
                      </IconButton>
                    </InputAdornment>
                  ),
                },
              }}
            />
          </Box>
        </Collapse>

        <div
          ref={tableContainerRef}
          className="materio-table-container"
          onScroll={updateScrollButtons}
          onMouseEnter={() => setTableHovered(true)}
          onMouseLeave={() => setTableHovered(false)}
          style={{
            flex: 1,
            minHeight: 0,
            overflowX: 'auto',
            overflowY: 'hidden',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div
            style={{
              width: `${totalTableWidth}px`,
              minWidth: '100%',
              flex: 1,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div
              style={{
                flexShrink: 0,
                backgroundColor: 'var(--mui-palette-customColors-tableHeaderBg, #f6f7fb)',
              }}
            >
              <table
                ref={headerTableRef}
                className="materio-table materio-table-aligned"
                style={{
                  tableLayout: 'fixed',
                  width: '100%',
                }}
              >
                <colgroup>
                  {table.getVisibleLeafColumns().map(col => (
                    <col key={col.id} style={{ width: `${colWidths[col.id] ?? 160}px` }} />
                  ))}
                </colgroup>
                <thead>
                  {table.getHeaderGroups().map(headerGroup => (
                    <tr key={headerGroup.id}>
                      {headerGroup.headers.map(header => {
                        const colId = header.column.id;
                        const isDragging = draggedColId === colId;
                        const isDropTarget =
                          draggedColId !== null &&
                          dragOverColId === colId &&
                          draggedColId !== colId;
                        const fromIdx = draggedColId ? columnOrder.indexOf(draggedColId) : -1;
                        const toIdx = columnOrder.indexOf(colId);
                        const dropAfter = fromIdx !== -1 && toIdx > fromIdx;
                        const canSort = header.column.getCanSort();
                        const sorted = header.column.getIsSorted();

                        return (
                          <Box
                            component="th"
                            key={header.id}
                            draggable
                            onClick={canSort ? header.column.getToggleSortingHandler() : undefined}
                            aria-sort={
                              sorted === 'asc'
                                ? 'ascending'
                                : sorted === 'desc'
                                  ? 'descending'
                                  : undefined
                            }
                            title={
                              canSort
                                ? 'Click to sort Ascending / Descending, or drag to reorder'
                                : undefined
                            }
                            onDragStart={e => {
                              setDraggedColId(colId);
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/plain', colId);
                            }}
                            onDragOver={e => {
                              e.preventDefault();
                              e.dataTransfer.dropEffect = 'move';
                              if (dragOverColId !== colId) setDragOverColId(colId);
                            }}
                            onDragLeave={() => {
                              if (dragOverColId === colId) setDragOverColId(null);
                            }}
                            onDrop={e => {
                              e.preventDefault();
                              const sourceId =
                                draggedColId || e.dataTransfer.getData('text/plain');
                              reorderColumns(sourceId, colId);
                              setDraggedColId(null);
                              setDragOverColId(null);
                            }}
                            onDragEnd={() => {
                              setDraggedColId(null);
                              setDragOverColId(null);
                            }}
                            sx={{
                              cursor: draggedColId ? 'grabbing' : canSort ? 'pointer' : 'grab',
                              userSelect: 'none',
                              opacity: isDragging ? 0.45 : 1,
                              transition: 'background-color 150ms ease, opacity 150ms ease',
                              backgroundColor: isDropTarget
                                ? 'var(--mui-palette-primary-lighterOpacity) !important'
                                : undefined,
                              boxShadow: isDropTarget
                                ? dropAfter
                                  ? 'inset -2px 0 0 var(--mui-palette-primary-main)'
                                  : 'inset 2px 0 0 var(--mui-palette-primary-main)'
                                : undefined,
                              '& .col-drag-handle': {
                                opacity: 0,
                                transition: 'opacity 150ms ease',
                              },
                              '&:hover .col-drag-handle': {
                                opacity: 0.65,
                              },
                            }}
                          >
                            <Box
                              sx={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '4px',
                                height: '48px',
                                lineHeight: 1,
                              }}
                            >
                              <Box
                                component="span"
                                sx={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                              >
                                {header.isPlaceholder
                                  ? null
                                  : flexRender(header.column.columnDef.header, header.getContext())}
                                {canSort && (
                                  <i
                                    className={
                                      sorted === 'asc'
                                        ? 'ri-arrow-up-s-line'
                                        : sorted === 'desc'
                                          ? 'ri-arrow-down-s-line'
                                          : 'ri-arrow-up-down-line'
                                    }
                                    style={{
                                      fontSize: sorted ? '1rem' : '0.875rem',
                                      color: sorted
                                        ? 'var(--mui-palette-primary-main)'
                                        : 'inherit',
                                      opacity: sorted ? 1 : 0.5,
                                    }}
                                    aria-hidden="true"
                                  />
                                )}
                              </Box>
                              <i
                                className="ri-draggable col-drag-handle"
                                style={{ fontSize: '0.875rem', flexShrink: 0 }}
                                aria-hidden="true"
                              />
                            </Box>
                          </Box>
                        );
                      })}
                    </tr>
                  ))}
                </thead>
              </table>
            </div>

            <div
              ref={bodyScrollRef}
              className="materio-table-body-scroll"
              style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden' }}
            >
              <table
                ref={bodyTableRef}
                className="materio-table materio-table-aligned"
                style={{
                  tableLayout: 'fixed',
                  width: '100%',
                }}
              >
                <colgroup>
                  {table.getVisibleLeafColumns().map(col => (
                    <col key={col.id} style={{ width: `${colWidths[col.id] ?? 160}px` }} />
                  ))}
                </colgroup>
                <tbody>
                  {pageRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={table.getVisibleFlatColumns().length}
                        style={{
                          textAlign: 'left',
                          paddingInlineStart: '24px',
                          paddingBlock: '32px',
                        }}
                      >
                        {globalFilter
                          ? `No ${paymentMethodFilter === 'all' ? '' : `${paymentMethodFilter} `}records matching "${globalFilter}"`
                          : paymentMethodFilter !== 'all'
                            ? `No ${paymentMethodFilter} records found.`
                            : 'No records found. Click New Subscription in the sidebar to create one.'}
                      </td>
                    </tr>
                  ) : (
                    <>
                      {renderStartIdx > 0 && (
                        <tr aria-hidden="true" style={{ height: `${renderStartIdx * ROW_HEIGHT}px` }}>
                          <td
                            colSpan={table.getVisibleLeafColumns().length}
                            style={{
                              height: `${renderStartIdx * ROW_HEIGHT}px`,
                              padding: 0,
                              border: 'none',
                            }}
                          />
                        </tr>
                      )}
                      {pageRows.slice(renderStartIdx, renderEndIdx).map((row, sliceOffset) => {
                        const rowIdx = renderStartIdx + sliceOffset;
                        const original = row.original as OptimisticTablePerson;
                        const isNewlyAdded = Boolean(recentlyAddedKey && original._uiKey === recentlyAddedKey);
                        const mergeMeta = mergedSpanByRowIdx[rowIdx];
                        const slNoValue = pageIndex * pageSize + rowIdx + 1;

                        return (
                          <tr
                            key={row.id}
                            className={isNewlyAdded ? 'shopify-row-added' : undefined}
                            style={{ height: `${ROW_HEIGHT}px` }}
                          >
                            {row.getVisibleCells().map(cell => {
                              const colId = cell.column.id;
                              const isMergedCol =
                                colId === 'creditedAtBank' || colId === 'transferDate';

                              if (isMergedCol && mergeMeta.skip) {
                                return null;
                              }

                              const applyMerge = isMergedCol && mergeMeta.span > 1;
                              const isClickablePayout =
                                isMergedCol && Boolean(payoutGroupId(original));
                              const payoutId = payoutGroupId(original);

                              return (
                                <td
                                  key={cell.id}
                                  data-col-id={colId}
                                  rowSpan={applyMerge ? mergeMeta.span : undefined}
                                  onClick={
                                    isClickablePayout
                                      ? () => setSelectedPayoutId(payoutId)
                                      : undefined
                                  }
                                  style={
                                    isMergedCol && payoutId
                                      ? {
                                          verticalAlign: applyMerge ? 'top' : 'middle',
                                          textAlign: 'center',
                                          cursor: 'pointer',
                                          backgroundColor: 'var(--mui-palette-background-paper)',
                                          borderInline: '1px solid var(--mui-palette-divider)',
                                          borderBlockEnd: '1px solid var(--mui-palette-divider)',
                                        }
                                      : undefined
                                  }
                                >
                                  {colId === 'slNo' ? (
                                    slNoValue
                                  ) : colId === 'creditedAtBank' &&
                                  payoutId &&
                                  original.creditedAtBank !== null ? (
                                    applyMerge ? (
                                      <div style={{ position: 'sticky', top: '8px', paddingBlock: '4px' }}>
                                        <PayoutCreditedAtBank
                                          person={original}
                                          count={original.payoutTransactionCount ?? 0}
                                        />
                                      </div>
                                    ) : (
                                      <PayoutCreditedAtBank
                                        person={original}
                                        count={original.payoutTransactionCount ?? 0}
                                      />
                                    )
                                  ) : (
                                    flexRender(cell.column.columnDef.cell, cell.getContext())
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                      {renderEndIdx < pageRows.length && (
                        <tr
                          aria-hidden="true"
                          style={{ height: `${(pageRows.length - renderEndIdx) * ROW_HEIGHT}px` }}
                        >
                          <td
                            colSpan={table.getVisibleLeafColumns().length}
                            style={{
                              height: `${(pageRows.length - renderEndIdx) * ROW_HEIGHT}px`,
                              padding: 0,
                              border: 'none',
                            }}
                          />
                        </tr>
                      )}
                    </>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <Box
          sx={{
            flexShrink: 0,
            marginTop: 'auto',
            height: '39px',
            minHeight: '39px',
            maxHeight: '39px',
            boxSizing: 'border-box',
            overflow: 'hidden',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingInlineStart: '12px',
            borderTop: '1px solid var(--mui-palette-divider)',
            backgroundColor: 'var(--mui-palette-background-paper)',
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center' }}>
            <Tooltip title="Scroll Left" arrow>
              <span>
                <IconButton
                  color="inherit"
                  aria-label="Scroll table left"
                  disabled={!canScrollLeft}
                  onClick={() => handleHorizontalScroll('left')}
                  sx={{ padding: '4px' }}
                >
                  <SvgIcon>
                    <path d="M15.41 16.09l-4.58-4.59 4.58-4.59L14 5.5l-6 6 6 6z" />
                  </SvgIcon>
                </IconButton>
              </span>
            </Tooltip>

            <Tooltip title="Scroll Right" arrow>
              <span>
                <IconButton
                  color="inherit"
                  aria-label="Scroll table right"
                  disabled={!canScrollRight}
                  onClick={() => handleHorizontalScroll('right')}
                  sx={{ padding: '4px' }}
                >
                  <SvgIcon>
                    <path d="M8.59 16.34l4.58-4.59-4.58-4.59L10 5.75l6 6-6 6z" />
                  </SvgIcon>
                </IconButton>
              </span>
            </Tooltip>
          </Box>

          <TablePagination
            component="div"
            rowsPerPageOptions={[25, 50, 100, 200, 500]}
            count={table.getFilteredRowModel().rows.length}
            rowsPerPage={table.getState().pagination.pageSize}
            page={table.getState().pagination.pageIndex}
            onPageChange={(_, page) => table.setPageIndex(page)}
            onRowsPerPageChange={e => table.setPageSize(Number(e.target.value))}
            sx={{
              '& .MuiTablePagination-toolbar': {
                minHeight: '38px !important',
                height: '38px',
                paddingBlock: 0,
              },
              '& .MuiTablePagination-select': {
                paddingBlock: '2px !important',
              },
              '& .MuiTablePagination-selectLabel, & .MuiTablePagination-displayedRows': {
                fontSize: '0.8125rem',
                margin: 0,
              },
              '& .MuiTablePagination-actions': {
                marginInlineStart: '12px',
              },
              '& .MuiIconButton-root': {
                padding: '4px',
              },
            }}
          />
        </Box>

        <Snackbar
          open={Boolean(lastAddedMessage)}
          autoHideDuration={2800}
          onClose={clearLastAddedMessage}
          anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
        >
          <Alert severity={lastAddedSeverity} variant="filled" onClose={clearLastAddedMessage}>
            {lastAddedMessage}
          </Alert>
        </Snackbar>

        <Dialog
          open={Boolean(selectedPayoutId)}
          onClose={() => setSelectedPayoutId(null)}
          maxWidth="lg"
          fullWidth
        >
          {(() => {
            const isPayPalPayout = selectedPayoutId?.startsWith('paypal:') ?? false;
            const payoutTransactionId = selectedPayoutId?.replace(/^(paypal|stripe):/, '') ?? '';
            const matched = selectedPayoutId
              ? leads.filter(item =>
                  isPayPalPayout
                    ? item.paypalPayoutId === payoutTransactionId
                    : item.stripePayoutId === payoutTransactionId
                )
              : [];
            const first = matched[0];
            const currency = first?.settlementCurrency || 'AUD';
            const totalAmount = first?.payoutAmount ?? first?.creditedAtBank ?? 0;

            return (
              <>
                <DialogTitle
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 2,
                    borderBottom: '1px solid var(--mui-palette-divider)',
                  }}
                >
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
                    {isPayPalPayout ? <PayPalIcon size={26} /> : <StripeIcon size={26} />}
                    <Box>
                      <Typography variant="h6" fontWeight={600}>
                        {isPayPalPayout ? 'PayPal Withdrawal Breakdown' : 'Stripe Bank Transfer Breakdown'} —{' '}
                        {formatSettlementCurrency(totalAmount, currency)} {currency}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        Payout ID: {payoutTransactionId} • Transfer Date: {first?.transferDate || '—'}
                        {first?.payoutDestination ? ` • ${first.payoutDestination}` : ''} •{' '}
                        {matched.length} client payments included
                        {isPayPalPayout
                          ? ' • Completed by PayPal; this is not bank confirmation'
                          : ''}
                      </Typography>
                    </Box>
                  </Box>
                  <IconButton size="small" onClick={() => setSelectedPayoutId(null)}>
                    <i className="ri-close-line" />
                  </IconButton>
                </DialogTitle>
                <DialogContent sx={{ p: 0 }}>
                  <Box sx={{ overflowX: 'auto', maxHeight: '65vh' }}>
                    <table
                      className="materio-table"
                      style={{ width: '100%', minWidth: isPayPalPayout ? '940px' : '760px' }}
                    >
                      <thead>
                        <tr>
                          <th>Sl No</th>
                          <th>Lead ID</th>
                          <th>Client Name</th>
                          <th>Email</th>
                          <th>Country</th>
                          <th>Received Date</th>
                          <th>Processed (Settlement)</th>
                          <th>{isPayPalPayout ? 'PayPal Fee' : 'Stripe Fee'}</th>
                          <th>{isPayPalPayout ? 'Allocated to Withdrawal' : 'Net in Payout'}</th>
                          {isPayPalPayout && <th>Match Method</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {matched.map((item, idx) => {
                          const { label: countryLabel } = resolveCountryDisplay(item.country);
                          return (
                            <tr key={`${item.id}:${item.payoutAllocationId ?? 'stripe'}`}>
                              <td>{idx + 1}</td>
                              <td>{item.leadId || '—'}</td>
                              <td>{item.clientName || '—'}</td>
                              <td>{item.email || '—'}</td>
                              <td>
                                {countryLabel ? (
                                  <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                                    <CircularCountryFlag country={item.country} size={18} />
                                    <span>{countryLabel}</span>
                                  </Box>
                                ) : (
                                  '—'
                                )}
                              </td>
                              <td>{item.receivedDate || '—'}</td>
                              <td>
                                {formatPaymentCurrency(
                                  item.settlementGross ?? item.amountProcessed,
                                  item.settlementCurrency || item.paymentCurrency
                                )}
                              </td>
                              <td>
                                {item.settlementFee !== null && item.settlementFee !== undefined
                                  ? `-${formatSettlementCurrency(item.settlementFee, currency)}`
                                  : '—'}
                              </td>
                              <td>
                                <Typography variant="body2" fontWeight={600} color="success.main">
                                  {isPayPalPayout ? (
                                    formatSettlementCurrency(
                                      item.payoutAllocationAmount,
                                      currency
                                    )
                                  ) : item.settlementNet !== null &&
                                    item.settlementNet !== undefined ? (
                                    <>
                                      {formatSettlementCurrency(item.settlementNet, currency)} {currency}
                                    </>
                                  ) : (
                                    '—'
                                  )}
                                </Typography>
                              </td>
                              {isPayPalPayout && (
                                <td>
                                  <Chip
                                    size="small"
                                    label={
                                      item.payoutMatchingMethod === 'direct_reference'
                                        ? 'Direct reference'
                                        : 'Inferred FIFO'
                                    }
                                    color={
                                      item.payoutMatchingMethod === 'direct_reference'
                                        ? 'success'
                                        : 'warning'
                                    }
                                    variant="tonal"
                                  />
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </Box>
                </DialogContent>
              </>
            );
          })()}
        </Dialog>
      </Card>

      {mountSkeletonOverlay && (
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            zIndex: 10,
            display: 'flex',
            flexDirection: 'column',
            pointerEvents: showSkeletonOverlay ? 'auto' : 'none',
            opacity: showSkeletonOverlay ? 1 : 0,
            transition: 'opacity 240ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          <TableSkeleton />
        </Box>
      )}
    </Box>
  );
}

export function RowSelectionTable() {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <RowSelectionTableInner />
    </Suspense>
  );
}
