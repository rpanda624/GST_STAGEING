import { describe, expect, it } from 'vitest';

import { comparePaymentRows, type PaymentRowOrderEntry } from '@/lib/payment-row-order';

function row(
  id: number,
  payoutGroupId: string,
  receivedTimestamp: number,
  withdrawalTimestamp: number,
  timelineTimestamp = receivedTimestamp
): PaymentRowOrderEntry {
  return {
    paymentMethod: 'PayPal',
    payoutGroupId,
    withdrawalTimestamp,
    receivedTimestamp,
    timelineTimestamp,
    createdTimestamp: id,
    payoutTimestamp: 0,
    rank: 2,
    id: BigInt(id),
  };
}

describe('PayPal payout-batch row ordering', () => {
  it('keeps each payout batch together while preserving received dates', () => {
    const date14 = Date.UTC(2026, 11, 14);
    const date15 = Date.UTC(2026, 11, 15);
    const batch1Payout = Date.UTC(2026, 11, 17);
    const batch2Payout = Date.UTC(2026, 11, 16);
    const rows = [
      row(11, 'batch-2', date15, batch2Payout, date14),
      row(10, 'batch-2', date14, batch2Payout, date14),
      row(5, 'batch-1', date14, batch1Payout, date14),
      row(15, 'batch-2', date15, batch2Payout, date14),
      row(1, 'batch-1', date14, batch1Payout, date14),
      row(6, 'batch-2', date14, batch2Payout, date14),
      row(2, 'batch-1', date14, batch1Payout, date14),
      row(12, 'batch-2', date15, batch2Payout, date14),
      row(7, 'batch-2', date14, batch2Payout, date14),
      row(3, 'batch-1', date14, batch1Payout, date14),
      row(13, 'batch-2', date15, batch2Payout, date14),
      row(8, 'batch-2', date14, batch2Payout, date14),
      row(4, 'batch-1', date14, batch1Payout, date14),
      row(14, 'batch-2', date15, batch2Payout, date14),
      row(9, 'batch-2', date14, batch2Payout, date14),
    ].sort(comparePaymentRows);

    expect(rows.filter(item => item.payoutGroupId === 'batch-1')).toHaveLength(5);
    expect(rows.filter(item => item.payoutGroupId === 'batch-2')).toHaveLength(10);
    expect(new Set(rows.map(item => item.id.toString())).size).toBe(15);

    const batch2 = rows.filter(item => item.payoutGroupId === 'batch-2');
    expect(batch2.slice(0, 5).every(item => item.receivedTimestamp === date14)).toBe(true);
    expect(batch2.slice(5).every(item => item.receivedTimestamp === date15)).toBe(true);
  });
});

describe('Stripe row ordering', () => {
  it('preserves the existing payout rank and payout timestamp order', () => {
    const rows: PaymentRowOrderEntry[] = [
      {
        paymentMethod: 'Stripe',
        payoutGroupId: 'stripe:pending',
        withdrawalTimestamp: 0,
        receivedTimestamp: 0,
        timelineTimestamp: 0,
        createdTimestamp: 20,
        payoutTimestamp: 0,
        rank: 3,
        id: BigInt(3),
      },
      {
        paymentMethod: 'Stripe',
        payoutGroupId: 'stripe:older',
        withdrawalTimestamp: 0,
        receivedTimestamp: 0,
        timelineTimestamp: 0,
        createdTimestamp: 10,
        payoutTimestamp: 100,
        rank: 1,
        id: BigInt(1),
      },
      {
        paymentMethod: 'Stripe',
        payoutGroupId: 'stripe:newer',
        withdrawalTimestamp: 0,
        receivedTimestamp: 0,
        timelineTimestamp: 0,
        createdTimestamp: 10,
        payoutTimestamp: 200,
        rank: 1,
        id: BigInt(2),
      },
    ].sort(comparePaymentRows);

    expect(rows.map(item => item.payoutGroupId)).toEqual([
      'stripe:newer',
      'stripe:older',
      'stripe:pending',
    ]);
  });
});

describe('combined gateway chronology', () => {
  it('places Stripe 14, PayPal batches, then Stripe 15 in chronological order', () => {
    const date14 = Date.UTC(2026, 11, 14);
    const date15 = Date.UTC(2026, 11, 15);
    const batch1Payout = Date.UTC(2026, 11, 14);
    const batch2Payout = Date.UTC(2026, 11, 15);
    const rows: PaymentRowOrderEntry[] = [
      {
        paymentMethod: 'Stripe',
        payoutGroupId: 'stripe:15',
        withdrawalTimestamp: 0,
        receivedTimestamp: date15,
        timelineTimestamp: date15,
        createdTimestamp: 16,
        payoutTimestamp: 0,
        rank: 3,
        id: BigInt(16),
      },
      ...Array.from({ length: 5 }, (_, index) =>
        row(index + 1, 'batch-1', date14, batch1Payout)
      ),
      ...Array.from({ length: 10 }, (_, index) =>
        row(
          index + 6,
          'batch-2',
          index < 5 ? date14 : date15,
          batch2Payout,
          date14
        )
      ),
      {
        paymentMethod: 'Stripe',
        payoutGroupId: 'stripe:14',
        withdrawalTimestamp: 0,
        receivedTimestamp: date14,
        timelineTimestamp: date14,
        createdTimestamp: 15,
        payoutTimestamp: 0,
        rank: 3,
        id: BigInt(15),
      },
    ].sort(comparePaymentRows);

    expect(rows[0].paymentMethod).toBe('Stripe');
    expect(rows[1].paymentMethod).toBe('Stripe');
    expect(rows.slice(2, 7).every(item => item.payoutGroupId === 'batch-1')).toBe(true);
    expect(rows.slice(7, 17).every(item => item.payoutGroupId === 'batch-2')).toBe(true);
    expect(rows.slice(7, 17).map(item => item.receivedTimestamp)).toEqual([
      date14, date14, date14, date14, date14,
      date15, date15, date15, date15, date15,
    ]);
  });
});

describe('combined gateway descending chronology', () => {
  it('places the latest date first without changing internal group order', () => {
    const date14 = Date.UTC(2026, 11, 14);
    const date15 = Date.UTC(2026, 11, 15);
    const rows: PaymentRowOrderEntry[] = [
      {
        paymentMethod: 'Stripe',
        payoutGroupId: 'stripe:14',
        withdrawalTimestamp: 0,
        receivedTimestamp: date14,
        timelineTimestamp: date14,
        createdTimestamp: 14,
        payoutTimestamp: 0,
        rank: 3,
        id: BigInt(14),
      },
      {
        paymentMethod: 'Stripe',
        payoutGroupId: 'stripe:15',
        withdrawalTimestamp: 0,
        receivedTimestamp: date15,
        timelineTimestamp: date15,
        createdTimestamp: 15,
        payoutTimestamp: 0,
        rank: 3,
        id: BigInt(15),
      },
      row(1, 'batch-1', date14, date14),
      row(2, 'batch-1', date14, date14),
    ].sort(comparePaymentRows);

    expect(rows.map(item => item.timelineTimestamp)).toEqual([
      date15,
      date14,
      date14,
      date14,
    ]);
    expect(rows.filter(item => item.payoutGroupId === 'batch-1')).toHaveLength(2);
  });
});
