import 'server-only';

import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { paypalCompletedWithdrawalCodes, paypalWithdrawalLabels } from '@/lib/paypal-sync';

type PaymentAllocationCandidate = {
  payment: {
    id: bigint;
    paypalTransactionId: string | null;
    receivedDate: string | null;
    settlementNet: Prisma.Decimal | null;
    amountReceived: Prisma.Decimal | null;
    settlementCurrency: string | null;
    paymentCurrency: string | null;
    createdAt: Date | null;
  };
  remaining: Prisma.Decimal;
  currency: string;
  date: Date;
};

type PlannedAllocation = {
  organizationId: bigint;
  environment: string;
  paymentId: bigint;
  paypalAccountTransactionId: bigint;
  paymentTransactionId: string | null;
  paypalWithdrawalId: string;
  payoutDate: Date;
  currency: string;
  allocatedAmount: Prisma.Decimal;
  matchingMethod: 'direct_reference' | 'cumulative_fifo';
};

function providerDate(payment: PaymentAllocationCandidate['payment']): Date {
  const receivedDate = payment.receivedDate?.trim() ?? '';
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(receivedDate);
  if (match) {
    const date = new Date(Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1])));
    if (!Number.isNaN(date.getTime())) return date;
  }
  return payment.createdAt ?? new Date(0);
}

function decimal(value: Prisma.Decimal | string | number | null | undefined): Prisma.Decimal {
  if (value === null || value === undefined) return new Prisma.Decimal(0);
  return new Prisma.Decimal(value).toDecimalPlaces(8);
}

function currency(value: string | null | undefined): string {
  const result = (value ?? '').trim().toUpperCase();
  return /^[A-Z]{3}$/.test(result) ? result : '';
}

function payoutAmount(transaction: {
  feeAmount: Prisma.Decimal | null;
  withdrawalAmount: Prisma.Decimal | null;
  amount: Prisma.Decimal | null;
}): Prisma.Decimal {
  if (transaction.feeAmount && !transaction.feeAmount.isZero()) {
    return new Prisma.Decimal(0);
  }
  const amount = transaction.withdrawalAmount ?? transaction.amount;
  return amount ? amount.abs().toDecimalPlaces(8) : new Prisma.Decimal(0);
}

function compareDate(left: Date, right: Date): number {
  return Math.floor(left.getTime() / 86_400_000) - Math.floor(right.getTime() / 86_400_000);
}

export async function reconcilePayPalPayouts(
  organizationId: bigint,
  environment: string
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw<Array<{ id: bigint }>>`
      SELECT id FROM payments
      WHERE organization_id = ${organizationId}
        AND payment_method = 'PayPal'
        AND paypal_environment = ${environment}
        AND source IN ('paypal_sync', 'paypal_webhook')
      FOR UPDATE
    `;
    await tx.$queryRaw<Array<{ id: bigint }>>`
      SELECT id FROM paypal_account_transactions
      WHERE organization_id = ${organizationId}
        AND environment = ${environment}
      FOR UPDATE
    `;

    const storedPayments = await tx.payment.findMany({
      where: {
        organizationId,
        source: { in: ['paypal_sync', 'paypal_webhook'] },
        paymentMethod: 'PayPal',
        paypalEnvironment: environment,
        paypalTransactionId: { not: null },
      },
      orderBy: { id: 'asc' },
    });
    const payments: PaymentAllocationCandidate[] = storedPayments
      .map((payment) => ({
        payment: {
          id: payment.id,
          paypalTransactionId: payment.paypalTransactionId,
          receivedDate: payment.receivedDate,
          settlementNet: payment.settlementNet,
          amountReceived: payment.amountReceived,
          settlementCurrency: payment.settlementCurrency,
          paymentCurrency: payment.paymentCurrency,
          createdAt: payment.createdAt,
        },
        remaining: decimal(payment.settlementNet ?? payment.amountReceived),
        currency: currency(payment.settlementCurrency ?? payment.paymentCurrency),
        date: providerDate(payment),
      }))
      .filter((payment) => payment.remaining.gt(0) && payment.currency !== '')
      .sort((left, right) =>
        left.date.getTime() - right.date.getTime() ||
        (left.payment.id < right.payment.id ? -1 : left.payment.id > right.payment.id ? 1 : 0)
      );

    const transactions = await tx.payPalAccountTransaction.findMany({
      where: {
        organizationId,
        environment,
        eventCode: { in: Object.keys(paypalWithdrawalLabels) },
        transactionTime: { not: null },
      },
      orderBy: [{ transactionTime: 'asc' }, { id: 'asc' }],
    });
    const reversalReferences = new Set(
      transactions
        .filter((transaction) => transaction.eventCode === 'T1101')
        .flatMap((transaction) => [
          transaction.paypalReferenceId,
          transaction.bankReferenceId,
        ])
        .filter((reference): reference is string => Boolean(reference))
    );
    const reversedPayoutIds = new Set(
      transactions
        .filter((transaction) =>
          ['V', 'D', 'F'].includes((transaction.status ?? '').toUpperCase()) ||
          transaction.eventCode === 'T1101' ||
          reversalReferences.has(transaction.transactionId)
        )
        .map((transaction) => transaction.id)
    );
    const reversedTransactionIds = new Set(
      transactions
        .filter((transaction) =>
          paypalCompletedWithdrawalCodes.includes(transaction.eventCode) &&
          ((transaction.status ?? '').toUpperCase() === 'V' ||
            reversalReferences.has(transaction.transactionId))
        )
        .map((transaction) => transaction.transactionId)
    );

    const planned: PlannedAllocation[] = [];
    for (const withdrawal of transactions) {
      if (
        !paypalCompletedWithdrawalCodes.includes(withdrawal.eventCode) ||
        (withdrawal.status ?? '').toUpperCase() !== 'S' ||
        reversedPayoutIds.has(withdrawal.id) ||
        !withdrawal.transactionTime
      ) {
        continue;
      }
      const payoutCurrency = currency(withdrawal.currency);
      if (!payoutCurrency) continue;

      let remainingPayout = payoutAmount(withdrawal);
      if (!remainingPayout.gt(0)) continue;
      const reference = withdrawal.paypalReferenceId?.trim() ?? '';
      const directIndex = reference
        ? payments.findIndex((payment) => payment.payment.paypalTransactionId === reference)
        : -1;

      if (directIndex !== -1) {
        const payment = payments[directIndex];
        if (
          payment.currency === payoutCurrency &&
          compareDate(payment.date, withdrawal.transactionTime) <= 0
        ) {
          const amount = Prisma.Decimal.min(remainingPayout, payment.remaining).toDecimalPlaces(8);
          if (amount.gt(0)) {
            planned.push({
              organizationId,
              environment,
              paymentId: payment.payment.id,
              paypalAccountTransactionId: withdrawal.id,
              paymentTransactionId: payment.payment.paypalTransactionId,
              paypalWithdrawalId: withdrawal.transactionId,
              payoutDate: withdrawal.transactionTime,
              currency: payment.currency,
              allocatedAmount: amount,
              matchingMethod: 'direct_reference',
            });
            payment.remaining = payment.remaining.minus(amount).toDecimalPlaces(8);
          }
        }
        continue;
      }

      for (const payment of payments) {
        if (
          !remainingPayout.gt(0) ||
          !payment.remaining.gt(0) ||
          payment.currency !== payoutCurrency ||
          compareDate(payment.date, withdrawal.transactionTime) > 0
        ) {
          continue;
        }
        const amount = Prisma.Decimal.min(remainingPayout, payment.remaining).toDecimalPlaces(8);
        if (!amount.gt(0)) continue;
        planned.push({
          organizationId,
          environment,
          paymentId: payment.payment.id,
          paypalAccountTransactionId: withdrawal.id,
          paymentTransactionId: payment.payment.paypalTransactionId,
          paypalWithdrawalId: withdrawal.transactionId,
          payoutDate: withdrawal.transactionTime,
          currency: payment.currency,
          allocatedAmount: amount,
          matchingMethod: 'cumulative_fifo',
        });
        payment.remaining = payment.remaining.minus(amount).toDecimalPlaces(8);
        remainingPayout = remainingPayout.minus(amount).toDecimalPlaces(8);
      }
    }

    const existing = await tx.payPalCumulativeSettlementAllocation.findMany({
      where: { organizationId, environment },
    });
    const existingByKey = new Map(
      existing.map((allocation) => [
        `${allocation.paypalAccountTransactionId}:${allocation.paymentId}`,
        allocation,
      ])
    );
    const activeKeys = new Set<string>();
    for (const allocation of planned) {
      const key = `${allocation.paypalAccountTransactionId}:${allocation.paymentId}`;
      const values = {
        paymentTransactionId: allocation.paymentTransactionId,
        paypalWithdrawalId: allocation.paypalWithdrawalId,
        payoutDate: allocation.payoutDate,
        currency: allocation.currency,
        allocatedAmount: allocation.allocatedAmount,
        matchingMethod: allocation.matchingMethod,
        allocationStatus: 'ACTIVE',
        updatedAt: new Date(),
      };
      const previous = existingByKey.get(key);
      if (previous) {
        await tx.payPalCumulativeSettlementAllocation.update({
          where: { id: previous.id },
          data: values,
        });
      } else {
        await tx.payPalCumulativeSettlementAllocation.create({
          data: {
            organizationId,
            environment,
            paymentId: allocation.paymentId,
            paypalAccountTransactionId: allocation.paypalAccountTransactionId,
            createdAt: new Date(),
            ...values,
          },
        });
      }
      activeKeys.add(key);
    }

    for (const [key, allocation] of existingByKey) {
      if (allocation.allocationStatus !== 'ACTIVE' || activeKeys.has(key)) continue;
      await tx.payPalCumulativeSettlementAllocation.update({
        where: { id: allocation.id },
        data: {
          allocationStatus: reversedTransactionIds.has(allocation.paypalWithdrawalId)
            ? 'REVERSED'
            : 'INVALIDATED',
          updatedAt: new Date(),
        },
      });
    }
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30000 });
}
