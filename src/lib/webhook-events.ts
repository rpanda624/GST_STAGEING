import 'server-only';

import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

export async function processWebhookEvent(input: {
  provider: string;
  organizationId: bigint;
  environment: string;
  eventId: string;
  eventType: string;
  payload: unknown;
  process: () => Promise<void>;
}): Promise<void> {
  const encodedPayload = JSON.stringify(input.payload);
  if (encodedPayload === undefined) {
    throw new Error('Webhook payload is not serializable.');
  }
  const payload = JSON.parse(encodedPayload) as Prisma.InputJsonValue;
  try {
    await prisma.webhookEvent.create({
      data: {
        provider: input.provider,
        organizationId: input.organizationId,
        environment: input.environment,
        eventId: input.eventId,
        eventType: input.eventType,
        payload,
      },
    });
  } catch (error) {
    if (
      !(error instanceof Prisma.PrismaClientKnownRequestError) ||
      error.code !== 'P2002'
    ) {
      throw error;
    }
  }

  try {
    await prisma.$transaction(async (transaction) => {
      const eventRows = await transaction.$queryRaw<Array<{ status: string }>>`
        SELECT status FROM webhook_events
        WHERE provider = ${input.provider}
          AND organization_id = ${input.organizationId}
          AND environment = ${input.environment}
          AND event_id = ${input.eventId}
        FOR UPDATE
      `;
      const event = eventRows[0];
      if (!event) throw new Error('Stored webhook event could not be found.');
      if (event.status === 'PROCESSED') return;

      await transaction.webhookEvent.update({
        where: {
          provider_organizationId_environment_eventId: {
            provider: input.provider,
            organizationId: input.organizationId,
            environment: input.environment,
            eventId: input.eventId,
          },
        },
        data: { status: 'PROCESSING', attempts: { increment: 1 }, lastError: null },
      });

      await input.process();

      await transaction.webhookEvent.update({
        where: {
          provider_organizationId_environment_eventId: {
            provider: input.provider,
            organizationId: input.organizationId,
            environment: input.environment,
            eventId: input.eventId,
          },
        },
        data: { status: 'PROCESSED', processedAt: new Date(), lastError: null },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 30000 });
  } catch (error) {
    await prisma.webhookEvent.updateMany({
      where: {
        provider: input.provider,
        organizationId: input.organizationId,
        environment: input.environment,
        eventId: input.eventId,
      },
      data: {
        status: 'FAILED',
        attempts: { increment: 1 },
        lastError: 'Webhook processing failed; the provider may retry the event.',
      },
    });
    throw error;
  }
}
