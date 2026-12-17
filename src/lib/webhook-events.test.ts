import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  exists: false,
  status: '',
}));

const prismaMock = vi.hoisted(() => ({
  webhookEvent: {
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  },
  $transaction: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }));

import { processWebhookEvent } from '@/lib/webhook-events';

beforeEach(() => {
  state.exists = false;
  state.status = '';
  vi.clearAllMocks();
  prismaMock.webhookEvent.create.mockImplementation(async () => {
    if (state.exists) {
      throw new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '6.19.0',
      });
    }
    state.exists = true;
    state.status = 'RECEIVED';
  });
  prismaMock.webhookEvent.update.mockImplementation(async ({ data }) => {
    if (data.status) state.status = data.status;
  });
  prismaMock.webhookEvent.updateMany.mockImplementation(async ({ data }) => {
    state.status = data.status;
  });
  prismaMock.$transaction.mockImplementation(async (callback) => callback({
    $queryRaw: async () => [{ status: state.status }],
    webhookEvent: prismaMock.webhookEvent,
  }));
});

describe('webhook event persistence', () => {
  it('processes a duplicate provider event only once', async () => {
    const process = vi.fn(async () => undefined);
    const input = {
      provider: 'stripe',
      organizationId: BigInt(7),
      environment: 'test',
      eventId: 'evt_duplicate',
      eventType: 'charge.succeeded',
      payload: { id: 'evt_duplicate' },
      process,
    };

    await processWebhookEvent(input);
    await processWebhookEvent(input);

    expect(process).toHaveBeenCalledTimes(1);
    expect(state.status).toBe('PROCESSED');
  });

  it('marks a failed delivery retryable and propagates the failure', async () => {
    const process = vi.fn(async () => {
      throw new Error('database unavailable');
    });

    await expect(processWebhookEvent({
      provider: 'paypal',
      organizationId: BigInt(9),
      environment: 'sandbox',
      eventId: 'WH_retry',
      eventType: 'PAYMENT.CAPTURE.COMPLETED',
      payload: { id: 'WH_retry' },
      process,
    })).rejects.toThrow('database unavailable');

    expect(state.status).toBe('FAILED');
    expect(prismaMock.webhookEvent.updateMany).toHaveBeenCalledOnce();
  });
});
