import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedContext, jsonError, safeIdNumber } from '@/lib/auth-server';
import { prisma } from '@/lib/prisma';
import {
  paypalEnvironment,
  paypalIsConfigured,
  paypalNeedsSync,
  paypalWithdrawalLabels,
} from '@/lib/paypal-sync';
import { reconcilePayPalPayouts } from '@/lib/paypal-reconciliation';
import { summarizePayPalPayoutDates } from '@/lib/paypal-date-summary';
import { stripeAccountForOrganization } from '@/lib/provider-config';
import { stripeNeedsPayoutSync, syncStripe } from '@/lib/stripe-sync';

function nullableNumber(value: { toString(): string } | null): number | null {
  return value === null ? null : Number(value.toString());
}

function paymentSummary(payment: {
  id: bigint;
  leadId: string | null;
  clientName: string | null;
  email: string | null;
  country: string | null;
  amountProcessed: { toString(): string } | null;
  amountReceived: { toString(): string } | null;
  paymentCurrency: string | null;
  settlementGross: { toString(): string } | null;
  settlementFee: { toString(): string } | null;
  settlementNet: { toString(): string } | null;
  settlementCurrency: string | null;
  receivedDate: string | null;
  serviceType: string | null;
  invoiceNo: string | null;
  paymentMethod: string | null;
  stripeChargeId: string | null;
  paypalTransactionId?: string | null;
}) {
  return {
    id: safeIdNumber(payment.id),
    leadId: payment.leadId ?? '',
    clientName: payment.clientName ?? '',
    email: payment.email ?? '',
    country: payment.country ?? '',
    amountProcessed: nullableNumber(payment.amountProcessed),
    amountReceived: nullableNumber(payment.amountReceived),
    paymentCurrency: (payment.paymentCurrency || 'USD').toUpperCase(),
    settlementGross: nullableNumber(payment.settlementGross),
    settlementFee: nullableNumber(payment.settlementFee),
    settlementNet: nullableNumber(payment.settlementNet),
    settlementCurrency: (
      payment.settlementCurrency || payment.paymentCurrency || 'USD'
    ).toUpperCase(),
    receivedDate: payment.receivedDate ?? '',
    serviceType: payment.serviceType ?? '',
    invoiceNo: payment.invoiceNo ?? '',
    paymentMethod: payment.paymentMethod ?? '',
    stripeChargeId: payment.stripeChargeId ?? '',
    gatewayTransactionId: payment.paypalTransactionId ?? '',
  };
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const context = await getAuthenticatedContext(request);
  if (!context) return jsonError('Unauthenticated.', 401);
  if (context.user.role !== 'admin') return jsonError('Administrator access required.', 403);
  const organizationId = context.user.organizationId;
  if (!organizationId) {
    return jsonError('Assign this user to an organization before accessing payments.', 422);
  }

  const account = await stripeAccountForOrganization(organizationId);
  const paypalConfigured = await paypalIsConfigured(organizationId);
  const forceRefresh = request.nextUrl.searchParams.get('refresh') === '1';
  const [hasPayoutRows, environment] = await Promise.all([
    prisma.stripePayout.count({ where: { organizationId } }).then((count) => count > 0),
    paypalEnvironment(organizationId),
  ]);
  const hasPaypalRows = (await prisma.payPalAccountTransaction.count({
    where: {
      organizationId,
      environment,
      eventCode: { in: Object.keys(paypalWithdrawalLabels) },
    },
  })) > 0;

  if (!hasPayoutRows && !account?.secret && !hasPaypalRows && !paypalConfigured) {
    return NextResponse.json(
      { error: 'Stripe and PayPal are not configured for this organization.' },
      { status: 422 }
    );
  }

  if (account?.secret && (forceRefresh || !hasPayoutRows)) {
    try {
      await syncStripe(organizationId, { force: true, incremental: false });
    } catch (error) {
      if (!hasPayoutRows && !hasPaypalRows) {
        const detail = error instanceof Error ? ` ${error.message}` : '';
        return NextResponse.json(
          { error: `Unable to load Stripe payouts:${detail}` },
          { status: 502 }
        );
      }
    }
  }

  const payoutRows = await prisma.stripePayout.findMany({
    where: { organizationId },
    orderBy: [{ arrivalTimestamp: 'desc' }, { id: 'desc' }],
  });
  await reconcilePayPalPayouts(organizationId, environment);
  const paypalDateGroups = await summarizePayPalPayoutDates(organizationId, environment);
  const paypalPayoutRows = await prisma.payPalAccountTransaction.findMany({
    where: {
      organizationId,
      environment,
      eventCode: { in: Object.keys(paypalWithdrawalLabels) },
    },
    orderBy: [{ transactionTime: 'desc' }, { id: 'desc' }],
    take: 500,
  });
  const paypalAllocations = await prisma.payPalCumulativeSettlementAllocation.findMany({
    where: {
      organizationId,
      environment,
      allocationStatus: 'ACTIVE',
      paypalAccountTransactionId: { in: paypalPayoutRows.map((row) => row.id) },
    },
    include: { payment: true },
    orderBy: [{ payment: { createdAt: 'desc' } }, { payment: { id: 'desc' } }],
  });
  const allocationsByWithdrawal = new Map<bigint, typeof paypalAllocations>();
  for (const allocation of paypalAllocations) {
    const current = allocationsByWithdrawal.get(allocation.paypalAccountTransactionId) ?? [];
    current.push(allocation);
    allocationsByWithdrawal.set(allocation.paypalAccountTransactionId, current);
  }

  const paypalData = paypalPayoutRows.map((transaction) => {
    const matches = allocationsByWithdrawal.get(transaction.id) ?? [];
    const payments = matches.map((allocation) => ({
      ...paymentSummary({
        ...allocation.payment,
        paypalTransactionId: allocation.payment.paypalTransactionId,
      }),
      paymentMethod: 'PayPal',
      stripeChargeId: '',
      allocatedAmount: Number(allocation.allocatedAmount),
      matchingMethod: allocation.matchingMethod,
    }));
    const amountValue = transaction.withdrawalAmount ?? transaction.amount;
    const payoutAmount = amountValue ? Math.abs(Number(amountValue)) : 0;
    const allocatedAmount = Math.round(
      payments.reduce((total, payment) => total + payment.allocatedAmount, 0) * 100_000_000
    ) / 100_000_000;
    const unallocatedAmount = Math.round(
      Math.max(payoutAmount - allocatedAmount, 0) * 100_000_000
    ) / 100_000_000;
    const matchingMethods = [...new Set(payments.map((payment) => payment.matchingMethod))];
    return {
      id: safeIdNumber(transaction.id),
      transactionId: transaction.transactionId,
      amount: Math.round(payoutAmount * 100) / 100,
      currency: (transaction.currency ?? '').toUpperCase(),
      eventCode: transaction.eventCode,
      status: (transaction.status ?? '').toUpperCase(),
      statusLabel: transaction.eventCode === 'T1101' || transaction.status?.toUpperCase() === 'V'
        ? 'Reversed'
        : ({ I: 'Withdrawal Initiated', P: 'Processing', S: 'Completed by PayPal', V: 'Reversed', D: 'Failed', F: 'Failed' }[(transaction.status ?? '').toUpperCase()] ?? 'Unknown'),
      eventLabel: paypalWithdrawalLabels[transaction.eventCode] ?? transaction.eventCode,
      transactionDate: transaction.transactionTime?.toISOString() ?? '',
      bankReferenceId: transaction.bankReferenceId ?? '',
      transactionCount: payments.length,
      allocatedAmount,
      unallocatedAmount,
      matchingStatus: allocatedAmount <= 0
        ? 'unallocated'
        : unallocatedAmount <= 0.005
          ? 'matched'
          : 'partial',
      matchingMethod: matchingMethods.length > 1 ? 'mixed' : matchingMethods[0] ?? '',
      payments,
    };
  });

  const stripePayments = await prisma.payment.findMany({
    where: {
      organizationId,
      source: { not: 'seed' },
      stripePayoutId: { not: null },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  const paymentsByPayout = new Map<string, typeof stripePayments>();
  for (const payment of stripePayments) {
    const payoutId = payment.stripePayoutId;
    if (!payoutId) continue;
    const rows = paymentsByPayout.get(payoutId) ?? [];
    rows.push(payment);
    paymentsByPayout.set(payoutId, rows);
  }

  let totalPaidAmount = 0;
  let totalPendingAmount = 0;
  let totalLinkedPayments = 0;
  let primaryCurrency = 'AUD';
  const data = payoutRows.map((payout) => {
    primaryCurrency = payout.currency || primaryCurrency;
    if (payout.status === 'paid') totalPaidAmount += Number(payout.amount);
    else if (['pending', 'in_transit'].includes(payout.status)) {
      totalPendingAmount += Number(payout.amount);
    }
    const payments = (paymentsByPayout.get(payout.stripePayoutId) ?? []).map((payment) =>
      paymentSummary(payment)
    );
    totalLinkedPayments += payments.length;
    const totalProcessed = Math.round(
      payments.reduce((total, payment) => total + (payment.amountProcessed ?? 0), 0) * 100
    ) / 100;
    const totalFee = Math.round(
      payments.reduce((total, payment) => total + (payment.settlementFee ?? 0), 0) * 100
    ) / 100;
    const totalNet = Math.round(
      payments.reduce((total, payment) => total + (payment.settlementNet ?? 0), 0) * 100
    ) / 100;
    return {
      id: safeIdNumber(payout.id),
      stripePayoutId: payout.stripePayoutId,
      amount: Math.round(Number(payout.amount) * 100) / 100,
      currency: payout.currency,
      status: payout.status,
      arrivalDate: payout.arrivalDate ?? '',
      createdDate: payout.createdDate ?? '',
      destinationLabel: payout.destinationLabel ?? 'Bank Account',
      transactionCount: payments.length || payout.transactionCount,
      summary: {
        totalProcessedUsd: totalProcessed,
        totalFee,
        totalNet: totalNet > 0 ? totalNet : Math.round(Number(payout.amount) * 100) / 100,
      },
      payments,
    };
  });
  const unsettled = await prisma.payment.aggregate({
    where: {
      organizationId,
      source: { not: 'seed' },
      stripeChargeId: { not: null },
      stripePayoutId: null,
    },
    _count: { _all: true },
    _sum: { amountProcessed: true },
  });

  return NextResponse.json({
    data,
    paypalData,
    paypalDateGroups,
    summary: {
      totalPaidAmount: Math.round(totalPaidAmount * 100) / 100,
      totalPendingAmount: Math.round(totalPendingAmount * 100) / 100,
      totalPayouts: data.length,
      totalLinkedPayments,
      primaryCurrency,
      unsettledCount: unsettled._count._all,
      unsettledAmount: Math.round(Number(unsettled._sum.amountProcessed ?? 0) * 100) / 100,
    },
    paypalNeedsSync: await paypalNeedsSync(organizationId),
    needsSync: await stripeNeedsPayoutSync(organizationId),
  });
}
