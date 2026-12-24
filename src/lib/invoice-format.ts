import 'server-only';

import { prisma } from '@/lib/prisma';

let lastIssuedInvoiceSeq = 0;
let queue: Promise<void> = Promise.resolve();

function todayDayMonthUtc(): [string, string] {
  const parts = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'UTC',
  }).format(new Date()).split('/');
  return [parts[0] || '01', parts[1] || '01'];
}

/**
 * Formats an invoice number in `KPxxxx/DD/MM` format from the lead ID and `DD-MM-YYYY` received date.
 */
export function formatInvoiceNo(leadId: string, receivedDate: string): string {
  const match = /^(\d{2})-(\d{2})/.exec(receivedDate.trim());
  const [day, month] = match ? [match[1], match[2]] : todayDayMonthUtc();
  return `${leadId}/${day}/${month}`.slice(0, 64);
}

/**
 * Returns true when an invoice date already carries the serialized `/NNN` suffix.
 */
export function hasSerializedInvoiceDate(value: string | null | undefined): boolean {
  return Boolean(value && /\/\d+$/.test(value.trim()));
}

async function allocateNextInvoiceDate(receivedDate: string): Promise<string> {
  const rows = await prisma.$queryRaw<Array<{ maxNum: bigint | number | string | null }>>`
    SELECT MAX(CAST(SUBSTRING_INDEX(invoice_date, '/', -1) AS UNSIGNED)) AS maxNum
    FROM payments
    WHERE invoice_date REGEXP '/[0-9]+$'
  `;
  const rawMax = rows[0]?.maxNum;
  const dbMax = rawMax === null || rawMax === undefined ? 0 : Number(rawMax);
  const baseMax = Number.isFinite(dbMax) ? Math.max(0, Math.trunc(dbMax)) : 0;
  const nextSeq = Math.max(baseMax, lastIssuedInvoiceSeq) + 1;
  lastIssuedInvoiceSeq = nextSeq;
  return `${receivedDate}/${String(nextSeq).padStart(3, '0')}`;
}

/**
 * Generates the next sequential `DD-MM-YYYY/NNN` invoice date based on the highest
 * `/NNN` suffix in `payments.invoice_date`, serialized in-process.
 */
export async function nextSerializedInvoiceDate(receivedDate: string): Promise<string> {
  let release!: () => void;
  const prev = queue;
  queue = new Promise<void>(resolve => {
    release = resolve;
  });

  await prev;
  try {
    return await allocateNextInvoiceDate(receivedDate);
  } finally {
    release();
  }
}

/**
 * Resolves a PayPal payment's `invoiceNo` to match Stripe's `KPxxxx/DD/MM` format
 * unless a custom (non-`PAYPAL-...`) invoice number was already recorded or provided.
 */
export function resolvePayPalInvoiceNo(input: {
  existingInvoiceNo?: string | null;
  gatewayInvoiceId?: string | null;
  leadId: string;
  receivedDate: string;
}): string {
  const existing = input.existingInvoiceNo?.trim();
  if (existing && !existing.startsWith('PAYPAL-')) {
    return existing.slice(0, 64);
  }
  const gateway = input.gatewayInvoiceId?.trim();
  if (gateway && !gateway.startsWith('PAYPAL-')) {
    return gateway.slice(0, 64);
  }
  return formatInvoiceNo(input.leadId, input.receivedDate);
}

/**
 * Resolves a PayPal payment's `invoiceDate` to `DD-MM-YYYY/NNN`, preserving an
 * existing serialized invoice date when present.
 */
export async function resolvePayPalInvoiceDate(input: {
  existingInvoiceDate?: string | null;
  receivedDate: string;
}): Promise<string> {
  const existing = input.existingInvoiceDate?.trim();
  if (hasSerializedInvoiceDate(existing)) {
    return existing as string;
  }
  return nextSerializedInvoiceDate(input.receivedDate);
}

export function _resetInvoiceDateSequenceForTests(): void {
  lastIssuedInvoiceSeq = 0;
}
