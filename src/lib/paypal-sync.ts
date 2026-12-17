import 'server-only';

import { randomInt } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCache, setCache, setCacheForever, deleteCache } from '@/lib/database-cache';
import { paypalAccountForOrganization } from '@/lib/provider-config';

const CUSTOMER_PAYMENT_CODES = ['T0002', 'T0006'];
const WITHDRAWAL_EVENT_LABELS: Record<string, string> = {
  T0400: 'General withdrawal to bank account',
  T0401: 'Automatic bank sweep',
  T0403: 'Manual bank withdrawal',
  T1101: 'Reversal of ACH withdrawal',
};
const COMPLETED_WITHDRAWAL_CODES = ['T0400', 'T0401', 'T0403'];
const WINDOW_DAYS = 30;
const HISTORY_YEARS = 3;

type JsonRecord = Record<string, unknown>;
type SyncProgress = { start: string; page: number };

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
  return cacheKey(organizationId, `${environment}:sync_progress_v2`);
}

function historyFloor(now: Date): Date {
  const result = new Date(now);
  result.setUTCFullYear(result.getUTCFullYear() - HISTORY_YEARS);
  result.setUTCDate(result.getUTCDate() + 1);
  return result;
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
  for (let attempt = 0; attempt < 200; attempt++) {
    const candidate = `KP${String(randomInt(1, 10_000)).padStart(4, '0')}`;
    if (!(await prisma.payment.findUnique({ where: { leadId: candidate }, select: { id: true } }))) {
      return candidate;
    }
  }
  return `KP${String((await prisma.payment.count()) + 1001).padStart(4, '0')}`;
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
    body: 'grant_type=client_credentials&scope=https%3A%2F%2Furi.paypal.com%2Fservices%2Freporting%2Fsearch%2Fread',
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
  if (
    !CUSTOMER_PAYMENT_CODES.includes(eventCode) ||
    status !== 'S' ||
    !gross ||
    gross.lte(0) ||
    !/^[A-Z]{3}$/.test(paymentCurrency)
  ) {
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
  const payer = isRecord(transaction.payer_info) ? transaction.payer_info : {};
  const payerName = stringValue(getPath(payer, 'payer_name', 'alternate_full_name')) ??
    [
      stringValue(getPath(payer, 'payer_name', 'given_name')),
      stringValue(getPath(payer, 'payer_name', 'surname')),
    ].filter(Boolean).join(' ');
  const email = stringValue(payer.email_address);
  const existing = await prisma.payment.findFirst({
    where: { organizationId, paypalTransactionId: transactionId },
  });
  const leadId = existing?.leadId ?? await uniqueLeadId();
  const invoiceId = stringValue(info.invoice_id);
  const invoiceNo = (invoiceId ?? `PAYPAL-${transactionId}`).slice(0, 64);
  const description = stringValue(info.transaction_subject);
  const values = {
    leadId,
    clientName: payerName || null,
    email,
    clientNameGateway: payerName || null,
    emailGateway: email,
    country: stringValue(payer.country_code),
    address: transactionAddress(transaction),
    amountProcessed: gross,
    amountReceived: net,
    paymentCurrency,
    paypalEnvironment: environment,
    receivedDate: formatDate(created),
    serviceType: (description ?? 'PayPal payment').slice(0, 100),
    invoiceNo,
    invoiceDate: formatDate(created),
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
  const progressRaw = await getCache(progressCacheKey);
  let start: Date;
  let page = 1;
  if (progressRaw) {
    try {
      const progress: unknown = JSON.parse(progressRaw);
      if (isRecord(progress) && typeof progress.start === 'string') {
        const cachedStart = new Date(progress.start);
        if (!Number.isNaN(cachedStart.getTime())) {
          start = cachedStart;
          page = Math.max(1, Number(progress.page) || 1);
        } else {
          start = historyFloor(end);
        }
      } else {
        start = historyFloor(end);
      }
    } catch {
      start = historyFloor(end);
    }
  } else if (backfillComplete) {
    const cachedSyncTime = Number(await getCache(syncKey));
    if (Number.isFinite(cachedSyncTime) && cachedSyncTime > 0) {
      start = new Date(Math.max(historyFloor(end).getTime(), cachedSyncTime * 1000 - 86_400_000));
    } else {
      const latest = await prisma.payment.aggregate({
        where: { organizationId, paypalTransactionId: { not: null } },
        _max: { createdAt: true },
      });
      start = latest._max.createdAt
        ? new Date(Math.max(historyFloor(end).getTime(), latest._max.createdAt.getTime() - 86_400_000))
        : historyFloor(end);
    }
  } else {
    start = historyFloor(end);
  }

  let synced = 0;
  let requestCount = 0;
  while (start.getTime() < end.getTime() && requestCount < 1) {
    const windowEnd = new Date(Math.min(addDays(start, WINDOW_DAYS).getTime(), end.getTime()));
    const url = new URL(`${baseUrl}/v1/reporting/transactions`);
    url.searchParams.set('start_date', start.toISOString());
    url.searchParams.set('end_date', windowEnd.toISOString());
    url.searchParams.set('fields', 'all');
    url.searchParams.set('page_size', '100');
    url.searchParams.set('page', String(page));
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(20_000),
    });
    const result: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      console.warn('PayPal transaction search failed.', {
        organizationId: organizationId.toString(),
        status: response.status,
      });
      throw new Error(`PayPal transaction search failed with status ${response.status}.`);
    }
    if (!isRecord(result) || !Array.isArray(result.transaction_details)) {
      throw new Error('PayPal returned an invalid transaction search response.');
    }
    for (const transaction of result.transaction_details) {
      if (isRecord(transaction) && await upsertTransaction(organizationId, environment, transaction)) {
        synced++;
      }
    }
    requestCount++;
    const totalPages = Math.max(1, Number(result.total_pages) || 1);
    if (page < totalPages) {
      page++;
    } else {
      start = new Date(windowEnd.getTime() + 1000);
      page = 1;
    }
  }

  if (start.getTime() >= end.getTime()) {
    await setCache(syncKey, String(Math.floor(end.getTime() / 1000)), 86_400);
    await setCacheForever(completedKey, '1');
    await deleteCache(progressCacheKey);
  } else {
    await deleteCache(syncKey);
    const progress: SyncProgress = { start: start.toISOString(), page };
    await setCacheForever(progressCacheKey, JSON.stringify(progress));
  }
  return synced;
}

export const paypalWithdrawalLabels = WITHDRAWAL_EVENT_LABELS;
export const paypalCompletedWithdrawalCodes = COMPLETED_WITHDRAWAL_CODES;
