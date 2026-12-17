import 'server-only';

import { prisma } from '@/lib/prisma';

const PREFIX = 'next:migration:';

function prefixedKey(key: string): string {
  return `${PREFIX}${key}`;
}

export async function getCache(key: string): Promise<string | null> {
  const fullKey = prefixedKey(key);
  const record = await prisma.cache.findUnique({ where: { key: fullKey } });
  if (!record) return null;
  if (record.expiration <= Math.floor(Date.now() / 1000)) {
    await prisma.cache.deleteMany({ where: { key: fullKey } });
    return null;
  }
  return record.value;
}

export async function hasCache(key: string): Promise<boolean> {
  return getCache(key) !== null;
}

export async function setCache(key: string, value: string, ttlSeconds: number): Promise<void> {
  const fullKey = prefixedKey(key);
  const expiration = Math.floor(Date.now() / 1000) + Math.max(1, ttlSeconds);
  await prisma.cache.upsert({
    where: { key: fullKey },
    create: { key: fullKey, value, expiration },
    update: { value, expiration },
  });
}

export async function setCacheForever(key: string, value: string): Promise<void> {
  const fullKey = prefixedKey(key);
  const expiration = 2_147_483_647;
  await prisma.cache.upsert({
    where: { key: fullKey },
    create: { key: fullKey, value, expiration },
    update: { value, expiration },
  });
}

export async function deleteCache(key: string): Promise<void> {
  await prisma.cache.deleteMany({ where: { key: prefixedKey(key) } });
}
