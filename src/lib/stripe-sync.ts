import 'server-only';

import { randomInt } from 'node:crypto';
import Stripe from 'stripe';
import { prisma } from '@/lib/prisma';
import { deleteCache, getCache, setCache } from '@/lib/database-cache';
import { stripeAccountForOrganization } from '@/lib/provider-config';
import type { Prisma } from '@prisma/client';

const DEMO_CHARGE_DESCRIPTION =
  'Test payment from a customer to your platform, with funds transferred to your connected account. Automatically created to demonstrate your marketplace’s payment flow.';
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

type PayoutInfo = {
  payoutId: string;
  payoutAmount: number;
  created: number;
  arrivalDate: number;
  status: string;
  currency: string;
  gross: number;
  fee: number;
  net: number;
  btId: string | null;
};

type ServiceMaps = {
  byLocalSubId: Record<string, string>;
  byCustomerId: Record<string, string>;
};

type StripeObject = Record<string, unknown>;

const cacheKey = (organizationId: bigint, key: string) =>
  `stripe:organization:${organizationId}:${key}`;

function isObject(value: unknown): value is StripeObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function objectValue(value: unknown): StripeObject | null {
  return isObject(value) ? value : null;
}

function stringValue(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function numberValue(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function metadataValue(metadata: unknown, key: string): string | null {
  const record = objectValue(metadata);
  return record ? stringValue(record[key]) : null;
}

function moneyInMajorUnits(value: unknown): number | null {
  const amount = numberValue(value);
  return amount === null ? null : Math.round((amount / 100) * 100) / 100;
}

function formattedDate(timestamp: number): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(timestamp * 1000)).replaceAll('/', '-');
}

function addressText(address: unknown): string | null {
  const record = objectValue(address);
  if (!record) return null;
  const parts = ['line1', 'line2', 'city', 'state', 'postal_code']
    .map((key) => stringValue(record[key]))
    .filter((part): part is string => part !== null);
  return parts.length ? parts.join(', ') : null;
}

function countryName(code: unknown): string | null {
  const normalized = (stringValue(code) ?? '').toUpperCase();
  return normalized ? COUNTRY_MAP[normalized] ?? normalized : null;
}

function expandedId(value: unknown): string | null {
  return typeof value === 'string' ? value : stringValue(objectValue(value)?.id);
}

function limited(value: string | null, max: number): string | null {
  return value === null ? null : value.slice(0, max);
}

async function generateLeadId(): Promise<string> {
  for (let attempt = 0; attempt < 200; attempt++) {
    const candidate = `KP${String(randomInt(1, 10_000)).padStart(4, '0')}`;
    if (!(await prisma.payment.findUnique({ where: { leadId: candidate }, select: { id: true } }))) {
      return candidate;
    }
  }
  return `KP${String((await prisma.payment.count()) + 1001).padStart(4, '0')}`;
}

async function serviceMaps(stripe: Stripe, organizationId: bigint): Promise<ServiceMaps> {
  const key = cacheKey(organizationId, 'service_maps_v1');
  const cached = await getCache(key);
  if (cached) {
    try {
      const parsed: unknown = JSON.parse(cached);
      if (isObject(parsed) && isObject(parsed.byLocalSubId) && isObject(parsed.byCustomerId)) {
        return {
          byLocalSubId: parsed.byLocalSubId as Record<string, string>,
          byCustomerId: parsed.byCustomerId as Record<string, string>,
        };
      }
    } catch {
      // Rebuild an invalid or outdated cache entry.
    }
  }

  const products: Record<string, string> = {};
  const byLocalSubId: Record<string, string> = {};
  const byCustomerId: Record<string, string> = {};
  try {
    for await (const product of stripe.products.list({ limit: 100 })) {
      const name = product.name.trim();
      if (name) products[product.id] = name;
    }
    for await (const subscription of stripe.subscriptions.list({ limit: 100, status: 'all' })) {
      const productName = subscription.items.data
        .map((item) => expandedId(item.price.product))
        .map((productId) => productId ? products[productId] : undefined)
        .find((name): name is string => Boolean(name));
      if (!productName) continue;

      const localSubscriptionId = stringValue(subscription.metadata.local_subscription_id);
      if (localSubscriptionId) byLocalSubId[localSubscriptionId] = productName;
      const customerId = expandedId(subscription.customer);
      if (customerId) byCustomerId[customerId] = productName;
    }
  } catch (error) {
    console.warn('Stripe product/subscription enrichment was unavailable.', error);
  }

  const result = { byLocalSubId, byCustomerId };
  await setCache(key, JSON.stringify(result), 300);
  return result;
}

async function payoutData(
  stripe: Stripe,
  organizationId: bigint
): Promise<{
  byBalanceTransaction: Map<string, PayoutInfo>;
  byCharge: Map<string, PayoutInfo>;
  complete: boolean;
}> {
  const byBalanceTransaction = new Map<string, PayoutInfo>();
  const byCharge = new Map<string, PayoutInfo>();
  const payoutRecords: Prisma.StripePayoutCreateManyInput[] = [];
  let complete = true;

  try {
    for await (const payout of stripe.payouts.list({
      limit: 50,
      expand: ['data.destination'],
    })) {
      const destination = objectValue(payout.destination);
      const bankName = stringValue(destination?.bank_name);
      const last4 = stringValue(destination?.last4);
      const destinationLabel = last4
        ? `${bankName || 'Bank'} •••• ${last4}`
        : bankName || 'Connected Bank Account';
      const created = payout.created;
      const arrivalDate = payout.arrival_date ?? created;
      const payoutCurrency = payout.currency.toUpperCase();
      const payoutStatus = payout.status ?? 'pending';

      let transactionCount = 0;
      for await (const balanceTransaction of stripe.balanceTransactions.list({
        payout: payout.id,
        limit: 100,
      })) {
        if (balanceTransaction.type === 'payout') continue;
        transactionCount++;
        const info: PayoutInfo = {
          payoutId: payout.id,
          payoutAmount: (payout.amount / 100),
          created,
          arrivalDate,
          status: payoutStatus.toLowerCase(),
          currency: balanceTransaction.currency.toUpperCase(),
          gross: balanceTransaction.amount / 100,
          fee: balanceTransaction.fee / 100,
          net: balanceTransaction.net / 100,
          btId: balanceTransaction.id,
        };
        byBalanceTransaction.set(balanceTransaction.id, info);
        const sourceId = expandedId(balanceTransaction.source);
        if (sourceId) byCharge.set(sourceId, info);
      }

      payoutRecords.push({
        organizationId,
        stripePayoutId: payout.id,
        amount: payout.amount / 100,
        currency: payoutCurrency,
        status: payoutStatus.toLowerCase(),
        arrivalDate: formattedDate(arrivalDate),
        createdDate: formattedDate(created),
        arrivalTimestamp: BigInt(arrivalDate),
        destinationLabel,
        transactionCount,
      });
    }
  } catch (error) {
    console.warn('Stripe payout lookup was unavailable; payment sync will continue.', error);
    complete = false;
  }

  for (const record of payoutRecords) {
    const now = new Date();
    await prisma.stripePayout.upsert({
      where: {
        organizationId_stripePayoutId: {
          organizationId,
          stripePayoutId: record.stripePayoutId,
        },
      },
      create: { ...record, createdAt: now, updatedAt: now },
      update: {
        amount: record.amount,
        currency: record.currency,
        status: record.status,
        arrivalDate: record.arrivalDate,
        createdDate: record.createdDate,
        arrivalTimestamp: record.arrivalTimestamp,
        destinationLabel: record.destinationLabel,
        transactionCount: record.transactionCount,
        updatedAt: now,
      },
    });
  }
  return { byBalanceTransaction, byCharge, complete };
}

export async function upsertStripeCharge(
  charge: Stripe.Charge,
  source: string,
  organizationId: bigint,
  payoutInfo?: PayoutInfo,
  fallbackServiceType?: string | null
): Promise<void> {
  const intentId = expandedId(charge.payment_intent) ?? charge.id;
  const existing = await prisma.payment.findFirst({
    where: { organizationId, stripePaymentIntentId: intentId },
  });
  const preserveManual = existing?.source === 'manual';
  const created = new Date(charge.created * 1000);
  const receivedDate = formattedDate(charge.created);
  const amountProcessed = moneyInMajorUnits(charge.amount);
  const balanceTransaction = objectValue(charge.balance_transaction);
  const amountReceived = numberValue(balanceTransaction?.net) !== null
    ? moneyInMajorUnits(balanceTransaction?.net)
    : charge.amount_captured !== null
      ? moneyInMajorUnits(charge.amount_captured)
      : charge.paid
        ? amountProcessed
        : null;
  const billing = charge.billing_details;
  const customer = objectValue(charge.customer);
  const invoice = objectValue(objectValue(charge)?.invoice);
  const billingAddress = billing?.address;
  const customerAddress = objectValue(customer?.address);
  const gatewayName =
    stringValue(billing?.name) ??
    stringValue(customer?.name) ??
    metadataValue(charge.metadata, 'client_name');
  const gatewayEmail =
    stringValue(billing?.email) ??
    stringValue(charge.receipt_email) ??
    stringValue(customer?.email) ??
    metadataValue(charge.metadata, 'email');
  const billingAddressObj = objectValue(billingAddress);
  const country =
    countryName(billingAddressObj?.country) ??
    countryName(customerAddress?.country);
  const address = addressText(billingAddress) ?? addressText(customerAddress);
  const isPaidPayout = payoutInfo?.status === 'paid';
  const availableOn = numberValue(balanceTransaction?.available_on);
  const reflectDate = isPaidPayout
    ? null
    : availableOn !== null
      ? formattedDate(availableOn)
      : metadataValue(charge.metadata, 'reflect_date');
  const scheduleDate = payoutInfo
    ? formattedDate(payoutInfo.created)
    : metadataValue(charge.metadata, 'schedule_date');
  const transferDate = isPaidPayout
    ? formattedDate(payoutInfo.arrivalDate)
    : metadataValue(charge.metadata, 'transfer_date');
  const balanceGross = numberValue(balanceTransaction?.amount);
  const balanceFee = numberValue(balanceTransaction?.fee);
  const balanceNet = numberValue(balanceTransaction?.net);
  const settlementGross = balanceGross !== null
    ? moneyInMajorUnits(balanceGross)
    : payoutInfo?.gross ?? null;
  const settlementFee = balanceFee !== null
    ? moneyInMajorUnits(balanceFee)
    : payoutInfo?.fee ?? null;
  const settlementNet = balanceNet !== null
    ? moneyInMajorUnits(balanceNet)
    : payoutInfo?.net ?? null;
  const settlementCurrency =
    stringValue(balanceTransaction?.currency)?.toUpperCase() ??
    payoutInfo?.currency.toUpperCase() ??
    null;
  const creditedMeta = metadataValue(charge.metadata, 'credited_at_bank');
  const creditedAtBank = isPaidPayout
    ? payoutInfo.payoutAmount
    : creditedMeta && Number.isFinite(Number(creditedMeta))
      ? Math.round(Number(creditedMeta) * 100) / 100
      : null;
  const description = stringValue(charge.description);
  const invoiceLines = objectValue(invoice?.lines);
  const invoiceLineData = Array.isArray(invoiceLines?.data) ? invoiceLines.data : [];
  const invoiceLineDescription = stringValue(objectValue(invoiceLineData[0])?.description);
  const serviceType = limited(
    metadataValue(charge.metadata, 'service_type') ??
      description ??
      fallbackServiceType ??
      invoiceLineDescription,
    100
  );
  const leadId = existing?.leadId ?? metadataValue(charge.metadata, 'lead_id') ?? await generateLeadId();
  const invoiceNumber =
    stringValue(invoice?.number) ??
    metadataValue(charge.metadata, 'invoice_no') ??
    `${leadId}/${formattedDate(charge.created).slice(0, 5).replace('-', '/')}`;
  const invoiceCreated = numberValue(invoice?.created);
  const invoiceDate = existing?.invoiceDate ??
    (invoiceCreated !== null
      ? formattedDate(invoiceCreated)
      : metadataValue(charge.metadata, 'invoice_date') ??
        `${receivedDate}/${String(existing?.id ?? (await prisma.payment.count()) + 1).padStart(3, '0')}`);

  await prisma.payment.upsert({
    where: {
      organizationId_stripePaymentIntentId: {
        organizationId,
        stripePaymentIntentId: intentId,
      },
    },
    create: {
      organizationId,
      stripePaymentIntentId: intentId,
      leadId,
      clientName: gatewayName,
      email: gatewayEmail,
      clientNameGateway: gatewayName,
      emailGateway: gatewayEmail,
      country,
      address,
      amountProcessed,
      amountReceived,
      paymentCurrency: charge.currency.toUpperCase(),
      receivedDate,
      scheduleDate,
      reflectDate,
      creditedAtBank,
      settlementGross,
      settlementFee,
      settlementNet,
      settlementCurrency,
      transferDate,
      serviceType,
      invoiceNo: limited(invoiceNumber, 64),
      invoiceDate,
      paymentMethod: 'Stripe',
      stripeChargeId: charge.id,
      stripePayoutId: payoutInfo?.payoutId ?? null,
      stripeBalanceTransactionId:
        stringValue(balanceTransaction?.id) ??
        payoutInfo?.btId ??
        expandedId(charge.balance_transaction),
      source,
      createdAt: created,
      updatedAt: created,
    },
    update: {
      leadId,
      clientName: (preserveManual ? existing?.clientName : null) || gatewayName,
      email: (preserveManual ? existing?.email : null) || gatewayEmail,
      clientNameGateway: gatewayName,
      emailGateway: gatewayEmail,
      country: preserveManual && !country ? existing?.country : country,
      address: preserveManual && !address ? existing?.address : address,
      amountProcessed,
      amountReceived,
      paymentCurrency: charge.currency.toUpperCase(),
      receivedDate,
      scheduleDate: preserveManual ? existing?.scheduleDate || scheduleDate : scheduleDate,
      reflectDate,
      creditedAtBank: preserveManual ? existing?.creditedAtBank ?? creditedAtBank : creditedAtBank,
      settlementGross,
      settlementFee,
      settlementNet,
      settlementCurrency,
      transferDate: preserveManual ? existing?.transferDate || transferDate : transferDate,
      serviceType: preserveManual ? existing?.serviceType || serviceType : serviceType,
      invoiceNo: limited(invoiceNumber, 64),
      invoiceDate,
      paymentMethod: 'Stripe',
      stripeChargeId: charge.id,
      stripePayoutId: payoutInfo?.payoutId ?? null,
      stripeBalanceTransactionId:
        stringValue(balanceTransaction?.id) ??
        payoutInfo?.btId ??
        expandedId(charge.balance_transaction),
      source: preserveManual ? existing.source : source,
      createdAt: created,
      updatedAt: created,
    },
  });
}

export async function upsertStripePaymentIntent(
  intent: Stripe.PaymentIntent,
  source: string,
  organizationId: bigint
): Promise<void> {
  const existing = await prisma.payment.findFirst({
    where: { organizationId, stripePaymentIntentId: intent.id },
  });
  const preserveManual = existing?.source === 'manual';
  const created = new Date(intent.created * 1000);
  const receivedDate = formattedDate(intent.created);
  const customer = objectValue(intent.customer);
  const invoice = objectValue(objectValue(intent)?.invoice);
  const customerAddress = objectValue(customer?.address);
  const gatewayName =
    stringValue(customer?.name) ?? metadataValue(intent.metadata, 'client_name');
  const gatewayEmail =
    stringValue(intent.receipt_email) ??
    stringValue(customer?.email) ??
    metadataValue(intent.metadata, 'email');
  const country = countryName(customerAddress?.country);
  const address = addressText(customerAddress);
  const serviceType = limited(
    metadataValue(intent.metadata, 'service_type') ?? stringValue(intent.description),
    100
  );
  const leadId = existing?.leadId ?? metadataValue(intent.metadata, 'lead_id') ?? await generateLeadId();
  const invoiceNumber =
    stringValue(invoice?.number) ??
    metadataValue(intent.metadata, 'invoice_no') ??
    `${leadId}/${formattedDate(intent.created).slice(0, 5).replace('-', '/')}`;
  const invoiceCreated = numberValue(invoice?.created);
  const invoiceDate = existing?.invoiceDate ??
    (invoiceCreated !== null
      ? formattedDate(invoiceCreated)
      : metadataValue(intent.metadata, 'invoice_date') ??
        `${receivedDate}/${String(existing?.id ?? (await prisma.payment.count()) + 1).padStart(3, '0')}`);

  await prisma.payment.upsert({
    where: {
      organizationId_stripePaymentIntentId: {
        organizationId,
        stripePaymentIntentId: intent.id,
      },
    },
    create: {
      organizationId,
      stripePaymentIntentId: intent.id,
      leadId,
      clientName: gatewayName,
      email: gatewayEmail,
      clientNameGateway: gatewayName,
      emailGateway: gatewayEmail,
      country,
      address,
      amountProcessed: moneyInMajorUnits(intent.amount),
      amountReceived: moneyInMajorUnits(intent.amount_received),
      paymentCurrency: intent.currency.toUpperCase(),
      receivedDate,
      scheduleDate: metadataValue(intent.metadata, 'schedule_date'),
      reflectDate: metadataValue(intent.metadata, 'reflect_date'),
      transferDate: metadataValue(intent.metadata, 'transfer_date'),
      serviceType,
      invoiceNo: limited(invoiceNumber, 64),
      invoiceDate,
      paymentMethod: 'Stripe',
      source,
      createdAt: created,
      updatedAt: created,
    },
    update: {
      leadId,
      clientName: (preserveManual ? existing?.clientName : null) || gatewayName,
      email: (preserveManual ? existing?.email : null) || gatewayEmail,
      clientNameGateway: gatewayName,
      emailGateway: gatewayEmail,
      country: preserveManual && !country ? existing?.country : country,
      address: preserveManual && !address ? existing?.address : address,
      amountProcessed: moneyInMajorUnits(intent.amount),
      amountReceived: preserveManual
        ? existing?.amountReceived ?? moneyInMajorUnits(intent.amount_received)
        : moneyInMajorUnits(intent.amount_received),
      paymentCurrency: intent.currency.toUpperCase(),
      receivedDate,
      scheduleDate: preserveManual
        ? existing?.scheduleDate
        : metadataValue(intent.metadata, 'schedule_date'),
      reflectDate: preserveManual ? existing?.reflectDate : metadataValue(intent.metadata, 'reflect_date'),
      creditedAtBank: preserveManual ? existing?.creditedAtBank : null,
      transferDate: preserveManual
        ? existing?.transferDate
        : metadataValue(intent.metadata, 'transfer_date'),
      serviceType: preserveManual ? existing?.serviceType || serviceType : serviceType,
      invoiceNo: limited(invoiceNumber, 64),
      invoiceDate,
      paymentMethod: 'Stripe',
      source: preserveManual ? existing.source : source,
      createdAt: created,
      updatedAt: created,
    },
  });
}

export async function syncStripe(
  organizationId: bigint,
  options: { force?: boolean; incremental?: boolean } = {}
): Promise<number> {
  const { force = false, incremental = false } = options;
  const account = await stripeAccountForOrganization(organizationId);
  if (!account?.secret) return 0;

  const lastSyncKey = cacheKey(organizationId, 'last_sync_at');
  const lastPayoutSyncKey = cacheKey(organizationId, 'last_payout_sync_at');
  const hasStripeRows = (await prisma.payment.count({
    where: { organizationId, stripePaymentIntentId: { not: null } },
  })) > 0;
  if (!force && hasStripeRows && await getCache(lastSyncKey)) return 0;

  const stripe = new Stripe(account.secret);
  const isIncremental = incremental && hasStripeRows;
  let payouts = {
    byBalanceTransaction: new Map<string, PayoutInfo>(),
    byCharge: new Map<string, PayoutInfo>(),
    complete: true,
  };
  if (!isIncremental || !(await getCache(lastPayoutSyncKey))) {
    payouts = await payoutData(stripe, organizationId);
    if (payouts.complete) {
      await setCache(lastPayoutSyncKey, String(Math.floor(Date.now() / 1000)), 60);
    }
  }

  const maps = await serviceMaps(stripe, organizationId);
  const params: Stripe.ChargeListParams = {
    limit: isIncremental ? 50 : 100,
    expand: ['data.balance_transaction', 'data.customer', 'data.invoice'],
  };
  if (isIncremental) {
    const latest = await prisma.payment.aggregate({
      where: { organizationId, stripePaymentIntentId: { not: null } },
      _max: { createdAt: true },
    });
    if (latest._max.createdAt) {
      params.created = {
        gte: Math.max(0, Math.floor(latest._max.createdAt.getTime() / 1000) - 1800),
      };
    }
  } else {
    await setCache(cacheKey(organizationId, 'last_full_sync_at'), String(Date.now()), 300);
  }

  await prisma.payment.deleteMany({ where: { organizationId, source: 'seed' } });
  const payoutCharges = [...payouts.byCharge.entries()];
  for (const [chargeId, info] of payoutCharges) {
    const isPaid = info.status === 'paid';
    await prisma.payment.updateMany({
      where: { organizationId, stripeChargeId: chargeId },
      data: {
        stripePayoutId: info.payoutId,
        stripeBalanceTransactionId: info.btId,
        settlementGross: info.gross,
        settlementFee: info.fee,
        settlementNet: info.net,
        settlementCurrency: info.currency,
        scheduleDate: formattedDate(info.created),
        ...(isPaid
          ? {
              reflectDate: null,
              transferDate: formattedDate(info.arrivalDate),
              creditedAtBank: info.payoutAmount,
            }
          : {}),
      },
    });
  }

  let synced = 0;
  for await (const charge of stripe.charges.list(params)) {
    if (
      charge.description?.trim() === DEMO_CHARGE_DESCRIPTION &&
      !charge.customer &&
      !charge.metadata.lead_id &&
      !charge.metadata.invoice_no
    ) {
      continue;
    }
    const balanceTransactionId = expandedId(charge.balance_transaction);
    const payoutInfo = (balanceTransactionId && payouts.byBalanceTransaction.get(balanceTransactionId)) ||
      payouts.byCharge.get(charge.id);
    const localSubscriptionId = stringValue(charge.metadata.local_subscription_id);
    const customerId = expandedId(charge.customer);
    const serviceType =
      (localSubscriptionId ? maps.byLocalSubId[localSubscriptionId] : undefined) ??
      (customerId ? maps.byCustomerId[customerId] : undefined) ??
      null;
    await upsertStripeCharge(charge, 'stripe_sync', organizationId, payoutInfo, serviceType);
    synced++;
  }

  if (synced === 0 && !hasStripeRows) {
    for await (const intent of stripe.paymentIntents.list({
      limit: 100,
      expand: ['data.customer', 'data.invoice'],
    })) {
      await upsertStripePaymentIntent(intent, 'stripe_sync', organizationId);
      synced++;
    }
  }

  await setCache(lastSyncKey, String(Math.floor(Date.now() / 1000)), 60);
  return synced;
}

export async function invalidateStripePaymentSync(organizationId: bigint): Promise<void> {
  await deleteCache(cacheKey(organizationId, 'last_sync_at'));
}

export async function invalidateStripePayoutSync(organizationId: bigint): Promise<void> {
  await Promise.all([
    deleteCache(cacheKey(organizationId, 'last_sync_at')),
    deleteCache(cacheKey(organizationId, 'last_payout_sync_at')),
  ]);
}

export async function stripeNeedsSync(organizationId: bigint): Promise<boolean> {
  const account = await stripeAccountForOrganization(organizationId);
  return Boolean(account?.secret) && !(await getCache(cacheKey(organizationId, 'last_sync_at')));
}

export async function stripeNeedsPayoutSync(organizationId: bigint): Promise<boolean> {
  const account = await stripeAccountForOrganization(organizationId);
  return Boolean(account?.secret) && !(await getCache(cacheKey(organizationId, 'last_payout_sync_at')));
}
