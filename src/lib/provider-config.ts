import 'server-only';

import { prisma } from '@/lib/prisma';
import { organizationShortName } from '@/lib/auth-server';

export interface StripeAccountConfig {
  mode: 'test' | 'live';
  secret: string;
  webhookSecret: string;
}

export interface PayPalAccountConfig {
  mode: 'sandbox' | 'live';
  clientId: string;
  clientSecret: string;
  webhookId: string;
}

export async function organizationShortNameForId(organizationId: bigint): Promise<string | null> {
  const organization = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { name: true, shortName: true },
  });
  return organization
    ? organizationShortName(organization.name, organization.shortName).toUpperCase()
    : null;
}

export async function stripeAccountForOrganization(
  organizationId: bigint
): Promise<StripeAccountConfig | null> {
  const shortName = await organizationShortNameForId(organizationId);
  if (!shortName) return null;

  const isMultinational = shortName === 'MS';
  const modeValue = isMultinational
    ? process.env.STRIPE_MS_MODE || process.env.STRIPE_MODE || 'test'
    : shortName === 'CR'
      ? process.env.STRIPE_MODE || 'test'
      : '';
  const mode = modeValue === 'live' ? 'live' : 'test';

  if (shortName !== 'CR' && !isMultinational) {
    return { mode, secret: '', webhookSecret: '' };
  }
  return {
    mode,
    secret: isMultinational
      ? process.env.STRIPE_MS_SECRET_KEY || ''
      : process.env.STRIPE_SECRET_KEY || '',
    webhookSecret: isMultinational
      ? process.env.STRIPE_MS_WEBHOOK_SECRET || ''
      : process.env.STRIPE_WEBHOOK_SECRET || '',
  };
}

export async function paypalAccountForOrganization(
  organizationId: bigint
): Promise<PayPalAccountConfig | null> {
  const shortName = await organizationShortNameForId(organizationId);
  if (!shortName) return null;

  const isMultinational = shortName === 'MS';
  const modeValue = isMultinational
    ? process.env.PAYPAL_MS_MODE || process.env.PAYPAL_MODE || 'sandbox'
    : shortName === 'CR'
      ? process.env.PAYPAL_MODE || 'sandbox'
      : '';
  const mode = modeValue === 'live' ? 'live' : 'sandbox';

  if (shortName !== 'CR' && !isMultinational) {
    return { mode, clientId: '', clientSecret: '', webhookId: '' };
  }
  return {
    mode,
    clientId: isMultinational
      ? process.env.PAYPAL_MS_CLIENT_ID || ''
      : process.env.PAYPAL_CLIENT_ID || '',
    clientSecret: isMultinational
      ? process.env.PAYPAL_MS_CLIENT_SECRET || ''
      : process.env.PAYPAL_CLIENT_SECRET || '',
    webhookId: isMultinational
      ? process.env.PAYPAL_MS_WEBHOOK_ID || ''
      : process.env.PAYPAL_WEBHOOK_ID || '',
  };
}
