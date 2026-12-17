import { Prisma } from '@prisma/client';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { paypalAccountForOrganization } from '@/lib/provider-config';
import { uniqueLeadId } from '@/lib/paypal-sync';
import { processWebhookEvent } from '@/lib/webhook-events';

export const runtime = 'nodejs';

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stringValue(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function getPath(value: unknown, ...keys: string[]): unknown {
  let current = value;
  for (const key of keys) {
    if (!isRecord(current)) return undefined;
    current = current[key];
  }
  return current;
}

function decimalValue(value: unknown, places = 2): Prisma.Decimal | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const parsed = new Prisma.Decimal(value);
  return parsed.isFinite() ? parsed.abs().toDecimalPlaces(places) : null;
}

function formattedDate(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date).replaceAll('/', '-');
}

async function verifyEvent(
  request: NextRequest,
  event: JsonRecord
): Promise<
  | { organizationId: bigint; environment: 'sandbox' | 'live' }
  | { response: NextResponse }
> {
  const organizations = await prisma.organization.findMany({
    select: { id: true },
    orderBy: { id: 'asc' },
  });
  let hasUsableConfiguration = false;
  let verificationUnavailable = false;

  for (const organization of organizations) {
    const account = await paypalAccountForOrganization(organization.id);
    if (!account) continue;
    const hasAny = Boolean(account.clientId || account.clientSecret || account.webhookId);
    if (!hasAny) continue;
    if (!account.clientId || !account.clientSecret || !account.webhookId) {
      verificationUnavailable = true;
      continue;
    }
    hasUsableConfiguration = true;

    const baseUrl = account.mode === 'live'
      ? 'https://api-m.paypal.com'
      : 'https://api-m.sandbox.paypal.com';
    try {
      const tokenResponse = await fetch(`${baseUrl}/v1/oauth2/token`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${account.clientId}:${account.clientSecret}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: 'grant_type=client_credentials',
        signal: AbortSignal.timeout(10_000),
      });
      const tokenBody: unknown = await tokenResponse.json().catch(() => null);
      const token = isRecord(tokenBody) ? stringValue(tokenBody.access_token) : null;
      if (!tokenResponse.ok || !token) {
        console.warn('PayPal webhook token request failed.', {
          organizationId: organization.id.toString(),
          status: tokenResponse.status,
        });
        verificationUnavailable = true;
        continue;
      }

      const verificationResponse = await fetch(
        `${baseUrl}/v1/notifications/verify-webhook-signature`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            auth_algo: request.headers.get('paypal-auth-algo'),
            cert_url: request.headers.get('paypal-cert-url'),
            transmission_id: request.headers.get('paypal-transmission-id'),
            transmission_sig: request.headers.get('paypal-transmission-sig'),
            transmission_time: request.headers.get('paypal-transmission-time'),
            webhook_id: account.webhookId,
            webhook_event: event,
          }),
          signal: AbortSignal.timeout(10_000),
        }
      );
      const verificationBody: unknown = await verificationResponse.json().catch(() => null);
      if (!verificationResponse.ok) {
        console.warn('PayPal webhook verification API returned an error.', {
          organizationId: organization.id.toString(),
          status: verificationResponse.status,
        });
        verificationUnavailable = true;
        continue;
      }
      if (isRecord(verificationBody) && verificationBody.verification_status === 'SUCCESS') {
        return { organizationId: organization.id, environment: account.mode };
      }
    } catch (error) {
      console.warn('PayPal webhook verification request failed.', {
        organizationId: organization.id.toString(),
        error: error instanceof Error ? error.message : 'Unknown verification error.',
      });
      verificationUnavailable = true;
    }
  }

  if (!hasUsableConfiguration) {
    return {
      response: NextResponse.json(
        { error: 'PayPal webhook credentials and webhook IDs must be configured.' },
        { status: 503 }
      ),
    };
  }
  if (verificationUnavailable) {
    return {
      response: NextResponse.json({ error: 'Unable to verify PayPal webhook.' }, { status: 502 }),
    };
  }
  return {
    response: NextResponse.json({ error: 'Invalid PayPal webhook signature.' }, { status: 400 }),
  };
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const rawBody = await request.text();
  let event: unknown;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'Invalid PayPal webhook payload.' }, { status: 400 });
  }
  if (!isRecord(event)) {
    return NextResponse.json({ error: 'Invalid PayPal webhook payload.' }, { status: 400 });
  }

  const verified = await verifyEvent(request, event);
  if ('response' in verified) return verified.response;

  const eventId = stringValue(event.id);
  if (!eventId) {
    return NextResponse.json({ error: 'PayPal event ID is missing.' }, { status: 400 });
  }
  const eventType = stringValue(event.event_type) ?? '';
  const isPaymentEvent = [
    'PAYMENT.CAPTURE.COMPLETED',
    'PAYMENT.SALE.COMPLETED',
  ].includes(eventType);
  let paymentValues: {
    transactionId: string;
    gross: Prisma.Decimal;
    received: Prisma.Decimal;
    currency: string;
    created: Date;
    payerName: string | null;
    email: string | null;
    invoiceNo: string;
    serviceType: string;
    fee: Prisma.Decimal | null;
  } | null = null;

  if (isPaymentEvent) {
    const resource = isRecord(event.resource) ? event.resource : {};
    const transactionId = stringValue(resource.id);
    const amountRaw = getPath(resource, 'amount', 'value') ?? getPath(resource, 'amount', 'total');
    const currencyCode = stringValue(
      getPath(resource, 'amount', 'currency_code') ?? getPath(resource, 'amount', 'currency')
    );
    const gross = decimalValue(amountRaw);
    if (
      !transactionId ||
      !gross ||
      !currencyCode ||
      !/^[A-Z]{3}$/i.test(currencyCode)
    ) {
      return NextResponse.json(
        { error: 'PayPal payment event is missing valid transaction details.' },
        { status: 422 }
      );
    }
    const createdValue = dateFrom(resource.create_time) ?? new Date();
    const netRaw = getPath(resource, 'seller_receivable_breakdown', 'net_amount', 'value');
    const received = decimalValue(netRaw) ?? gross;
    const payerName = [
      stringValue(getPath(resource, 'payer', 'name', 'given_name')),
      stringValue(getPath(resource, 'payer', 'name', 'surname')),
    ].filter(Boolean).join(' ');
    const payerEmail = stringValue(getPath(resource, 'payer', 'email_address'));
    const invoice = stringValue(resource.invoice_id) ?? `PAYPAL-${transactionId}`;
    paymentValues = {
      transactionId,
      gross,
      received,
      currency: currencyCode.toUpperCase(),
      created: createdValue,
      payerName: payerName || null,
      email: payerEmail,
      invoiceNo: invoice.slice(0, 64),
      serviceType: (stringValue(resource.description) ?? 'PayPal payment').slice(0, 100),
      fee: decimalValue(getPath(resource, 'seller_receivable_breakdown', 'paypal_fee', 'value')),
    };
  }

  try {
    await processWebhookEvent({
      provider: 'paypal',
      organizationId: verified.organizationId,
      environment: verified.environment,
      eventId,
      eventType,
      payload: event,
      process: async () => {
        if (!paymentValues) return;
        const existing = await prisma.payment.findFirst({
          where: {
            organizationId: verified.organizationId,
            paypalTransactionId: paymentValues.transactionId,
          },
          select: { leadId: true },
        });
        const leadId = existing?.leadId ?? await uniqueLeadId();
        await prisma.payment.upsert({
          where: {
            organizationId_paypalTransactionId: {
              organizationId: verified.organizationId,
              paypalTransactionId: paymentValues.transactionId,
            },
          },
          create: {
            organizationId: verified.organizationId,
            paypalTransactionId: paymentValues.transactionId,
            leadId,
            clientName: paymentValues.payerName,
            email: paymentValues.email,
            clientNameGateway: paymentValues.payerName,
            emailGateway: paymentValues.email,
            amountProcessed: paymentValues.gross,
            amountReceived: paymentValues.received,
            paymentCurrency: paymentValues.currency,
            receivedDate: formattedDate(paymentValues.created),
            serviceType: paymentValues.serviceType,
            invoiceNo: paymentValues.invoiceNo,
            invoiceDate: formattedDate(paymentValues.created),
            paymentMethod: 'PayPal',
            paypalEnvironment: verified.environment,
            settlementGross: paymentValues.gross,
            settlementNet: paymentValues.received,
            settlementFee: paymentValues.fee,
            settlementCurrency: paymentValues.currency,
            source: 'paypal_webhook',
            createdAt: paymentValues.created,
            updatedAt: new Date(),
          },
          update: {
            leadId,
            clientName: paymentValues.payerName,
            email: paymentValues.email,
            clientNameGateway: paymentValues.payerName,
            emailGateway: paymentValues.email,
            amountProcessed: paymentValues.gross,
            amountReceived: paymentValues.received,
            paymentCurrency: paymentValues.currency,
            receivedDate: formattedDate(paymentValues.created),
            serviceType: paymentValues.serviceType,
            invoiceNo: paymentValues.invoiceNo,
            invoiceDate: formattedDate(paymentValues.created),
            paymentMethod: 'PayPal',
            paypalEnvironment: verified.environment,
            settlementGross: paymentValues.gross,
            settlementNet: paymentValues.received,
            settlementFee: paymentValues.fee,
            settlementCurrency: paymentValues.currency,
            source: 'paypal_webhook',
            createdAt: paymentValues.created,
            updatedAt: new Date(),
          },
        });
      },
    });
  } catch (error) {
    console.error('PayPal webhook processing failed.', {
      organizationId: verified.organizationId.toString(),
      eventId,
      eventType,
      error: error instanceof Error ? error.message : 'Unknown webhook processing error.',
    });
    return NextResponse.json(
      { error: 'PayPal payment could not be saved; PayPal may retry the event.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ received: true });
}

function dateFrom(value: unknown): Date | null {
  if (typeof value !== 'string') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
