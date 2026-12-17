import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import { prisma } from '@/lib/prisma';
import { stripeAccountForOrganization } from '@/lib/provider-config';
import {
  invalidateStripePaymentSync,
  invalidateStripePayoutSync,
  upsertStripeCharge,
  upsertStripePaymentIntent,
} from '@/lib/stripe-sync';
import { processWebhookEvent } from '@/lib/webhook-events';

export const runtime = 'nodejs';

export async function POST(request: NextRequest): Promise<NextResponse> {
  const rawBody = await request.text();
  const signature = request.headers.get('stripe-signature') ?? '';
  const organizations = await prisma.organization.findMany({
    select: { id: true },
    orderBy: { id: 'asc' },
  });
  let hasConfiguredSecret = false;
  let verified:
    | { event: Stripe.Event; organizationId: bigint; environment: string }
    | null = null;

  for (const organization of organizations) {
    const account = await stripeAccountForOrganization(organization.id);
    if (!account?.webhookSecret) continue;
    hasConfiguredSecret = true;
    try {
      const event = new Stripe(account.secret || 'sk_test_webhook_verification')
        .webhooks.constructEvent(rawBody, signature, account.webhookSecret);
      verified = {
        event,
        organizationId: organization.id,
        environment: account.mode,
      };
      break;
    } catch {
      continue;
    }
  }

  if (!hasConfiguredSecret) {
    return NextResponse.json({ error: 'Webhook secret not configured' }, { status: 422 });
  }
  if (!verified) {
    return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 400 });
  }

  const { event, organizationId, environment } = verified;
  try {
    await processWebhookEvent({
      provider: 'stripe',
      organizationId,
      environment,
      eventId: event.id,
      eventType: event.type,
      payload: event,
      process: async () => {
        switch (event.type) {
          case 'charge.succeeded':
          case 'charge.updated':
            await upsertStripeCharge(
              event.data.object as Stripe.Charge,
              'stripe_webhook',
              organizationId
            );
            await invalidateStripePaymentSync(organizationId);
            break;
          case 'payment_intent.succeeded':
          case 'payment_intent.created':
            await upsertStripePaymentIntent(
              event.data.object as Stripe.PaymentIntent,
              'stripe_webhook',
              organizationId
            );
            await invalidateStripePaymentSync(organizationId);
            break;
          case 'payout.created':
          case 'payout.updated':
          case 'payout.paid':
          case 'payout.failed':
          case 'payout.canceled':
            await invalidateStripePayoutSync(organizationId);
            break;
        }
      },
    });
  } catch (error) {
    console.error('Stripe webhook processing failed.', {
      organizationId: organizationId.toString(),
      eventId: event.id,
      eventType: event.type,
      error: error instanceof Error ? error.message : 'Unknown webhook processing error.',
    });
    return NextResponse.json(
      { error: 'Stripe event could not be saved; Stripe may retry the event.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ received: true, type: event.type });
}
