import 'server-only';

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const SESSION_COOKIE = 'crgst_session';
export const CSRF_COOKIE = 'crgst_csrf';

const SESSION_PREFIX = 'next_';
const PENDING_SESSION_PREFIX = 'pending_';
const REMEMBER_SESSION_SECONDS = 5 * 365 * 24 * 60 * 60;

export type JsonObject = Record<string, unknown>;

export function jsonError(message: string, status: number, errors?: Record<string, string[]>) {
  return NextResponse.json(
    { message, ...(errors ? { errors } : {}) },
    { status }
  );
}

export function validationError(errors: Record<string, string[]>) {
  return jsonError('The given data was invalid.', 422, errors);
}

export async function readJson(request: NextRequest): Promise<JsonObject | null> {
  try {
    const body: unknown = await request.json();
    return body !== null && typeof body === 'object' && !Array.isArray(body)
      ? body as JsonObject
      : null;
  } catch {
    return null;
  }
}

export function stringField(body: JsonObject, key: string): string | null {
  return typeof body[key] === 'string' ? body[key] as string : null;
}

export function validEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function passwordPolicyError(value: string): string | null {
  if (value.length < 8) return 'The password must be at least 8 characters.';
  if (!/[a-z]/.test(value) || !/[A-Z]/.test(value)) {
    return 'The password must contain both uppercase and lowercase letters.';
  }
  if (!/[0-9]/.test(value)) return 'The password must contain at least one number.';
  if (!/[^A-Za-z0-9]/.test(value)) return 'The password must contain at least one symbol.';
  return null;
}

export async function hashPassword(value: string): Promise<string> {
  return bcrypt.hash(value, 12);
}

export async function verifyPassword(value: string, hash: string): Promise<boolean> {
  if (!/^\$2[aby]\$/.test(hash)) return false;
  const compatibleHash = hash.replace(/^\$2y\$/, '$2b$');
  return bcrypt.compare(value, compatibleHash);
}

function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function authSessionId(rawToken: string): string {
  return `${SESSION_PREFIX}${digest(rawToken)}`;
}

function safeEqual(leftValue: string, rightValue: string): boolean {
  const left = Buffer.from(leftValue);
  const right = Buffer.from(rightValue);
  return left.length === right.length && timingSafeEqual(left, right);
}

function secureCookies(): boolean {
  return process.env.NODE_ENV === 'production' || process.env.AUTH_COOKIE_SECURE === 'true';
}

export function csrfResponse(): NextResponse {
  const csrfToken = randomBytes(32).toString('hex');
  const response = NextResponse.json({ csrfToken });
  response.cookies.set(CSRF_COOKIE, csrfToken, {
    httpOnly: false,
    secure: secureCookies(),
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60,
  });
  return response;
}

export function hasValidCsrf(request: NextRequest): boolean {
  const header = request.headers.get('x-csrf-token');
  const cookie = request.cookies.get(CSRF_COOKIE)?.value;
  if (!header || !cookie || !safeEqual(header, cookie)) return false;

  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.get('host');
  } catch {
    return false;
  }
}

export function clearAuthCookies(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE, '', {
    httpOnly: true,
    secure: secureCookies(),
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  response.cookies.set(CSRF_COOKIE, '', {
    httpOnly: false,
    secure: secureCookies(),
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export interface AuthenticatedContext {
  user: {
    id: bigint;
    organizationId: bigint | null;
    name: string;
    zid: string | null;
    email: string;
    role: string;
    isActive: boolean;
    organization: {
      id: bigint;
      name: string;
      shortName: string | null;
      logoPath: string | null;
      updatedAt: Date | null;
      isActive: boolean;
    } | null;
  };
  remember: boolean;
  sessionId: string;
}

export function safeIdNumber(value: bigint): number {
  const number = Number(value);
  if (!Number.isSafeInteger(number)) {
    throw new Error('Database identifier exceeds the supported JSON integer range.');
  }
  return number;
}

export function organizationShortName(name: string, shortName: string | null): string {
  if (shortName?.trim()) return shortName;
  return name
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map(word => word[0])
    .join('')
    .toUpperCase();
}

export function organizationLogoUrl(id: bigint, updatedAt: Date | null): string {
  const version = updatedAt ? Math.floor(updatedAt.getTime() / 1000) : null;
  return `/api/auth/organizations/${safeIdNumber(id)}/logo${version ? `?v=${version}` : ''}`;
}

export function publicUser(context: AuthenticatedContext) {
  const organization = context.user.organization;
  return {
    id: safeIdNumber(context.user.id),
    name: context.user.name,
    zid: context.user.zid ?? '',
    email: context.user.email,
    role: context.user.role,
    organization: organization ? {
      id: safeIdNumber(organization.id),
      name: organization.name,
      short_name: organizationShortName(organization.name, organization.shortName),
      logo_url: organization.logoPath
        ? organizationLogoUrl(organization.id, organization.updatedAt)
        : null,
    } : null,
  };
}

export async function getAuthenticatedContext(request: NextRequest): Promise<AuthenticatedContext | null> {
  const rawToken = request.cookies.get(SESSION_COOKIE)?.value;
  if (!rawToken || !/^[a-f0-9]{64}$/.test(rawToken)) return null;

  const sessionId = authSessionId(rawToken);
  const session = await prisma.session.findUnique({ where: { id: sessionId } });
  if (!session?.userId) return null;

  let remember = false;
  try {
    const payload: unknown = JSON.parse(session.payload);
    remember = payload !== null
      && typeof payload === 'object'
      && 'remember' in payload
      && (payload as { remember?: unknown }).remember === true;
  } catch {
    await prisma.session.deleteMany({ where: { id: sessionId } });
    return null;
  }

  const now = Math.floor(Date.now() / 1000);
  const configuredLifetime = Number.parseInt(process.env.SESSION_LIFETIME || '120', 10);
  const lifetime = Number.isFinite(configuredLifetime) && configuredLifetime > 0
    ? configuredLifetime
    : 120;
  if (!remember && session.lastActivity < now - lifetime * 60) {
    await prisma.session.deleteMany({ where: { id: sessionId } });
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    include: { organization: true },
  });
  if (!user) {
    await prisma.session.deleteMany({ where: { id: sessionId } });
    return null;
  }

  await prisma.session.update({
    where: { id: sessionId },
    data: { lastActivity: now },
  });

  return {
    user: {
      id: user.id,
      organizationId: user.organizationId,
      name: user.name,
      zid: user.zid,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      organization: user.organization ? {
        id: user.organization.id,
        name: user.organization.name,
        shortName: user.organization.shortName,
        logoPath: user.organization.logoPath,
        updatedAt: user.organization.updatedAt,
        isActive: user.organization.isActive,
      } : null,
    },
    remember,
    sessionId,
  };
}

export async function deletePendingLoginSession(challengeId: string): Promise<void> {
  await prisma.session.deleteMany({ where: { id: `${PENDING_SESSION_PREFIX}${challengeId}` } });
}

export async function issueLoginSession(
  userId: bigint,
  remember: boolean,
  request: NextRequest,
  user: ReturnType<typeof publicUser>
): Promise<NextResponse> {
  const rawToken = randomBytes(32).toString('hex');
  const sessionId = authSessionId(rawToken);
  const response = NextResponse.json({ user });
  await prisma.session.create({
    data: {
      id: sessionId,
      userId,
      ipAddress: request.headers.get('x-forwarded-for')?.split(',')[0]?.trim().slice(0, 45) ?? null,
      userAgent: request.headers.get('user-agent')?.slice(0, 1000) ?? null,
      payload: JSON.stringify({ remember }),
      lastActivity: Math.floor(Date.now() / 1000),
    },
  });
  response.cookies.set(SESSION_COOKIE, rawToken, {
    httpOnly: true,
    secure: secureCookies(),
    sameSite: 'lax',
    path: '/',
    maxAge: REMEMBER_SESSION_SECONDS,
  });
  response.cookies.set(CSRF_COOKIE, randomBytes(32).toString('hex'), {
    httpOnly: false,
    secure: secureCookies(),
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60,
  });
  return response;
}

function rateLimitClientKey(request: NextRequest): string {
  const address = request.headers.get('cf-connecting-ip')
    ?? request.headers.get('x-real-ip')
    ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    ?? 'unknown';
  return digest(address.slice(0, 100));
}

export async function consumeRateLimit(
  request: NextRequest,
  scope: string,
  limit: number
): Promise<boolean> {
  const now = Math.floor(Date.now() / 1000);
  const windowEnd = (Math.floor(now / 60) + 1) * 60;
  const key = `next:rate:${scope}:${rateLimitClientKey(request)}`;

  await prisma.$executeRaw`
    INSERT INTO \`cache\` (\`key\`, \`value\`, \`expiration\`)
    VALUES (${key}, '1', ${windowEnd})
    ON DUPLICATE KEY UPDATE
      \`value\` = IF(\`expiration\` <= ${now}, '1', CAST(CAST(\`value\` AS UNSIGNED) + 1 AS CHAR)),
      \`expiration\` = IF(\`expiration\` <= ${now}, ${windowEnd}, \`expiration\`)
  `;
  const record = await prisma.cache.findUnique({ where: { key } });
  const count = Number(record?.value);
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new Error('Rate-limit state is missing or invalid.');
  }
  return count > limit;
}

export function rateLimitedResponse() {
  const response = jsonError('Too many requests. Wait before trying again.', 429);
  response.headers.set('Retry-After', '60');
  return response;
}

export function logAuthFailure(message: string, error: unknown): void {
  const detail = error instanceof Error ? error.message : 'Unknown error';
  console.error(`[auth] ${message}: ${detail}`);
}

export function isUniqueConstraintError(error: unknown): boolean {
  return error !== null
    && typeof error === 'object'
    && 'code' in error
    && error.code === 'P2002';
}

export function isSmtpConfigured(): boolean {
  return process.env.MAIL_MAILER === 'smtp'
    && Boolean(process.env.MAIL_HOST)
    && Boolean(process.env.MAIL_USERNAME)
    && Boolean(process.env.MAIL_PASSWORD)
    && Boolean(process.env.MAIL_FROM_ADDRESS);
}

export function htmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function sendEmail(
  to: string,
  subject: string,
  html: string
): Promise<unknown> {
  const host = process.env.MAIL_HOST;
  const username = process.env.MAIL_USERNAME;
  const password = process.env.MAIL_PASSWORD;
  const fromAddress = process.env.MAIL_FROM_ADDRESS;
  if (!isSmtpConfigured() || !host || !username || !password || !fromAddress) {
    throw new Error('SMTP is not configured.');
  }

  const port = Number.parseInt(process.env.MAIL_PORT || '2525', 10);
  const secure = process.env.MAIL_SCHEME === 'smtps' || port === 465;

  return import('nodemailer').then(({ default: nodemailer }) => {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user: username, pass: password },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
    const fromName = (process.env.MAIL_FROM_NAME || 'CRGST').trim() || 'CRGST';
    return transporter.sendMail({
      from: {
        name: fromName.replace(/[\r\n"]/g, ''),
        address: fromAddress.trim(),
      },
      to: to.trim(),
      subject,
      html,
    });
  });
}
