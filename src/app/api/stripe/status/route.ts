import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedContext, jsonError } from '@/lib/auth-server';
import { prisma } from '@/lib/prisma';
import { stripeAccountForOrganization } from '@/lib/provider-config';

export async function GET(request: NextRequest): Promise<NextResponse> {
  const context = await getAuthenticatedContext(request);
  if (!context) return jsonError('Unauthenticated.', 401);
  if (context.user.role !== 'admin') return jsonError('Administrator access required.', 403);
  const organizationId = context.user.organizationId;
  if (!organizationId) {
    return jsonError('Assign this user to an organization before accessing payments.', 422);
  }
  const account = await stripeAccountForOrganization(organizationId);
  try {
    const totalRecords = await prisma.payment.count({ where: { organizationId } });
    return NextResponse.json({
      mode: account?.mode ?? 'test',
      configured: Boolean(account?.secret),
      webhookConfigured: Boolean(account?.webhookSecret),
      appUrl: process.env.APP_URL || 'http://localhost:3000',
      dbConnected: true,
      totalRecords,
    });
  } catch {
    return NextResponse.json({
      mode: account?.mode ?? 'test',
      configured: Boolean(account?.secret),
      webhookConfigured: Boolean(account?.webhookSecret),
      appUrl: process.env.APP_URL || 'http://localhost:3000',
      dbConnected: false,
      totalRecords: 0,
    });
  }
}
