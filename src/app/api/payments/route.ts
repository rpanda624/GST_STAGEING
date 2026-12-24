import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import { prisma } from '@/lib/prisma';
import {
  getAuthenticatedContext,
  hasValidCsrf,
  jsonError,
  safeIdNumber,
  validationError,
} from '@/lib/auth-server';
import { formatInvoiceNo, nextSerializedInvoiceDate } from '@/lib/invoice-format';
import { nextSerializedLeadId } from '@/lib/lead-id';
import {
  createSandboxPayPalPayment,
  invalidatePayPalSync,
  paypalEnvironment,
  paypalIsConfigured,
  paypalNeedsSync,
  paypalWithdrawalLabels,
  syncPayPal,
} from '@/lib/paypal-sync';
import { reconcilePayPalPayouts } from '@/lib/paypal-reconciliation';
import { comparePaymentRows } from '@/lib/payment-row-order';
import { stripeAccountForOrganization } from '@/lib/provider-config';
import { invalidateStripePaymentSync, stripeNeedsSync, syncStripe } from '@/lib/stripe-sync';

const COUNTRY_MAP: Record<string, string> = {
  US: 'United States',
  GB: 'United Kingdom',
  UK: 'United Kingdom',
  CA: 'Canada',
  DE: 'Germany',
  IN: 'India',
  AU: 'Australia',
  FR: 'France',
  JP: 'Japan',
  SG: 'Singapore',
  BR: 'Brazil',
  HK: 'Hong Kong',
  MO: 'Macao',
  PS: 'Palestine',
};

function amount(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function decimalNumber(value: { toString(): string } | null): number | null {
  return value === null ? null : Number(value.toString());
}

function formattedDate(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date).replaceAll('/', '-');
}

function receivedDateTimestamp(value: string): number {
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(value);
  if (!match) return 0;
  const [, day, month, year] = match;
  const timestamp = Date.UTC(Number(year), Number(month) - 1, Number(day));
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function serializePayment(payment: {
  id: bigint;
  leadId: string | null;
  clientName: string | null;
  email: string | null;
  clientNameGateway: string | null;
  emailGateway: string | null;
  country: string | null;
  address: string | null;
  amountProcessed: { toString(): string } | null;
  amountReceived: { toString(): string } | null;
  paymentCurrency: string | null;
  settlementGross: { toString(): string } | null;
  settlementNet: { toString(): string } | null;
  settlementFee: { toString(): string } | null;
  receivedDate: string | null;
  scheduleDate: string | null;
  reflectDate: string | null;
  creditedAtBank: { toString(): string } | null;
  transferDate: string | null;
  serviceType: string | null;
  invoiceNo: string | null;
  invoiceDate: string | null;
  paymentMethod: string | null;
  stripePaymentIntentId: string | null;
  stripeChargeId: string | null;
  paypalTransactionId: string | null;
  stripePayoutId: string | null;
  settlementCurrency: string | null;
  source: string;
}) {
  return {
    id: safeIdNumber(payment.id),
    leadId: payment.leadId ?? '',
    clientName: payment.clientName ?? '',
    email: payment.email ?? '',
    clientNameGateway: payment.clientNameGateway ?? '',
    emailGateway: payment.emailGateway ?? '',
    country: payment.country ?? '',
    address: payment.address ?? '',
    amountProcessed: decimalNumber(payment.amountProcessed),
    amountReceived: decimalNumber(payment.amountReceived),
    paymentCurrency: (payment.paymentCurrency || 'USD').toUpperCase(),
    settlementGross: decimalNumber(payment.settlementGross),
    settlementNet: decimalNumber(payment.settlementNet),
    settlementFee: decimalNumber(payment.settlementFee),
    receivedDate: payment.receivedDate ?? '',
    scheduleDate: payment.scheduleDate ?? '',
    reflectDate: payment.reflectDate ?? '',
    creditedAtBank: decimalNumber(payment.creditedAtBank),
    transferDate: payment.transferDate ?? '',
    serviceType: payment.serviceType ?? '',
    invoiceNo: payment.invoiceNo ?? '',
    invoiceDate: payment.invoiceDate ?? '',
    paymentMethod: payment.paymentMethod ?? '',
    gatewayTransactionId: payment.paymentMethod === 'PayPal'
      ? payment.paypalTransactionId ?? ''
      : payment.stripeChargeId ?? payment.stripePaymentIntentId ?? '',
    stripePaymentIntentId: payment.stripePaymentIntentId,
    stripePayoutId: payment.stripePayoutId ?? '',
    settlementCurrency: payment.settlementCurrency ?? '',
    source: payment.source,
  };
}

function validationMessages(body: Record<string, unknown>): {
  errors: Record<string, string[]>;
  values: Record<string, unknown>;
} {
  const errors: Record<string, string[]> = {};
  const values: Record<string, unknown> = {};
  const strings = [
    ['leadId', 32, false],
    ['clientName', 255, true],
    ['email', 255, true],
    ['clientNameGateway', 255, false],
    ['emailGateway', 255, false],
    ['country', 64, false],
    ['address', 255, false],
    ['receivedDate', 32, false],
    ['scheduleDate', 32, false],
    ['reflectDate', 32, false],
    ['transferDate', 32, false],
    ['serviceType', 100, false],
    ['invoiceNo', 64, false],
    ['invoiceDate', 64, false],
  ] as const;
  for (const [field, max, required] of strings) {
    const raw = body[field];
    if (required && (typeof raw !== 'string' || raw.trim() === '')) {
      errors[field] = [`The ${field} field is required.`];
    } else if (raw !== undefined && raw !== null && typeof raw !== 'string') {
      errors[field] = [`The ${field} field must be a string.`];
    } else if (typeof raw === 'string') {
      if (raw.length > max) errors[field] = [`The ${field} must not be greater than ${max} characters.`];
      else values[field] = raw.trim();
    }
  }
  const email = values.email;
  if (typeof email === 'string' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = ['The email must be a valid email address.'];
  }
  for (const field of ['amountProcessed', 'amountReceived', 'creditedAtBank']) {
    const raw = body[field];
    if (raw === undefined || raw === null || raw === '') continue;
    const parsed = amount(raw);
    if (parsed === null || parsed < 0) {
      errors[field] = [`The ${field} must be a number greater than or equal to 0.`];
    } else {
      values[field] = parsed;
    }
  }
  if (body.paymentMethod !== undefined && body.paymentMethod !== null) {
    if (body.paymentMethod !== 'Stripe' && body.paymentMethod !== 'PayPal') {
      errors.paymentMethod = ['The selected payment method is invalid.'];
    } else {
      values.paymentMethod = body.paymentMethod;
    }
  }
  return { errors, values };
}

async function listPayments(request: NextRequest): Promise<NextResponse> {
  const context = await getAuthenticatedContext(request);
  if (!context) return jsonError('Unauthenticated.', 401);
  const organizationId = context.user.organizationId;
  if (!organizationId) {
    return jsonError('Assign this user to an organization before accessing payments.', 422);
  }

  const isAdmin = context.user.role === 'admin';
  const forceRefresh = request.nextUrl.searchParams.get('refresh') === '1';
  const paypalOnly = request.nextUrl.searchParams.get('paypal_only') === '1';
  const stripeAccount = await stripeAccountForOrganization(organizationId);
  const paypalConfigured = await paypalIsConfigured(organizationId);

  if (forceRefresh && !isAdmin) {
    return jsonError('Administrator access required to sync payments.', 403);
  }
  if (forceRefresh && isAdmin) {
    const stripeConfigured = Boolean(stripeAccount?.secret);
    if (
      (paypalOnly && !paypalConfigured) ||
      (!paypalOnly && !stripeConfigured && !paypalConfigured)
    ) {
      return NextResponse.json({
        error: paypalOnly
          ? 'PayPal is not configured for this organization.'
          : 'Stripe and PayPal are not configured for this organization.',
      }, { status: 422 });
    }

    const syncJobs: Promise<unknown>[] = [];
    if (!paypalOnly && stripeConfigured) {
      syncJobs.push(
        syncStripe(organizationId, {
          force: true,
          incremental: request.nextUrl.searchParams.get('full') !== '1',
        }).catch(() => {
          console.warn('Stripe payment sync skipped due to transient error.', {
            organizationId: organizationId.toString(),
          });
        })
      );
    }
    if (paypalConfigured) {
      syncJobs.push(
        syncPayPal(organizationId, true).catch((error) => {
          console.warn('PayPal transaction sync skipped due to transient error.', {
            organizationId: organizationId.toString(),
            error: error instanceof Error ? error.message : 'Unknown PayPal sync error.',
          });
        })
      );
    }
    if (syncJobs.length > 0) {
      await Promise.all(syncJobs);
    }
  }

  const environment = await paypalEnvironment(organizationId);
  await reconcilePayPalPayouts(organizationId, environment);
  const payments = await prisma.payment.findMany({
    where: { organizationId, source: { not: 'seed' } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  const paymentIds = payments.map((payment) => payment.id);
  const stripePayoutIds = payments
    .map((payment) => payment.stripePayoutId)
    .filter((id): id is string => Boolean(id));
  const [payouts, allocations, withdrawals] = await Promise.all([
    stripePayoutIds.length
      ? prisma.stripePayout.findMany({
          where: { organizationId, stripePayoutId: { in: stripePayoutIds } },
        })
      : Promise.resolve([]),
    paymentIds.length
      ? prisma.payPalCumulativeSettlementAllocation.findMany({
          where: {
            organizationId,
            environment,
            allocationStatus: 'ACTIVE',
            paymentId: { in: paymentIds },
          },
          include: { accountTransaction: true },
        })
      : Promise.resolve([]),
    prisma.payPalAccountTransaction.findMany({
      where: {
        organizationId,
        environment,
        eventCode: { in: Object.keys(paypalWithdrawalLabels) },
      },
      orderBy: [{ transactionTime: 'desc' }, { id: 'desc' }],
      take: 500,
    }),
  ]);
  const payoutById = new Map(payouts.map((payout) => [payout.stripePayoutId, payout]));
  const allocationCounts = new Map<bigint, Set<bigint>>();
  const payPalBatchTimeline = new Map<string, number>();
  const paymentById = new Map(payments.map(payment => [payment.id, payment]));
  const allocationsByPaymentId = new Map<
    bigint,
    typeof allocations
  >();
  for (const allocation of allocations) {
    const ids = allocationCounts.get(allocation.paypalAccountTransactionId) ?? new Set<bigint>();
    ids.add(allocation.paymentId);
    allocationCounts.set(allocation.paypalAccountTransactionId, ids);
    const paymentAllocations = allocationsByPaymentId.get(allocation.paymentId) ?? [];
    paymentAllocations.push(allocation);
    allocationsByPaymentId.set(allocation.paymentId, paymentAllocations);
    const payment = paymentById.get(allocation.paymentId);
    const receivedTimestamp = receivedDateTimestamp(payment?.receivedDate ?? '');
    const batchId = allocation.accountTransaction.transactionId;
    const currentTimeline = payPalBatchTimeline.get(batchId);
    if (currentTimeline === undefined || receivedTimestamp < currentTimeline) {
      payPalBatchTimeline.set(batchId, receivedTimestamp);
    }
  }

  const rowEntries = payments.flatMap((payment) => {
    const currentAllocations = payment.paymentMethod === 'PayPal'
      ? allocationsByPaymentId.get(payment.id) ?? []
      : [];
    const joined = currentAllocations.length ? currentAllocations : [null];
    return joined.map((allocation) => {
      const payout = payment.stripePayoutId ? payoutById.get(payment.stripePayoutId) : undefined;
      const withdrawal = allocation?.accountTransaction;
      const isPaidPayout = payout?.status.toLowerCase() === 'paid';
      const isPayPalPayout = Boolean(withdrawal) && withdrawal?.status?.toUpperCase() === 'S';
      const paypalPayoutAmount = withdrawal?.withdrawalAmount ?? withdrawal?.amount;
      const status = (withdrawal?.status ?? '').toUpperCase();
      const eventLabel = withdrawal ? paypalWithdrawalLabels[withdrawal.eventCode] ?? '' : '';
      const bankReference = withdrawal?.bankReferenceId?.trim() ?? '';
      const creditedAtBank = isPaidPayout && payout
        ? Number(payout.amount)
        : isPayPalPayout && paypalPayoutAmount
          ? Math.abs(Number(paypalPayoutAmount))
          : decimalNumber(payment.creditedAtBank);
      const transferDate = isPaidPayout && payout?.arrivalDate
        ? payout.arrivalDate
        : isPayPalPayout && withdrawal?.transactionTime
          ? formattedDate(withdrawal.transactionTime)
          : payment.transferDate ?? '';
      const paypalStatusLabel = withdrawal?.eventCode === 'T1101' || status === 'V'
        ? 'Reversed'
        : ({ I: 'Withdrawal Initiated', P: 'Processing', S: 'Completed by PayPal', V: 'Reversed', D: 'Failed', F: 'Failed' }[status] ?? 'Unknown');
      const payoutDestination = eventLabel
        ? `${eventLabel}${bankReference ? ` • Bank reference ${bankReference}` : ''}`
        : payout?.destinationLabel ?? '';
      const row = {
        ...serializePayment(payment),
        gatewayTransactionId: payment.paymentMethod === 'PayPal'
          ? payment.paypalTransactionId ?? ''
          : payment.stripeChargeId ?? payment.stripePaymentIntentId ?? '',
        reflectDate: isPaidPayout || isPayPalPayout ? '' : payment.reflectDate ?? '',
        creditedAtBank,
        transferDate,
        settlementCurrency: isPayPalPayout
          ? (withdrawal?.currency ?? '').toUpperCase()
          : payout?.currency ?? payment.settlementCurrency ?? '',
        payoutAmount: isPayPalPayout && paypalPayoutAmount
          ? Math.abs(Number(paypalPayoutAmount))
          : decimalNumber(payout?.amount ?? null),
        payoutStatus: isPayPalPayout ? paypalStatusLabel : payout?.status ?? '',
        payoutTransactionCount: isPayPalPayout
          ? allocationCounts.get(withdrawal?.id ?? BigInt(0))?.size ?? 0
          : payout?.transactionCount ?? 0,
        payoutDestination,
        paypalPayoutId: withdrawal?.transactionId ?? '',
        payoutAllocationId: allocation ? safeIdNumber(allocation.id) : null,
        payoutAllocationAmount: allocation ? Number(allocation.allocatedAmount) : null,
        payoutMatchingMethod: allocation?.matchingMethod ?? '',
      };
      const payoutGroupId = row.paypalPayoutId || (row.stripePayoutId ?? '');
      return {
        row,
        receivedTimestamp: receivedDateTimestamp(payment.receivedDate ?? ''),
        timelineTimestamp: payment.paymentMethod === 'PayPal' && payoutGroupId
          ? payPalBatchTimeline.get(payoutGroupId) ?? receivedDateTimestamp(payment.receivedDate ?? '')
          : receivedDateTimestamp(payment.receivedDate ?? ''),
        payoutGroupId,
        paymentMethod: payment.paymentMethod ?? '',
        payoutTimestamp: payout ? Number(payout.arrivalTimestamp) : 0,
        withdrawalTimestamp: withdrawal?.transactionTime?.getTime() ?? 0,
        createdTimestamp: payment.createdAt?.getTime() ?? 0,
        id: payment.id,
        rank: payment.source === 'manual' && !payment.stripePayoutId
          ? 0
          : payout
            ? 1
            : allocation
              ? 2
              : 3,
      };
    });
  }).sort(comparePaymentRows);

  const paypalWithdrawals = withdrawals.map((transaction) => {
    const status = (transaction.status ?? '').toUpperCase();
    return {
      transactionId: transaction.transactionId,
      eventCode: transaction.eventCode,
      eventLabel: paypalWithdrawalLabels[transaction.eventCode] ?? transaction.eventCode,
      amount: transaction.amount ? Math.abs(Number(transaction.amount)) : null,
      currency: (transaction.currency ?? '').toUpperCase(),
      status: transaction.eventCode === 'T1101' || status === 'V'
        ? 'Reversed'
        : ({ I: 'Withdrawal Initiated', P: 'Processing', S: 'Completed by PayPal', V: 'Reversed', D: 'Failed', F: 'Failed' }[status] ?? 'Unknown'),
      referenceId: transaction.paypalReferenceId ?? '',
      paymentTrackingId: transaction.paymentTrackingId ?? '',
      bankReferenceId: transaction.bankReferenceId ?? '',
      transactionTime: transaction.transactionTime?.toISOString() ?? '',
    };
  });
  const paypalPending = isAdmin && await paypalNeedsSync(organizationId);
  const stripePending = isAdmin && await stripeNeedsSync(organizationId);
  return NextResponse.json({
    data: rowEntries.map((entry) => entry.row),
    paypalWithdrawals,
    needsSync: paypalPending || stripePending,
    paypalNeedsSync: paypalPending,
  });
}

async function createPayment(request: NextRequest): Promise<NextResponse> {
  const context = await getAuthenticatedContext(request);
  if (!context) return jsonError('Unauthenticated.', 401);
  if (context.user.role !== 'admin') return jsonError('Administrator access required.', 403);
  if (!hasValidCsrf(request)) return jsonError('CSRF token mismatch.', 419);
  if (!context.user.organizationId) {
    return jsonError('Assign this user to an organization before accessing payments.', 422);
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return validationError({ request: ['The request body is invalid.'] });
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return validationError({ request: ['The request body is invalid.'] });
  }
  const validated = validationMessages(body as Record<string, unknown>);
  if (Object.keys(validated.errors).length) return validationError(validated.errors);

  const fields = validated.values;
  const organizationId = context.user.organizationId;
  const today = new Date();
  const receivedDate = (fields.receivedDate as string | undefined) || formattedDate(today);
  const scheduleDate = (fields.scheduleDate as string | undefined) ||
    formattedDate(new Date(today.getTime() + 86_400_000));
  const reflectDate = (fields.reflectDate as string | undefined) ||
    formattedDate(new Date(today.getTime() + 2 * 86_400_000));
  const transferDate = (fields.transferDate as string | undefined) ||
    formattedDate(new Date(today.getTime() + 3 * 86_400_000));
  let leadId = (fields.leadId as string | undefined) || '';
  if (!leadId) {
    leadId = await generateLeadId();
  } else if (await prisma.payment.findUnique({ where: { leadId }, select: { id: true } })) {
    return NextResponse.json({
      message: `Lead ID "${leadId}" already exists. Leave blank to auto-generate or enter a unique ID.`,
    }, { status: 422 });
  }
  const invoiceDate = (fields.invoiceDate as string | undefined) ||
    await nextSerializedInvoiceDate(receivedDate);
  const invoiceNo = (fields.invoiceNo as string | undefined) ||
    formatInvoiceNo(leadId, receivedDate);
  const processed = (fields.amountProcessed as number | undefined) ?? 0;
  const received = (fields.amountReceived as number | undefined) ??
    Math.round(processed * 0.971 * 100) / 100;
  const credited = (fields.creditedAtBank as number | undefined) ??
    Math.round(received * 84.25 * 100) / 100;
  const paymentMethod = (fields.paymentMethod as string | undefined) ?? 'Stripe';
  const stripeAccount = await stripeAccountForOrganization(organizationId);
  const serviceType = (fields.serviceType as string | undefined) || 'Digital Marketing';
  const clientName = (fields.clientName as string).trim();
  const email = (fields.email as string).trim();
  const country = (fields.country as string | undefined) || 'United States';
  const address = (fields.address as string | undefined) || '500 Market St, San Francisco, CA';
  const countryIso = Object.entries(COUNTRY_MAP).find(([, name]) => name === country)?.[0] ?? 'US';
  let stripeIntentId: string | null = null;
  let stripeChargeId: string | null = null;
  let stripeWarning: string | null = null;
  let paypalTransactionId: string | null = null;
  let paypalEnv: 'sandbox' | 'live' | null = null;
  let paypalSettlementGross: number | null = null;
  let paypalSettlementFee: number | null = null;
  let paypalSettlementNet: number | null = null;
  let paypalSettlementCurrency: string | null = null;
  let paypalWarning: string | null = null;

  if (paymentMethod === 'Stripe' && stripeAccount?.secret && processed > 0) {
    try {
      const stripe = new Stripe(stripeAccount.secret);
      const customer = await stripe.customers.create({
        name: clientName,
        email,
        address: { line1: address, country: countryIso },
        metadata: { lead_id: leadId },
      });
      const intentPayload: Stripe.PaymentIntentCreateParams = {
        amount: Math.max(50, Math.round(processed * 100)),
        currency: 'usd',
        customer: customer.id,
        automatic_payment_methods: { enabled: true, allow_redirects: 'never' },
        receipt_email: email,
        description: `${serviceType} - ${invoiceNo}`,
        metadata: {
          lead_id: leadId,
          invoice_no: invoiceNo,
          service_type: serviceType,
          client_name: clientName,
        },
      };
      if (stripeAccount.mode === 'test') {
        intentPayload.payment_method = 'pm_card_visa';
        intentPayload.confirm = true;
      }
      const intent = await stripe.paymentIntents.create(intentPayload);
      stripeIntentId = intent.id;
      stripeChargeId = typeof intent.latest_charge === 'string' ? intent.latest_charge : null;
    } catch (error) {
      stripeWarning = error instanceof Error ? error.message : 'Stripe request failed.';
    }
  } else if (paymentMethod === 'PayPal' && processed > 0) {
    try {
      const result = await createSandboxPayPalPayment({
        organizationId,
        leadId,
        clientName,
        invoiceNo,
        description: `${serviceType} - ${invoiceNo}`,
        amount: processed,
        countryIso,
      });
      if (result) {
        paypalTransactionId = result.captureId;
        paypalEnv = result.environment;
        paypalSettlementGross = result.gross;
        paypalSettlementFee = result.fee;
        paypalSettlementNet = result.net;
        paypalSettlementCurrency = result.currency;
      }
    } catch (error) {
      paypalWarning = error instanceof Error ? error.message : 'PayPal request failed.';
    }
  }

  const resolvedReceived = paypalSettlementNet ?? received;
  const payment = await prisma.payment.create({
    data: {
      organizationId,
      leadId,
      clientName,
      email,
      clientNameGateway: (fields.clientNameGateway as string | undefined) || `${clientName} Corp`,
      emailGateway: (fields.emailGateway as string | undefined) || email,
      country,
      address,
      amountProcessed: processed,
      amountReceived: resolvedReceived,
      paymentCurrency: 'USD',
      receivedDate,
      scheduleDate,
      reflectDate,
      creditedAtBank: credited,
      transferDate,
      serviceType,
      invoiceNo: invoiceNo.slice(0, 64),
      invoiceDate,
      paymentMethod,
      stripePaymentIntentId: stripeIntentId,
      stripeChargeId,
      paypalTransactionId,
      paypalEnvironment: paypalEnv,
      settlementGross: paypalSettlementGross,
      settlementFee: paypalSettlementFee,
      settlementNet: paypalSettlementNet,
      settlementCurrency: paypalSettlementCurrency,
      source: 'manual',
      createdAt: today,
      updatedAt: today,
    },
  });
  if (paymentMethod === 'PayPal') {
    await invalidatePayPalSync(organizationId);
  } else {
    await invalidateStripePaymentSync(organizationId);
  }
  return NextResponse.json({
    data: serializePayment(payment),
    stripeIntentId,
    stripeWarning,
    paypalTransactionId,
    paypalWarning,
  }, { status: 201 });
}

async function generateLeadId(): Promise<string> {
  return nextSerializedLeadId();
}

async function deletePayments(request: NextRequest): Promise<NextResponse> {
  const context = await getAuthenticatedContext(request);
  if (!context) return jsonError('Unauthenticated.', 401);
  if (context.user.role !== 'admin') return jsonError('Administrator access required.', 403);
  if (!hasValidCsrf(request)) return jsonError('CSRF token mismatch.', 419);
  if (!context.user.organizationId) {
    return jsonError('Assign this user to an organization before accessing payments.', 422);
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ deleted: 0 });
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ deleted: 0 });
  }
  const ids = (body as Record<string, unknown>).ids;
  if (!Array.isArray(ids) || ids.length === 0) return NextResponse.json({ deleted: 0 });
  const paymentIds = ids
    .map((id) => typeof id === 'number' || typeof id === 'string' ? Number(id) : NaN)
    .filter((id) => Number.isSafeInteger(id) && id > 0)
    .map((id) => BigInt(id));
  const result = await prisma.payment.deleteMany({
    where: { organizationId: context.user.organizationId, id: { in: paymentIds } },
  });
  return NextResponse.json({ deleted: result.count });
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  return listPayments(request);
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  return createPayment(request);
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  return deletePayments(request);
}
