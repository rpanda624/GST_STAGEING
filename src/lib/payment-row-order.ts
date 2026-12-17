export type PaymentRowOrderEntry = {
  paymentMethod: string;
  payoutGroupId: string;
  withdrawalTimestamp: number;
  receivedTimestamp: number;
  timelineTimestamp: number;
  createdTimestamp: number;
  payoutTimestamp: number;
  rank: number;
  id: bigint;
};

export function comparePaymentRows(
  left: PaymentRowOrderEntry,
  right: PaymentRowOrderEntry
): number {
  if (left.timelineTimestamp !== right.timelineTimestamp) {
    return right.timelineTimestamp - left.timelineTimestamp;
  }

  if (left.paymentMethod !== right.paymentMethod) {
    return left.paymentMethod === 'Stripe' ? -1 : 1;
  }

  if (left.paymentMethod === 'PayPal') {
    const leftAssigned = Boolean(left.payoutGroupId);
    const rightAssigned = Boolean(right.payoutGroupId);
    if (leftAssigned !== rightAssigned) return leftAssigned ? -1 : 1;
    if (leftAssigned && rightAssigned) {
      if (left.payoutGroupId !== right.payoutGroupId) {
        if (left.withdrawalTimestamp !== right.withdrawalTimestamp) {
          return left.withdrawalTimestamp - right.withdrawalTimestamp;
        }
        return left.payoutGroupId.localeCompare(right.payoutGroupId);
      }
      if (left.receivedTimestamp !== right.receivedTimestamp) {
        return left.receivedTimestamp - right.receivedTimestamp;
      }
    }
    return right.createdTimestamp - left.createdTimestamp ||
      (left.id < right.id ? 1 : left.id > right.id ? -1 : 0);
  }

  return left.rank - right.rank ||
    right.payoutTimestamp - left.payoutTimestamp ||
    right.createdTimestamp - left.createdTimestamp ||
    (left.id < right.id ? 1 : left.id > right.id ? -1 : 0);
}
