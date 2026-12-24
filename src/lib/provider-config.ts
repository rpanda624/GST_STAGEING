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

function envPrefixForShortName(shortName: string): 'CR' | 'MS' | null {
  if (shortName === 'CR') return 'CR';
  if (shortName === 'MS') return 'MS';
  return null;
}

export async function stripeAccountForOrganization(
  organizationId: bigint
): Promise<StripeAccountConfig | null> {
  const shortName = await organizationShortNameForId(organizationId);
  if (!shortName) return null;

  const prefix = envPrefixForShortName(shortName);
  const modeValue = prefix === 'MS'
    ? process.env.STRIPE_MS_MODE || process.env.STRIPE_MODE || 'test'
    : prefix === 'CR'
      ? process.env.STRIPE_CR_MODE || process.env.STRIPE_MODE || 'test'
      : '';
  const mode = modeValue === 'live' ? 'live' : 'test';

  if (!prefix) {
    return { mode, secret: '', webhookSecret: '' };
  }
  return {
    mode,
    secret: prefix === 'MS'
      ? process.env.STRIPE_MS_SECRET_KEY || ''
      : process.env.STRIPE_CR_SECRET_KEY || process.env.STRIPE_SECRET_KEY || '',
    webhookSecret: prefix === 'MS'
      ? process.env.STRIPE_MS_WEBHOOK_SECRET || ''
      : process.env.STRIPE_CR_WEBHOOK_SECRET || process.env.STRIPE_WEBHOOK_SECRET || '',
  };
}

export async function paypalAccountForOrganization(
  organizationId: bigint
): Promise<PayPalAccountConfig | null> {
  const shortName = await organizationShortNameForId(organizationId);
  if (!shortName) return null;

  const prefix = envPrefixForShortName(shortName);
  const modeValue = prefix === 'MS'
    ? process.env.PAYPAL_MS_MODE || process.env.PAYPAL_MODE || 'sandbox'
    : prefix === 'CR'
      ? process.env.PAYPAL_CR_MODE || process.env.PAYPAL_MODE || 'sandbox'
      : '';
  const mode = modeValue === 'live' ? 'live' : 'sandbox';

  if (!prefix) {
    return { mode, clientId: '', clientSecret: '', webhookId: '' };
  }
  return {
    mode,
    clientId: prefix === 'MS'
      ? process.env.PAYPAL_MS_CLIENT_ID || ''
      : process.env.PAYPAL_CR_CLIENT_ID || process.env.PAYPAL_CLIENT_ID || '',
    clientSecret: prefix === 'MS'
      ? process.env.PAYPAL_MS_CLIENT_SECRET || ''
      : process.env.PAYPAL_CR_CLIENT_SECRET || process.env.PAYPAL_CLIENT_SECRET || '',
    webhookId: prefix === 'MS'
      ? process.env.PAYPAL_MS_WEBHOOK_ID || ''
      : process.env.PAYPAL_CR_WEBHOOK_ID || process.env.PAYPAL_WEBHOOK_ID || '',
  };
}
