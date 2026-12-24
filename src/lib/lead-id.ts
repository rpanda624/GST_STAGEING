import 'server-only';

import { prisma } from '@/lib/prisma';

let lastIssuedNumber = 0;
let queue: Promise<void> = Promise.resolve();

function formatLeadId(num: number): string {
  return `KP${String(num).padStart(4, '0')}`;
}

async function allocateNextLeadId(): Promise<string> {
  const rows = await prisma.$queryRaw<Array<{ maxNum: bigint | number | string | null }>>`
    SELECT MAX(CAST(SUBSTRING(lead_id, 3) AS UNSIGNED)) AS maxNum
    FROM payments
    WHERE lead_id REGEXP '^KP[0-9]+$'
  `;
  const rawMax = rows[0]?.maxNum;
  const dbMax = rawMax === null || rawMax === undefined ? 0 : Number(rawMax);
  const baseMax = Number.isFinite(dbMax) ? Math.max(0, Math.trunc(dbMax)) : 0;
  let candidateNum = Math.max(baseMax, lastIssuedNumber) + 1;

  for (let attempt = 0; attempt < 10_000; attempt++) {
    const candidate = formatLeadId(candidateNum);
    const existing = await prisma.payment.findUnique({
      where: { leadId: candidate },
      select: { id: true },
    });
    if (!existing) {
      lastIssuedNumber = candidateNum;
      return candidate;
    }
    candidateNum++;
  }

  lastIssuedNumber = candidateNum;
  return formatLeadId(candidateNum);
}

/**
 * Generates the next sequential `KPxxxx` Lead ID based on the highest numeric
 * `KP` Lead ID in `payments`, serializing concurrent allocations in-process.
 */
export async function nextSerializedLeadId(): Promise<string> {
  let release!: () => void;
  const prev = queue;
  queue = new Promise<void>(resolve => {
    release = resolve;
  });

  await prev;
  try {
    return await allocateNextLeadId();
  } finally {
    release();
  }
}

export function _resetLeadIdSequenceForTests(): void {
  lastIssuedNumber = 0;
}
