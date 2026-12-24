import 'server-only';

import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCache, setCache, setCacheForever, deleteCache } from '@/lib/database-cache';
import {
  hasSerializedInvoiceDate,
  resolvePayPalInvoiceDate,
  resolvePayPalInvoiceNo,
} from '@/lib/invoice-format';
import { nextSerializedLeadId } from '@/lib/lead-id';
import { paypalAccountForOrganization } from '@/lib/provider-config';

const CORE_CUSTOMER_PAYMENT_CODES = ['T0002', 'T0006'];
const EXTRA_CUSTOMER_PAYMENT_CODES = ['T0000', 'T0003', 'T0007'];
const WITHDRAWAL_EVENT_LABELS: Record<string, string> = {
  T0400: 'General withdrawal to bank account',
  T0401: 'Automatic bank sweep',
  T0403: 'Manual bank withdrawal',
  T1101: 'Reversal of ACH withdrawal',
};
const COMPLETED_WITHDRAWAL_CODES = ['T0400', 'T0401', 'T0403'];
const WINDOW_DAYS = 30;
const HISTORY_DAYS = 90;
const MAX_REQUESTS_PER_RUN = 10;

type JsonRecord = Record<string, unknown>;
type SyncProgress = { end: string; page: number };

function isRecord(value: unknown): value is JsonRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function getPath(value: unknown, ...keys: string[]): unknown {
  let current = value;
  for (const key of keys) {
    if (!isRecord(current)) return undefined;
    current = current[key];
  }
  return current;
}

function stringValue(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function decimalValue(value: unknown, places: number): Prisma.Decimal | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const parsed = new Prisma.Decimal(value);
  return parsed.isFinite() ? parsed.abs().toDecimalPlaces(places) : null;
}

function dateValue(value: unknown): Date | null {
  if (typeof value !== 'string') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function cacheKey(organizationId: bigint, suffix: string): string {
  return `paypal:organization:${organizationId}:${suffix}`;
}

function lastSyncKey(organizationId: bigint): string {
  return cacheKey(organizationId, 'last_sync_at');
}

function backfillKey(organizationId: bigint, environment: string): string {
  return cacheKey(organizationId, `${environment}:withdrawal_backfill_v2`);
}

function progressKey(organizationId: bigint, environment: string): string {
  return cacheKey(organizationId, `${environment}:sync_progress_v3`);
}

export async function invalidatePayPalSync(organizationId: bigint): Promise<void> {
  await deleteCache(lastSyncKey(organizationId));
}

export interface InternalPayPalPaymentResult {
  orderId: string;
  captureId: string;
  environment: 'sandbox' | 'live';
  gross: number;
  fee: number | null;
  net: number | null;
  currency: string;
}

export async function createSandboxPayPalPayment(input: {
  organizationId: bigint;
  leadId: string;
  clientName: string;
  invoiceNo: string;
  description: string;
  amount: number;
  countryIso?: string;
}): Promise<InternalPayPalPaymentResult | null> {
  const account = await paypalAccountForOrganization(input.organizationId);
  if (!account?.clientId || !account.clientSecret || account.mode !== 'sandbox' || input.amount <= 0) {
    return null;
  }

  const baseUrl = 'https://api-m.sandbox.paypal.com';
  const credentials = Buffer.from(`${account.clientId}:${account.clientSecret}`).toString('base64');
  const tokenResponse = await fetch(`${baseUrl}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(15_000),
  });
  const tokenJson: unknown = await tokenResponse.json().catch(() => null);
  const token = isRecord(tokenJson) ? stringValue(tokenJson.access_token) : null;
  if (!tokenResponse.ok || !token) {
    throw new Error('Unable to authenticate with PayPal to create payment.');
  }

  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  const createResponse = await fetch(`${baseUrl}/v2/checkout/orders`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      intent: 'CAPTURE',
      purchase_units: [
        {
          reference_id: input.leadId,
          custom_id: input.leadId,
          invoice_id: input.invoiceNo.slice(0, 64),
          description: input.description.slice(0, 127),
          amount: {
            currency_code: 'USD',
            value: input.amount.toFixed(2),
          },
        },
      ],
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const orderJson: unknown = await createResponse.json().catch(() => null);
  const orderId = isRecord(orderJson) ? stringValue(orderJson.id) : null;
  if (!createResponse.ok || !orderId) {
    const detail = isRecord(orderJson) ? stringValue(orderJson.message) : null;
    throw new Error(detail || `PayPal order creation failed (${createResponse.status}).`);
  }

  const confirmResponse = await fetch(`${baseUrl}/v2/checkout/orders/${orderId}/confirm-payment-source`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      payment_source: {
        card: {
          name: input.clientName.slice(0, 127) || 'Sandbox Customer',
          number: '4111111111111111',
          expiry: '2028-12',
          security_code: '123',
          ...(input.countryIso && /^[A-Z]{2}$/.test(input.countryIso)
            ? { billing_address: { country_code: input.countryIso } }
            : {}),
        },
      },
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const confirmJson: unknown = await confirmResponse.json().catch(() => null);
  if (!confirmResponse.ok) {
    const detail = isRecord(confirmJson) ? stringValue(confirmJson.message) : null;
    throw new Error(detail || `PayPal sandbox payment confirmation failed (${confirmResponse.status}).`);
  }

  const captureResponse = await fetch(`${baseUrl}/v2/checkout/orders/${orderId}/capture`, {
    method: 'POST',
    headers,
    body: '{}',
    signal: AbortSignal.timeout(15_000),
  });
  const captureJson: unknown = await captureResponse.json().catch(() => null);
  if (!captureResponse.ok || !isRecord(captureJson)) {
    const detail = isRecord(captureJson) ? stringValue(captureJson.message) : null;
    throw new Error(detail || `PayPal capture failed (${captureResponse.status}).`);
  }

  const purchaseUnits = Array.isArray(captureJson.purchase_units) ? captureJson.purchase_units : [];
  const firstUnit = purchaseUnits[0];
  const captures = isRecord(firstUnit) && isRecord(firstUnit.payments) && Array.isArray(firstUnit.payments.captures)
    ? firstUnit.payments.captures
    : [];
  const firstCapture = captures[0];
  const captureId = isRecord(firstCapture) ? stringValue(firstCapture.id) : null;
  if (!captureId) {
    throw new Error('PayPal capture succeeded without returning a capture transaction ID.');
  }

  const grossDecimal = decimalValue(getPath(firstCapture, 'seller_receivable_breakdown', 'gross_amount', 'value'), 2) ??
    decimalValue(getPath(firstCapture, 'amount', 'value'), 2);
  const feeDecimal = decimalValue(getPath(firstCapture, 'seller_receivable_breakdown', 'paypal_fee', 'value'), 2);
  const netDecimal = decimalValue(getPath(firstCapture, 'seller_receivable_breakdown', 'net_amount', 'value'), 2);
  const currency = (
    stringValue(getPath(firstCapture, 'seller_receivable_breakdown', 'net_amount', 'currency_code')) ??
    stringValue(getPath(firstCapture, 'amount', 'currency_code')) ??
    'USD'
  ).toUpperCase();

  return {
    orderId,
    captureId,
    environment: 'sandbox',
    gross: grossDecimal ? Number(grossDecimal.toString()) : input.amount,
    fee: feeDecimal ? Number(feeDecimal.toString()) : null,
    net: netDecimal ? Number(netDecimal.toString()) : null,
    currency,
  };
}

function historyFloor(now: Date): Date {
  return addDays(now, -HISTORY_DAYS);
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date).replaceAll('/', '-');
}

export async function uniqueLeadId(): Promise<string> {
  return nextSerializedLeadId();
}

function transactionAddress(value: unknown): string | null {
  const address = getPath(value, 'shipping_info', 'address');
  if (!isRecord(address)) return null;
  const parts = [
    address.address_line_1,
    address.address_line_2,
    address.admin_area_2,
    address.admin_area_1,
    address.postal_code,
    address.country_code,
  ].filter((part): part is string => typeof part === 'string' && part.trim() !== '');
  return parts.length ? parts.join(', ') : null;
}

async function accessToken(
  organizationId: bigint,
  account: NonNullable<Awaited<ReturnType<typeof paypalAccountForOrganization>>>
): Promise<string> {
  const baseUrl = account.mode === 'live'
    ? 'https://api-m.paypal.com'
    : 'https://api-m.sandbox.paypal.com';
  const credentials = Buffer.from(`${account.clientId}:${account.clientSecret}`).toString('base64');
  const response = await fetch(`${baseUrl}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(15_000),
  });
  const result: unknown = await response.json().catch(() => null);
  const token = isRecord(result) ? stringValue(result.access_token) : null;
  if (!response.ok || !token) {
    console.warn('PayPal token request failed.', { organizationId: organizationId.toString(), status: response.status });
    throw new Error('Unable to authenticate with PayPal for transaction sync.');
  }
  return token;
}

async function upsertTransaction(
  organizationId: bigint,
  environment: string,
  transaction: JsonRecord
): Promise<boolean> {
  const info = isRecord(transaction.transaction_info) ? transaction.transaction_info : {};
  const transactionId = stringValue(info.transaction_id);
  const eventCode = (stringValue(info.transaction_event_code) ?? '').toUpperCase();
  const grossValue = getPath(info, 'transaction_amount', 'value');
  const paymentCurrency = (stringValue(getPath(info, 'transaction_amount', 'currency_code')) ?? '').toUpperCase();
  if (!transactionId) return false;

  if (Object.prototype.hasOwnProperty.call(WITHDRAWAL_EVENT_LABELS, eventCode)) {
    const amount = decimalValue(grossValue, 2);
    const transactionTime =
      dateValue(info.transaction_initiation_date) ??
      dateValue(info.transaction_updated_date);
    const now = new Date();
    await prisma.payPalAccountTransaction.upsert({
      where: {
        organizationId_environment_transactionId: { organizationId, environment, transactionId },
      },
      create: {
        organizationId,
        environment,
        transactionId,
        eventCode,
        status: (stringValue(info.transaction_status) ?? '').toUpperCase(),
        amount,
        currency: paymentCurrency || null,
        paypalReferenceId: stringValue(info.paypal_reference_id),
        paypalReferenceIdType: stringValue(info.paypal_reference_id_type),
        paymentTrackingId: stringValue(info.payment_tracking_id),
        bankReferenceId: stringValue(info.bank_reference_id),
        feeAmount: decimalValue(getPath(info, 'fee_amount', 'value'), 8),
        netAmount: decimalValue(getPath(info, 'net_amount', 'value'), 8),
        withdrawalAmount: COMPLETED_WITHDRAWAL_CODES.includes(eventCode)
          ? decimalValue(grossValue, 8)
          : null,
        availableBalance: decimalValue(getPath(info, 'available_balance', 'value'), 8),
        availableBalanceCurrency: stringValue(getPath(info, 'available_balance', 'currency_code')),
        rawData: transaction as Prisma.InputJsonValue,
        transactionTime,
        subject: stringValue(info.transaction_subject) ?? stringValue(info.transaction_note),
        createdAt: now,
        updatedAt: now,
      },
      update: {
        eventCode,
        status: (stringValue(info.transaction_status) ?? '').toUpperCase(),
        amount,
        currency: paymentCurrency || null,
        paypalReferenceId: stringValue(info.paypal_reference_id),
        paypalReferenceIdType: stringValue(info.paypal_reference_id_type),
        paymentTrackingId: stringValue(info.payment_tracking_id),
        bankReferenceId: stringValue(info.bank_reference_id),
        feeAmount: decimalValue(getPath(info, 'fee_amount', 'value'), 8),
        netAmount: decimalValue(getPath(info, 'net_amount', 'value'), 8),
        withdrawalAmount: COMPLETED_WITHDRAWAL_CODES.includes(eventCode)
          ? decimalValue(grossValue, 8)
          : null,
        availableBalance: decimalValue(getPath(info, 'available_balance', 'value'), 8),
        availableBalanceCurrency: stringValue(getPath(info, 'available_balance', 'currency_code')),
        rawData: transaction as Prisma.InputJsonValue,
        transactionTime,
        subject: stringValue(info.transaction_subject) ?? stringValue(info.transaction_note),
        updatedAt: now,
      },
    });
    return true;
  }

  const status = (stringValue(info.transaction_status) ?? '').toUpperCase();
  const gross = decimalValue(grossValue, 2);
  const payer = isRecord(transaction.payer_info) ? transaction.payer_info : {};
  const payerName = stringValue(getPath(payer, 'payer_name', 'alternate_full_name')) ??
    stringValue(getPath(payer, 'payer_name', 'full_name')) ??
    ([
      stringValue(getPath(payer, 'payer_name', 'given_name')),
      stringValue(getPath(payer, 'payer_name', 'surname')),
    ].filter(Boolean).join(' ') ||
      stringValue(getPath(transaction, 'shipping_info', 'name')));
  const email = stringValue(payer.email_address);
  const isSupportedCustomerCode =
    CORE_CUSTOMER_PAYMENT_CODES.includes(eventCode) ||
    (EXTRA_CUSTOMER_PAYMENT_CODES.includes(eventCode) && Boolean(payerName || email));
  if (
    !isSupportedCustomerCode ||
    status !== 'S' ||
    !gross ||
    gross.lte(0) ||
    !/^[A-Z]{3}$/.test(paymentCurrency)
  ) {
    await prisma.payment.deleteMany({
      where: {
        organizationId,
        paypalTransactionId: transactionId,
        source: 'paypal_sync',
        paypalEnvironment: null,
      },
    });
    return false;
  }

  const feeRaw = getPath(info, 'fee_amount', 'value');
  const fee = decimalValue(feeRaw, 2);
  const feeCurrency = (stringValue(getPath(info, 'fee_amount', 'currency_code')) ?? paymentCurrency).toUpperCase();
  const netRaw = getPath(info, 'net_amount', 'value');
  const netCurrency = (stringValue(getPath(info, 'net_amount', 'currency_code')) ?? '').toUpperCase();
  const settlementCurrency = netRaw !== undefined && netCurrency ? netCurrency : paymentCurrency;
  const net = decimalValue(netRaw, 2) ??
    (fee && (!feeCurrency || feeCurrency === paymentCurrency)
      ? Prisma.Decimal.max(gross.minus(fee), 0).toDecimalPlaces(2)
      : null);
  const settlementGross = paymentCurrency === settlementCurrency ? gross : null;
  const settlementFee = fee && (!feeCurrency || feeCurrency === settlementCurrency) ? fee : null;
  const created =
    dateValue(info.transaction_initiation_date) ??
    dateValue(info.transaction_updated_date) ??
    new Date();
  const existing = await prisma.payment.findFirst({
    where: { organizationId, paypalTransactionId: transactionId },
  });
  const leadId = existing?.leadId ?? await uniqueLeadId();
  const receivedDate = formatDate(created);
  const invoiceId = stringValue(info.invoice_id);
  const invoiceNo = resolvePayPalInvoiceNo({
    existingInvoiceNo: existing?.invoiceNo,
    gatewayInvoiceId: invoiceId,
    leadId,
    receivedDate,
  });
  const invoiceDate = await resolvePayPalInvoiceDate({
    existingInvoiceDate: existing?.invoiceDate,
    receivedDate,
  });
  const description = stringValue(info.transaction_subject);
  const resolvedClientName = payerName || existing?.clientName || null;
  const resolvedEmail = email || existing?.email || null;
  const values = {
    leadId,
    clientName: resolvedClientName,
    email: resolvedEmail,
    clientNameGateway: payerName || existing?.clientNameGateway || null,
    emailGateway: email || existing?.emailGateway || null,
    country: stringValue(payer.country_code) ?? existing?.country ?? null,
    address: transactionAddress(transaction) ?? existing?.address ?? null,
    amountProcessed: gross,
    amountReceived: net,
    paymentCurrency,
    paypalEnvironment: environment,
    receivedDate,
    serviceType: (description ?? 'PayPal payment').slice(0, 100),
    invoiceNo,
    invoiceDate,
    paymentMethod: 'PayPal',
    settlementGross,
    settlementFee,
    settlementNet: net,
    settlementCurrency,
    source: existing?.source === 'paypal_webhook' ? 'paypal_webhook' : 'paypal_sync',
    createdAt: created,
    updatedAt: created,
  };
  await prisma.payment.upsert({
    where: {
      organizationId_paypalTransactionId: { organizationId, paypalTransactionId: transactionId },
    },
    create: { organizationId, paypalTransactionId: transactionId, ...values },
    update: values,
  });
  return true;
}

export async function paypalEnvironment(organizationId: bigint): Promise<'sandbox' | 'live'> {
  const account = await paypalAccountForOrganization(organizationId);
  return account?.mode ?? 'sandbox';
}

export async function paypalIsConfigured(organizationId: bigint): Promise<boolean> {
  const account = await paypalAccountForOrganization(organizationId);
  return Boolean(account?.clientId && account.clientSecret);
}

export async function paypalNeedsSync(organizationId: bigint): Promise<boolean> {
  if (!(await paypalIsConfigured(organizationId))) return false;
  const environment = await paypalEnvironment(organizationId);
  return !(await getCache(lastSyncKey(organizationId))) ||
    !(await getCache(backfillKey(organizationId, environment)));
}

async function syncPayPalWindowPage(input: {
  baseUrl: string;
  token: string;
  organizationId: bigint;
  environment: string;
  start: Date;
  end: Date;
  page: number;
  skipCompleteExisting?: boolean;
}): Promise<{ synced: number; totalPages: number }> {
  const url = new URL(`${input.baseUrl}/v1/reporting/transactions`);
  url.searchParams.set('start_date', input.start.toISOString());
  url.searchParams.set('end_date', input.end.toISOString());
  url.searchParams.set('fields', 'all');
  url.searchParams.set('page_size', '100');
  url.searchParams.set('page', String(input.page));
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${input.token}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(20_000),
  });
  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    console.warn('PayPal transaction search failed.', {
      organizationId: input.organizationId.toString(),
      status: response.status,
    });
    throw new Error(`PayPal transaction search failed with status ${response.status}.`);
  }
  if (!isRecord(result) || !Array.isArray(result.transaction_details)) {
    throw new Error('PayPal returned an invalid transaction search response.');
  }

  let completePayments: Set<string> | null = null;
  let existingWithdrawals: Map<string, { status: string; eventCode: string }> | null = null;
  if (input.skipCompleteExisting) {
    const txIds = result.transaction_details
      .map((tx) => (isRecord(tx) ? stringValue(getPath(tx, 'transaction_info', 'transaction_id')) : null))
      .filter((id): id is string => Boolean(id));
    if (txIds.length > 0) {
      const [payments, withdrawals] = await Promise.all([
        prisma.payment.findMany({
          where: {
            organizationId: input.organizationId,
            paypalEnvironment: input.environment,
            paypalTransactionId: { in: txIds },
          },
          select: {
            paypalTransactionId: true,
            clientName: true,
            email: true,
            invoiceNo: true,
            invoiceDate: true,
          },
        }),
        prisma.payPalAccountTransaction.findMany({
          where: {
            organizationId: input.organizationId,
            environment: input.environment,
            transactionId: { in: txIds },
          },
          select: { transactionId: true, status: true, eventCode: true },
        }),
      ]);
      completePayments = new Set(
        payments
          .filter(
            (row) =>
              row.paypalTransactionId &&
              row.clientName &&
              row.email &&
              !row.invoiceNo?.startsWith('PAYPAL-') &&
              hasSerializedInvoiceDate(row.invoiceDate)
          )
          .map((row) => row.paypalTransactionId as string)
      );
      existingWithdrawals = new Map(
        withdrawals.map((row) => [
          row.transactionId,
          { status: (row.status ?? '').toUpperCase(), eventCode: row.eventCode.toUpperCase() },
        ])
      );
    }
  }

  let synced = 0;
  for (const transaction of result.transaction_details) {
    if (!isRecord(transaction)) continue;
    if (completePayments && existingWithdrawals) {
      const info = isRecord(transaction.transaction_info) ? transaction.transaction_info : {};
      const transactionId = stringValue(info.transaction_id);
      const eventCode = (stringValue(info.transaction_event_code) ?? '').toUpperCase();
      const status = (stringValue(info.transaction_status) ?? '').toUpperCase();
      if (transactionId) {
        if (Object.prototype.hasOwnProperty.call(WITHDRAWAL_EVENT_LABELS, eventCode)) {
          const existing = existingWithdrawals.get(transactionId);
          if (existing && existing.status === status && existing.eventCode === eventCode) {
            continue;
          }
        } else if (completePayments.has(transactionId)) {
          continue;
        }
      }
    }
    if (await upsertTransaction(input.organizationId, input.environment, transaction)) {
      synced++;
    }
  }
  return {
    synced,
    totalPages: Math.max(1, Number(result.total_pages) || 1),
  };
}

async function knownSubscriptionIds(
  baseUrl: string,
  token: string,
  organizationId: bigint,
  environment: string
): Promise<string[]> {
  const ids = new Set<string>();
  const storedEvents = await prisma.webhookEvent.findMany({
    where: { provider: 'paypal', organizationId, environment },
    orderBy: { id: 'desc' },
    take: 100,
    select: { payload: true },
  });
  for (const row of storedEvents) {
    const subId = stringValue(getPath(row.payload, 'resource', 'billing_agreement_id'));
    if (subId) ids.add(subId);
  }

  try {
    const response = await fetch(`${baseUrl}/v1/notifications/webhooks-events?page_size=25`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) {
      const body: unknown = await response.json().catch(() => null);
      const events = isRecord(body) && Array.isArray(body.events) ? body.events : [];
      for (const event of events) {
        if (!isRecord(event)) continue;
        const subId = stringValue(getPath(event, 'resource', 'billing_agreement_id'));
        if (subId) ids.add(subId);
      }
    }
  } catch {
    // Best-effort subscription discovery from PayPal webhook history.
  }

  return [...ids];
}

async function syncSubscriptionTransactions(input: {
  baseUrl: string;
  token: string;
  organizationId: bigint;
  environment: string;
  start: Date;
  end: Date;
}): Promise<number> {
  const subscriptionIds = await knownSubscriptionIds(
    input.baseUrl,
    input.token,
    input.organizationId,
    input.environment
  );
  let synced = 0;

  for (const subscriptionId of subscriptionIds) {
    try {
      const url = new URL(
        `${input.baseUrl}/v1/billing/subscriptions/${encodeURIComponent(subscriptionId)}/transactions`
      );
      url.searchParams.set('start_time', input.start.toISOString());
      url.searchParams.set('end_time', input.end.toISOString());
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${input.token}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) continue;
      const body: unknown = await response.json().catch(() => null);
      const transactions = isRecord(body) && Array.isArray(body.transactions)
        ? body.transactions
        : [];

      for (const tx of transactions) {
        if (!isRecord(tx)) continue;
        const transactionId = stringValue(tx.id);
        const status = (stringValue(tx.status) ?? '').toUpperCase();
        if (!transactionId || !['COMPLETED', 'PENDING'].includes(status)) continue;

        const gross = decimalValue(getPath(tx, 'amount_with_breakdown', 'gross_amount', 'value'), 2);
        const paymentCurrency = (
          stringValue(getPath(tx, 'amount_with_breakdown', 'gross_amount', 'currency_code')) ?? ''
        ).toUpperCase();
        if (!gross || gross.lte(0) || !/^[A-Z]{3}$/.test(paymentCurrency)) continue;

        const fee = decimalValue(getPath(tx, 'amount_with_breakdown', 'fee_amount', 'value'), 2);
        const feeCurrency = (
          stringValue(getPath(tx, 'amount_with_breakdown', 'fee_amount', 'currency_code')) ??
          paymentCurrency
        ).toUpperCase();
        const netRaw = getPath(tx, 'amount_with_breakdown', 'net_amount', 'value');
        const netCurrency = (
          stringValue(getPath(tx, 'amount_with_breakdown', 'net_amount', 'currency_code')) ??
          paymentCurrency
        ).toUpperCase();
        const settlementCurrency = netRaw !== undefined && netCurrency ? netCurrency : paymentCurrency;
        const net = decimalValue(netRaw, 2) ??
          (fee && feeCurrency === paymentCurrency
            ? Prisma.Decimal.max(gross.minus(fee), 0).toDecimalPlaces(2)
            : gross);
        const created = dateValue(tx.time) ?? new Date();
        const payerName = [
          stringValue(getPath(tx, 'payer_name', 'given_name')),
          stringValue(getPath(tx, 'payer_name', 'surname')),
        ].filter(Boolean).join(' ') || null;
        const email = stringValue(tx.payer_email);

        const existing = await prisma.payment.findFirst({
          where: { organizationId: input.organizationId, paypalTransactionId: transactionId },
        });
        const leadId = existing?.leadId ?? await uniqueLeadId();
        const receivedDate = formatDate(created);
        const invoiceNo = resolvePayPalInvoiceNo({
          existingInvoiceNo: existing?.invoiceNo,
          gatewayInvoiceId: null,
          leadId,
          receivedDate,
        });
        const invoiceDate = await resolvePayPalInvoiceDate({
          existingInvoiceDate: existing?.invoiceDate,
          receivedDate,
        });
        const values = {
          leadId,
          clientName: payerName || existing?.clientName || null,
          email: email || existing?.email || null,
          clientNameGateway: payerName || existing?.clientNameGateway || null,
          emailGateway: email || existing?.emailGateway || null,
          amountProcessed: gross,
          amountReceived: net,
          paymentCurrency,
          paypalEnvironment: input.environment,
          receivedDate,
          serviceType: existing?.serviceType || 'Recurring payment',
          invoiceNo,
          invoiceDate,
          paymentMethod: 'PayPal',
          settlementGross: paymentCurrency === settlementCurrency ? gross : null,
          settlementFee: fee && feeCurrency === settlementCurrency ? fee : null,
          settlementNet: net,
          settlementCurrency,
          source: existing?.source === 'paypal_webhook' ? 'paypal_webhook' : 'paypal_sync',
          createdAt: created,
          updatedAt: created,
        };
        await prisma.payment.upsert({
          where: {
            organizationId_paypalTransactionId: {
              organizationId: input.organizationId,
              paypalTransactionId: transactionId,
            },
          },
          create: {
            organizationId: input.organizationId,
            paypalTransactionId: transactionId,
            ...values,
          },
          update: values,
        });
        synced++;
      }
    } catch {
      // Continue syncing remaining subscriptions or reporting transactions.
    }
  }

  return synced;
}

export async function syncPayPal(organizationId: bigint, force = false): Promise<number> {
  const organization = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { id: true },
  });
  const account = await paypalAccountForOrganization(organizationId);
  if (!organization || !account?.clientId || !account.clientSecret) return 0;

  const environment = account.mode;
  const syncKey = lastSyncKey(organizationId);
  const completedKey = backfillKey(organizationId, environment);
  const backfillComplete = Boolean(await getCache(completedKey));
  const progressCacheKey = progressKey(organizationId, environment);
  if (!force && await getCache(syncKey) && backfillComplete) return 0;

  const baseUrl = environment === 'live'
    ? 'https://api-m.paypal.com'
    : 'https://api-m.sandbox.paypal.com';
  const token = await accessToken(organizationId, account);
  const end = new Date();
  const floor = historyFloor(end);
  const progressRaw = await getCache(progressCacheKey);
  let synced = await syncSubscriptionTransactions({
    baseUrl,
    token,
    organizationId,
    environment,
    start: addDays(end, -2),
    end,
  });
  let requestCount = 0;

  if (!backfillComplete) {
    let cursorEnd = end;
    let page = 1;
    if (progressRaw) {
      try {
        const progress: unknown = JSON.parse(progressRaw);
        if (isRecord(progress) && typeof progress.end === 'string') {
          const cachedEnd = new Date(progress.end);
          if (!Number.isNaN(cachedEnd.getTime())) {
            cursorEnd = cachedEnd;
            page = Math.max(1, Number(progress.page) || 1);
          }
        }
      } catch {
        // Restart backfill from newest transactions if cached progress is unreadable.
      }

      // Always pull recent transactions first so new PayPal payments are never blocked behind older backfill pages.
      const recentStart = new Date(Math.max(addDays(end, -7).getTime(), floor.getTime()));
      let recentPage = 1;
      while (requestCount < 3) {
        const recentBatch = await syncPayPalWindowPage({
          baseUrl,
          token,
          organizationId,
          environment,
          start: recentStart,
          end,
          page: recentPage,
        });
        synced += recentBatch.synced;
        requestCount++;
        if (recentPage >= recentBatch.totalPages) break;
        recentPage++;
      }
    }

    while (cursorEnd.getTime() > floor.getTime() && requestCount < MAX_REQUESTS_PER_RUN) {
      const windowStart = new Date(Math.max(addDays(cursorEnd, -WINDOW_DAYS).getTime(), floor.getTime()));
      const batch = await syncPayPalWindowPage({
        baseUrl,
        token,
        organizationId,
        environment,
        start: windowStart,
        end: cursorEnd,
        page,
        skipCompleteExisting: true,
      });
      synced += batch.synced;
      requestCount++;
      if (page < batch.totalPages) {
        page++;
      } else {
        cursorEnd = new Date(windowStart.getTime() - 1000);
        page = 1;
      }
    }

    if (cursorEnd.getTime() <= floor.getTime()) {
      await setCache(syncKey, String(Math.floor(end.getTime() / 1000)), 60);
      await setCacheForever(completedKey, '1');
      await deleteCache(progressCacheKey);
    } else {
      await deleteCache(syncKey);
      const progress: SyncProgress = { end: cursorEnd.toISOString(), page };
      await setCacheForever(progressCacheKey, JSON.stringify(progress));
    }
    return synced;
  }

  let start: Date;
  let page = 1;
  const cachedSyncTime = Number(await getCache(syncKey));
  if (Number.isFinite(cachedSyncTime) && cachedSyncTime > 0) {
    start = new Date(Math.max(floor.getTime(), cachedSyncTime * 1000 - 172_800_000));
  } else {
    const [latestPayment, latestWithdrawal] = await Promise.all([
      prisma.payment.aggregate({
        where: { organizationId, paypalTransactionId: { not: null }, paypalEnvironment: environment },
        _max: { createdAt: true },
      }),
      prisma.payPalAccountTransaction.aggregate({
        where: { organizationId, environment },
        _max: { transactionTime: true },
      }),
    ]);
    const latestTs = Math.max(
      latestPayment._max.createdAt?.getTime() ?? 0,
      latestWithdrawal._max.transactionTime?.getTime() ?? 0
    );
    start = latestTs > 0
      ? new Date(Math.max(floor.getTime(), Math.min(latestTs, end.getTime()) - 172_800_000))
      : new Date(Math.max(floor.getTime(), end.getTime() - 172_800_000));
  }

  while (start.getTime() < end.getTime() && requestCount < MAX_REQUESTS_PER_RUN) {
    const windowEnd = new Date(Math.min(addDays(start, WINDOW_DAYS).getTime(), end.getTime()));
    const batch = await syncPayPalWindowPage({
      baseUrl,
      token,
      organizationId,
      environment,
      start,
      end: windowEnd,
      page,
    });
    synced += batch.synced;
    requestCount++;
    if (page < batch.totalPages) {
      page++;
    } else {
      start = new Date(windowEnd.getTime() + 1000);
      page = 1;
    }
  }

  if (start.getTime() >= end.getTime()) {
    await setCache(syncKey, String(Math.floor(end.getTime() / 1000)), 60);
    await deleteCache(progressCacheKey);
  }
  return synced;
}

export const paypalWithdrawalLabels = WITHDRAWAL_EVENT_LABELS;
export const paypalCompletedWithdrawalCodes = COMPLETED_WITHDRAWAL_CODES;
