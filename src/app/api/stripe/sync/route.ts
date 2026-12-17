import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedContext, hasValidCsrf, jsonError } from '@/lib/auth-server';
import { prisma } from '@/lib/prisma';
import { stripeAccountForOrganization } from '@/lib/provider-config';
import { syncStripe } from '@/lib/stripe-sync';

export async function POST(request: NextRequest): Promise<NextResponse> {
  const context = await getAuthenticatedContext(request);
  if (!context) return jsonError('Unauthenticated.', 401);
  if (context.user.role !== 'admin') return jsonError('Administrator access required.', 403);
  if (!hasValidCsrf(request)) return jsonError('CSRF token mismatch.', 419);
  const organizationId = context.user.organizationId;
  if (!organizationId) {
    return jsonError('Assign this user to an organization before accessing payments.', 422);
  }
  const account = await stripeAccountForOrganization(organizationId);
  if (!account?.secret) {
    return NextResponse.json(
      { error: 'Stripe is not configured for this organization.' },
      { status: 422 }
    );
  }
  try {
    const synced = await syncStripe(organizationId, { force: true, incremental: false });
    const payments = await prisma.payment.findMany({
      where: { organizationId, source: { not: 'seed' } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return NextResponse.json({
      synced,
      total: payments.length,
      data: payments.map((payment) => ({
        id: Number(payment.id),
        leadId: payment.leadId ?? '',
        clientName: payment.clientName ?? '',
        email: payment.email ?? '',
        clientNameGateway: payment.clientNameGateway ?? '',
        emailGateway: payment.emailGateway ?? '',
        country: payment.country ?? '',
        address: payment.address ?? '',
        amountProcessed: payment.amountProcessed ? Number(payment.amountProcessed) : null,
        amountReceived: payment.amountReceived ? Number(payment.amountReceived) : null,
        paymentCurrency: (payment.paymentCurrency ?? 'USD').toUpperCase(),
        settlementGross: payment.settlementGross ? Number(payment.settlementGross) : null,
        settlementNet: payment.settlementNet ? Number(payment.settlementNet) : null,
        settlementFee: payment.settlementFee ? Number(payment.settlementFee) : null,
        receivedDate: payment.receivedDate ?? '',
        scheduleDate: payment.scheduleDate ?? '',
        reflectDate: payment.reflectDate ?? '',
        creditedAtBank: payment.creditedAtBank ? Number(payment.creditedAtBank) : null,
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
      })),
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'Unknown provider error.';
    console.error('Stripe sync failed.', { organizationId: organizationId.toString(), error: detail });
    return NextResponse.json({ error: `Stripe sync failed: ${detail}` }, { status: 502 });
  }
}
