import 'server-only';

import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

const LOGO_PATH_PATTERN = /^organization-logos\/[A-Za-z0-9._-]+\.(?:jpg|jpeg|png|webp)$/i;

export class InvalidOrganizationLogoError extends Error {}

export function privateStorageRoot(): string {
  return path.resolve(
    process.env.PRIVATE_STORAGE_DIR
      || path.join(process.cwd(), 'storage', 'app', 'private')
  );
}

export function resolveOrganizationLogoPath(relativePath: string): string | null {
  if (!LOGO_PATH_PATTERN.test(relativePath)) return null;
  const root = privateStorageRoot();
  const absolutePath = path.resolve(root, relativePath);
  return absolutePath.startsWith(`${root}${path.sep}`) ? absolutePath : null;
}

function imageExtension(bytes: Buffer): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpg';
  }
  if (
    bytes.length >= 8
    && bytes[0] === 0x89
    && bytes.toString('ascii', 1, 4) === 'PNG'
    && bytes[4] === 0x0d
    && bytes[5] === 0x0a
    && bytes[6] === 0x1a
    && bytes[7] === 0x0a
  ) {
    return 'png';
  }
  if (
    bytes.length >= 12
    && bytes.toString('ascii', 0, 4) === 'RIFF'
    && bytes.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

export async function saveOrganizationLogo(file: File): Promise<string> {
  if (file.size === 0 || file.size > 2 * 1024 * 1024) {
    throw new InvalidOrganizationLogoError('The logo must be an image no larger than 2 MB.');
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  const extension = imageExtension(bytes);
  if (!extension) {
    throw new InvalidOrganizationLogoError('The logo must be a JPG, PNG, or WebP image.');
  }

  const relativePath = `organization-logos/${randomUUID()}.${extension}`;
  const absolutePath = resolveOrganizationLogoPath(relativePath);
  if (!absolutePath) throw new Error('Could not resolve the organization logo path.');

  await mkdir(path.dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, bytes, { flag: 'wx' });
  return relativePath;
}

export async function deleteOrganizationLogo(relativePath: string): Promise<void> {
  const absolutePath = resolveOrganizationLogoPath(relativePath);
  if (!absolutePath) return;
  try {
    await unlink(absolutePath);
  } catch (error) {
    if (error !== null && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      return;
    }
    throw error;
  }
}
