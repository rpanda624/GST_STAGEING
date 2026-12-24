import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const queryRawMock = vi.fn();

vi.mock('@/lib/prisma', () => ({
  prisma: {
    $queryRaw: (...args: unknown[]) => queryRawMock(...args),
  },
}));

import {
  _resetInvoiceDateSequenceForTests,
  formatInvoiceNo,
  nextSerializedInvoiceDate,
  resolvePayPalInvoiceDate,
  resolvePayPalInvoiceNo,
} from '@/lib/invoice-format';

describe('invoice formatting and serialization', () => {
  beforeEach(() => {
    _resetInvoiceDateSequenceForTests();
    queryRawMock.mockReset();
  });

  it('formats invoiceNo as KPxxxx/DD/MM from receivedDate', () => {
    expect(formatInvoiceNo('KP1312', '23-12-2026')).toBe('KP1312/23/12');
  });

  it('replaces legacy PAYPAL- transaction invoice IDs with KPxxxx/DD/MM', () => {
    expect(
      resolvePayPalInvoiceNo({
        existingInvoiceNo: 'PAYPAL-9RR08988TS378762D',
        gatewayInvoiceId: null,
        leadId: 'KP1312',
        receivedDate: '23-12-2026',
      })
    ).toBe('KP1312/23/12');

    expect(
      resolvePayPalInvoiceNo({
        existingInvoiceNo: 'KP1312/23/12',
        gatewayInvoiceId: 'PAYPAL-9RR08988TS378762D',
        leadId: 'KP1312',
        receivedDate: '23-12-2026',
      })
    ).toBe('KP1312/23/12');
  });

  it('keeps custom gateway invoice numbers when explicitly supplied', () => {
    expect(
      resolvePayPalInvoiceNo({
        existingInvoiceNo: null,
        gatewayInvoiceId: 'KP1315/23/12',
        leadId: 'KP1315',
        receivedDate: '23-12-2026',
      })
    ).toBe('KP1315/23/12');
  });

  it('allocates sequential DD-MM-YYYY/NNN invoice dates and preserves existing serialized ones', async () => {
    queryRawMock.mockResolvedValue([{ maxNum: 1289 }]);

    await expect(
      resolvePayPalInvoiceDate({ existingInvoiceDate: '23-12-2026', receivedDate: '23-12-2026' })
    ).resolves.toBe('23-12-2026/1290');

    await expect(
      nextSerializedInvoiceDate('23-12-2026')
    ).resolves.toBe('23-12-2026/1291');

    await expect(
      resolvePayPalInvoiceDate({ existingInvoiceDate: '22-12-2026/1285', receivedDate: '22-12-2026' })
    ).resolves.toBe('22-12-2026/1285');
  });
});
