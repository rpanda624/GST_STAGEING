import 'server-only';

import { prisma } from '@/lib/prisma';
import { paypalCompletedWithdrawalCodes, paypalWithdrawalLabels } from '@/lib/paypal-sync';

type CurrencyTotal = { currency: string; amount: number };
type PaymentSummaryRow = {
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
  [key: string]: unknown;
};

type SummaryGroup = {
  date: string;
  label: string;
  payments: Map<number, PaymentSummaryRow>;
  withdrawals: Array<{
    transactionId: string;
    eventLabel: string;
    amount: number;
    currency: string;
    bankReferenceId: string;
  }>;
  grossByCurrency: Map<string, number>;
  feesByCurrency: Map<string, number>;
  netByCurrency: Map<string, number>;
  withdrawalCount: number;
  paymentCount: number;
  pendingPaymentCount: number;
  grossUnavailableCount: number;
  feesUnavailableCount: number;
};

function dateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function parsePaymentDate(value: string | null, createdAt: Date | null): string | null {
  const dateText = value?.trim() ?? '';
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(dateText);
  if (match) {
    const date = new Date(Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1])));
    if (!Number.isNaN(date.getTime())) return dateOnly(date);
  }
  return createdAt ? dateOnly(createdAt) : null;
}

function currency(value: string | null | undefined): string {
  return value?.trim().toUpperCase() || 'USD';
}

function numeric(value: { toString(): string } | null): number | null {
  return value === null ? null : Number(value.toString());
}

function newGroup(date: string): SummaryGroup {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  const label = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(parsed).replaceAll('/', '-');
  return {
    date,
    label,
    payments: new Map(),
    withdrawals: [],
    grossByCurrency: new Map(),
    feesByCurrency: new Map(),
    netByCurrency: new Map(),
    withdrawalCount: 0,
    paymentCount: 0,
    pendingPaymentCount: 0,
    grossUnavailableCount: 0,
    feesUnavailableCount: 0,
  };
}

function paymentRow(payment: {
  id: bigint;
  leadId: string | null;
  clientName: string | null;
  email: string | null;
  paypalTransactionId: string | null;
  receivedDate: string | null;
  amountProcessed: { toString(): string } | null;
  paymentCurrency: string | null;
  settlementFee: { toString(): string } | null;
  settlementCurrency: string | null;
  createdAt: Date | null;
}, date: string): PaymentSummaryRow {
  return {
    id: Number(payment.id),
    leadId: payment.leadId ?? '',
    clientName: payment.clientName ?? '',
    email: payment.email ?? '',
    transactionId: payment.paypalTransactionId ?? '',
    originalPaymentDate: payment.receivedDate || parsePaymentDate(null, payment.createdAt) || date,
    customerPaid: numeric(payment.amountProcessed),
    customerPaidCurrency: currency(payment.paymentCurrency),
    grossAllocatedAmount: null,
    grossCurrency: currency(payment.paymentCurrency),
    feeAllocatedAmount: null,
    feeCurrency: currency(payment.settlementCurrency ?? payment.paymentCurrency),
    paypalFee: numeric(payment.settlementFee),
    paypalStatus: 'Completed',
    relatedWithdrawalIds: [],
    withdrawalStatus: 'Pending reconciliation',
    allocatedNetAmount: 0,
    pendingNetAmount: 0,
    netCurrency: currency(payment.settlementCurrency ?? payment.paymentCurrency),
    matchingMethods: [],
    matchingMethod: '',
  };
}

function addAmount(target: Map<string, number>, key: string, value: number): void {
  target.set(key, (target.get(key) ?? 0) + value);
}

function totals(values: Map<string, number>): CurrencyTotal[] {
  return [...values.entries()].map(([key, value]) => ({
    currency: key,
    amount: Math.round(value * 100) / 100,
  }));
}

export async function summarizePayPalPayoutDates(
  organizationId: bigint,
  environment: string
): Promise<Array<Record<string, unknown>>> {
  const withdrawals = await prisma.payPalAccountTransaction.findMany({
    where: {
      organizationId,
      environment,
      eventCode: { in: paypalCompletedWithdrawalCodes },
      status: 'S',
      transactionTime: { not: null },
    },
    orderBy: [{ transactionTime: 'asc' }, { id: 'asc' }],
  });
  const withdrawalMap = new Map(withdrawals.map((withdrawal) => [withdrawal.id, withdrawal]));
  const groups = new Map<string, SummaryGroup>();
  for (const withdrawal of withdrawals) {
    if (!withdrawal.transactionTime) continue;
    const date = dateOnly(withdrawal.transactionTime);
    const group = groups.get(date) ?? newGroup(date);
    groups.set(date, group);
    const rawAmount = withdrawal.withdrawalAmount ?? withdrawal.amount;
    group.withdrawals.push({
      transactionId: withdrawal.transactionId,
      eventLabel: paypalWithdrawalLabels[withdrawal.eventCode] ?? withdrawal.eventCode,
      amount: rawAmount ? Math.round(Math.abs(Number(rawAmount)) * 100) / 100 : 0,
      currency: currency(withdrawal.currency),
      bankReferenceId: withdrawal.bankReferenceId ?? '',
    });
  }

  const payments = await prisma.payment.findMany({
    where: {
      organizationId,
      paypalEnvironment: environment,
      paymentMethod: 'PayPal',
      source: { in: ['paypal_sync', 'paypal_webhook'] },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  const paymentMap = new Map(payments.map((payment) => [payment.id, payment]));
  const allocations = await prisma.payPalCumulativeSettlementAllocation.findMany({
    where: {
      organizationId,
      environment,
      allocationStatus: 'ACTIVE',
      paypalAccountTransactionId: { in: [...withdrawalMap.keys()] },
    },
    orderBy: { id: 'asc' },
  });
  const allocatedByPayment = new Map<number, number>();

  for (const allocation of allocations) {
    const payment = paymentMap.get(allocation.paymentId);
    const withdrawal = withdrawalMap.get(allocation.paypalAccountTransactionId);
    if (!payment || !withdrawal?.transactionTime) continue;
    const date = dateOnly(withdrawal.transactionTime);
    const group = groups.get(date) ?? newGroup(date);
    groups.set(date, group);
    let row = group.payments.get(Number(payment.id));
    if (!row) {
      row = paymentRow(payment, date);
      group.payments.set(Number(payment.id), row);
    }
    const allocated = Number(allocation.allocatedAmount);
    row.allocatedNetAmount += allocated;
    row.netCurrency = currency(allocation.currency || payment.settlementCurrency);
    row.relatedWithdrawalIds.push(withdrawal.transactionId);
    row.matchingMethods.push(allocation.matchingMethod);
    const paymentId = Number(payment.id);
    allocatedByPayment.set(paymentId, (allocatedByPayment.get(paymentId) ?? 0) + allocated);
  }

  for (const group of groups.values()) {
    for (const row of group.payments.values()) {
      const payment = paymentMap.get(BigInt(row.id));
      if (!payment) continue;
      const netAmount = Math.max(Number(payment.settlementNet ?? payment.amountReceived ?? 0), 0);
      const ratio = netAmount > 0 ? Math.min(row.allocatedNetAmount / netAmount, 1) : 0;
      const settlementCurrency = currency(payment.settlementCurrency ?? payment.paymentCurrency);
      const paymentCurrency = currency(payment.paymentCurrency);
      if (payment.settlementGross !== null) {
        row.grossAllocatedAmount =
          Math.round(Number(payment.settlementGross) * ratio * 100_000_000) / 100_000_000;
        row.grossCurrency = settlementCurrency;
      } else if (paymentCurrency === row.netCurrency && payment.amountProcessed !== null) {
        row.grossAllocatedAmount =
          Math.round(Number(payment.amountProcessed) * ratio * 100_000_000) / 100_000_000;
        row.grossCurrency = paymentCurrency;
      }
      if (payment.settlementFee !== null) {
        row.feeAllocatedAmount =
          Math.round(Number(payment.settlementFee) * ratio * 100_000_000) / 100_000_000;
        row.feeCurrency = settlementCurrency;
      }
      row.allocatedNetAmount = Math.round(row.allocatedNetAmount * 100_000_000) / 100_000_000;
      row.relatedWithdrawalIds = [...new Set(row.relatedWithdrawalIds)];
      row.matchingMethods = [...new Set(row.matchingMethods)];
      row.withdrawalStatus = 'Completed by PayPal';
      row.matchingMethod = row.matchingMethods.length > 1
        ? 'mixed'
        : row.matchingMethods[0] ?? '';

      if (row.allocatedNetAmount > 0) addAmount(group.netByCurrency, row.netCurrency, row.allocatedNetAmount);
      if (row.grossAllocatedAmount !== null) {
        addAmount(group.grossByCurrency, row.grossCurrency, row.grossAllocatedAmount);
      } else if (row.allocatedNetAmount > 0) {
        group.grossUnavailableCount++;
      }
      if (row.feeAllocatedAmount !== null) {
        addAmount(group.feesByCurrency, row.feeCurrency, row.feeAllocatedAmount);
      } else if (row.allocatedNetAmount > 0) {
        group.feesUnavailableCount++;
      }
    }
    group.withdrawalCount = group.withdrawals.length;
  }

  for (const payment of payments) {
    const netAmount = Math.max(Number(payment.settlementNet ?? payment.amountReceived ?? 0), 0);
    const pending = Math.round(
      Math.max(netAmount - (allocatedByPayment.get(Number(payment.id)) ?? 0), 0) * 100_000_000
    ) / 100_000_000;
    if (pending <= 0.00000001) continue;
    const date = parsePaymentDate(payment.receivedDate, payment.createdAt);
    if (!date) continue;
    const group = groups.get(date) ?? newGroup(date);
    groups.set(date, group);
    const existing = group.payments.get(Number(payment.id));
    if (existing) {
      existing.pendingNetAmount = pending;
      existing.withdrawalStatus = 'Partially allocated; remainder pending';
      continue;
    }
    const row = paymentRow(payment, date);
    row.pendingNetAmount = pending;
    row.withdrawalStatus = 'Pending reconciliation';
    group.payments.set(Number(payment.id), row);
  }

  const result = [...groups.values()].sort((left, right) => right.date.localeCompare(left.date));
  return result.map((group) => {
    const paymentRows = [...group.payments.values()].sort((left, right) =>
      left.originalPaymentDate.localeCompare(right.originalPaymentDate) ||
      left.clientName.localeCompare(right.clientName)
    );
    const netByCurrency = totals(group.netByCurrency);
    const allocatedByCurrency = new Map(netByCurrency.map((total) => [total.currency, total.amount]));
    const withdrawalTotals = new Map<string, {
      total: number;
      transactionIds: string[];
      bankReferenceIds: string[];
      count: number;
    }>();
    for (const withdrawal of group.withdrawals) {
      const previous = withdrawalTotals.get(withdrawal.currency) ?? {
        total: 0,
        transactionIds: [],
        bankReferenceIds: [],
        count: 0,
      };
      previous.total += withdrawal.amount;
      previous.transactionIds.push(withdrawal.transactionId);
      if (withdrawal.bankReferenceId) previous.bankReferenceIds.push(withdrawal.bankReferenceId);
      previous.count++;
      withdrawalTotals.set(withdrawal.currency, previous);
    }
    const withdrawalsByCurrency = [...withdrawalTotals.entries()].map(([currencyCode, value]) => {
      const allocated = allocatedByCurrency.get(currencyCode) ?? 0;
      return {
        currency: currencyCode,
        total: Math.round(value.total * 100) / 100,
        allocatedNetAmount: Math.round(allocated * 100) / 100,
        unallocatedAmount: Math.round(Math.max(value.total - allocated, 0) * 100) / 100,
        withdrawalCount: value.count,
        transactionIds: value.transactionIds,
        bankReferenceIds: [...new Set(value.bankReferenceIds)],
      };
    });

    return {
      date: group.date,
      label: group.label,
      payments: paymentRows,
      withdrawals: group.withdrawals,
      grossByCurrency: totals(group.grossByCurrency),
      feesByCurrency: totals(group.feesByCurrency),
      netByCurrency,
      withdrawalCount: group.withdrawalCount,
      paymentCount: new Set(paymentRows.filter((row) => row.allocatedNetAmount > 0).map((row) => row.id)).size,
      pendingPaymentCount: new Set(paymentRows.filter((row) => row.pendingNetAmount > 0).map((row) => row.id)).size,
      grossUnavailableCount: group.grossUnavailableCount,
      feesUnavailableCount: group.feesUnavailableCount,
      withdrawalsByCurrency,
    };
  });
}
