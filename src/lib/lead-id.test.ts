import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const queryRawMock = vi.fn();
const findUniqueMock = vi.fn();

vi.mock('@/lib/prisma', () => ({
  prisma: {
    $queryRaw: (...args: unknown[]) => queryRawMock(...args),
    payment: {
      findUnique: (...args: unknown[]) => findUniqueMock(...args),
    },
  },
}));

import { _resetLeadIdSequenceForTests, nextSerializedLeadId } from '@/lib/lead-id';

describe('nextSerializedLeadId', () => {
  beforeEach(() => {
    _resetLeadIdSequenceForTests();
    queryRawMock.mockReset();
    findUniqueMock.mockReset();
  });

  it('starts at KP0001 when no numeric KP lead IDs exist', async () => {
    queryRawMock.mockResolvedValue([{ maxNum: null }]);
    findUniqueMock.mockResolvedValue(null);

    await expect(nextSerializedLeadId()).resolves.toBe('KP0001');
  });

  it('increments sequentially from the highest existing KP number', async () => {
    queryRawMock.mockResolvedValue([{ maxNum: 9972 }]);
    findUniqueMock.mockResolvedValue(null);

    await expect(nextSerializedLeadId()).resolves.toBe('KP9973');
    await expect(nextSerializedLeadId()).resolves.toBe('KP9974');
    await expect(nextSerializedLeadId()).resolves.toBe('KP9975');
  });

  it('skips any already-occupied candidate and advances past KP9999 cleanly', async () => {
    queryRawMock.mockResolvedValue([{ maxNum: 9998 }]);
    findUniqueMock
      .mockResolvedValueOnce({ id: BigInt(1) })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);

    await expect(nextSerializedLeadId()).resolves.toBe('KP10000');
    await expect(nextSerializedLeadId()).resolves.toBe('KP10001');
  });
});
