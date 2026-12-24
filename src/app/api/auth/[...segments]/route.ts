import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { resolveOrganizationLogoPath } from '@/lib/organization-logo';
import {
  clearAuthCookies,
  authSessionId,
  consumeRateLimit,
  csrfResponse,
  getAuthenticatedContext,
  hashPassword,
  hasValidCsrf,
  htmlEscape,
  isSmtpConfigured,
  isUniqueConstraintError,
  jsonError,
  logAuthFailure,
  organizationLogoUrl,
  organizationShortName,
  passwordPolicyError,
  publicUser,
  rateLimitedResponse,
  readJson,
  safeIdNumber,
  sendEmail,
  issueLoginSession,
  stringField,
  validationError,
  validEmail,
  verifyPassword,
} from '@/lib/auth-server';

type RouteContext = { params: Promise<{ segments: string[] }> };
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const runtime = 'nodejs';

function isPositiveInteger(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

function formatEmailHint(email: string): string {
  const [local = '', domain = ''] = email.trim().split('@');
  return `${local.slice(0, 1)}***@${domain}`;
}

async function getLogo(organizationIdText: string): Promise<NextResponse> {
  if (!/^\d+$/.test(organizationIdText) || !isPositiveInteger(Number(organizationIdText))) {
    return jsonError('Not found.', 404);
  }
  const organizationId = BigInt(organizationIdText);
  const organization = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { logoPath: true },
  });
  const relativePath = organization?.logoPath ?? '';
  if (!/^organization-logos\/[A-Za-z0-9._-]+\.(?:jpg|jpeg|png|webp)$/i.test(relativePath)) {
    return jsonError('Not found.', 404);
  }

  const filePath = resolveOrganizationLogoPath(relativePath);
  if (!filePath) return jsonError('Not found.', 404);

  try {
    const image = await readFile(filePath);
    const contentType = relativePath.toLowerCase().endsWith('.png')
      ? 'image/png'
      : relativePath.toLowerCase().endsWith('.webp')
        ? 'image/webp'
        : 'image/jpeg';
    return new NextResponse(image, {
      headers: {
        'Content-Type': contentType,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=3600',
      },
    });
  } catch (error) {
    if (error !== null && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      return jsonError('Not found.', 404);
    }
    throw error;
  }
}

async function getSetupStatus(): Promise<NextResponse> {
  const state = await prisma.authSetupState.findUnique({ where: { id: 1 } });
  const admins = await prisma.user.count({ where: { role: 'admin' } });
  return NextResponse.json({
    needsSetup: state !== null && state.completedAt === null && admins === 0,
  });
}

async function getOrganizations(): Promise<NextResponse> {
  const organizations = await prisma.organization.findMany({
    where: { isActive: true },
    orderBy: { name: 'asc' },
    select: { id: true, name: true, shortName: true, logoPath: true, updatedAt: true },
  });

  return NextResponse.json({
    data: organizations.map(organization => ({
      id: safeIdNumber(organization.id),
      name: organization.name,
      short_name: organizationShortName(organization.name, organization.shortName),
      logo_url: organization.logoPath
        ? organizationLogoUrl(organization.id, organization.updatedAt)
        : null,
    })),
  });
}

async function getCurrentUser(request: NextRequest): Promise<NextResponse> {
  const context = await getAuthenticatedContext(request);
  if (!context) return jsonError('Unauthenticated.', 401);
  return NextResponse.json({ user: publicUser(context) });
}

async function dispatchGet(request: NextRequest, segments: string[]): Promise<NextResponse> {
  const route = segments.join('/');
  if (route === 'csrf') {
    const response = csrfResponse();
    response.headers.set('Cache-Control', 'no-store');
    return response;
  }
  if (route === 'organizations') return getOrganizations();
  if (route === 'setup-status') return getSetupStatus();
  if (route === 'me') return getCurrentUser(request);
  if (segments.length === 3 && segments[0] === 'organizations' && segments[2] === 'logo') {
    return getLogo(segments[1]);
  }
  return jsonError('Not found.', 404);
}

function validationMessages(
  body: Record<string, unknown>,
  fields: Array<{ key: string; label: string; max?: number; required?: boolean }>
): Record<string, string[]> {
  const errors: Record<string, string[]> = {};
  for (const field of fields) {
    const value = body[field.key];
    if (field.required && (typeof value !== 'string' || value.trim() === '')) {
      errors[field.key] = [`The ${field.label} field is required.`];
    } else if (typeof value === 'string' && field.max && value.length > field.max) {
      errors[field.key] = [`The ${field.label} must not be greater than ${field.max} characters.`];
    }
  }
  return errors;
}

function smtpUnavailableResponse(): NextResponse {
  return jsonError('Email OTP is not available until SMTP is configured in the environment.', 503);
}

async function setup(body: Record<string, unknown>): Promise<NextResponse> {
  const organizationName = stringField(body, 'organizationName')?.trim() ?? '';
  const name = stringField(body, 'name')?.trim() ?? '';
  const zid = stringField(body, 'zid')?.trim() ?? '';
  const email = stringField(body, 'email')?.trim().toLowerCase() ?? '';
  const password = stringField(body, 'password') ?? '';
  const confirmation = stringField(body, 'password_confirmation') ?? '';
  const errors = validationMessages(body, [
    { key: 'organizationName', label: 'organization name', max: 150, required: true },
    { key: 'name', label: 'name', max: 150, required: true },
    { key: 'zid', label: 'zid', max: 64, required: true },
    { key: 'email', label: 'email', max: 255, required: true },
    { key: 'password', label: 'password', required: true },
  ]);
  if (email && !validEmail(email)) errors.email = ['The email must be a valid email address.'];
  if (zid && !/^[A-Za-z0-9._-]+$/.test(zid)) {
    errors.zid = ['The zid format is invalid.'];
  }
  if (password) {
    const passwordError = passwordPolicyError(password);
    if (passwordError) errors.password = [passwordError];
  }
  if (password !== confirmation) errors.password_confirmation = ['The password confirmation does not match.'];
  if (Object.keys(errors).length > 0) return validationError(errors);

  const passwordHash = await hashPassword(password);
  try {
    const created = await prisma.$transaction(async transaction => {
      const stateRows = await transaction.$queryRaw<Array<{ completed_at: Date | null }>>`
        SELECT completed_at FROM auth_setup_state WHERE id = 1 FOR UPDATE
      `;
      if (stateRows.length === 0 || stateRows[0].completed_at !== null) return false;
      if (await transaction.user.count({ where: { role: 'admin' } }) > 0) return false;
      if (await transaction.organization.findUnique({ where: { name: organizationName } })) {
        return 'organization-conflict' as const;
      }
      if (await transaction.user.findUnique({ where: { email } })) return 'email-conflict' as const;

      const organization = await transaction.organization.create({
        data: { name: organizationName, createdAt: new Date(), updatedAt: new Date() },
      });
      await transaction.user.create({
        data: {
          organizationId: organization.id,
          zid: zid.toUpperCase(),
          name,
          email,
          password: passwordHash,
          role: 'admin',
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      });
      await transaction.payment.updateMany({
        where: { organizationId: null },
        data: { organizationId: organization.id },
      });
      await transaction.authSetupState.update({
        where: { id: 1 },
        data: { completedAt: new Date() },
      });
      return true;
    }, { isolationLevel: 'Serializable' });

    if (created === 'organization-conflict') {
      return validationError({ organizationName: ['The organization name has already been taken.'] });
    }
    if (created === 'email-conflict') {
      return validationError({ email: ['The email has already been taken.'] });
    }
    if (!created) return jsonError('Initial setup has already been completed.', 409);
    return NextResponse.json({ message: 'Organization and administrator created.' }, { status: 201 });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return jsonError('The organization or email has already been registered.', 409);
    }
    throw error;
  }
}

async function startLogin(
  request: NextRequest,
  body: Record<string, unknown>
): Promise<NextResponse> {
  if (!isSmtpConfigured()) return smtpUnavailableResponse();
  const organizationValue = Number(body.organizationId);
  const zid = stringField(body, 'zid')?.trim() ?? '';
  const password = stringField(body, 'password') ?? '';
  const errors: Record<string, string[]> = validationMessages(body, [
    { key: 'zid', label: 'zid', max: 64, required: true },
    { key: 'password', label: 'password', max: 255, required: true },
  ]);
  if (!isPositiveInteger(organizationValue)) {
    errors.organizationId = ['The organization id must be a valid integer.'];
  }
  if (Object.keys(errors).length > 0) return validationError(errors);

  const identifier = zid;
  const user = await prisma.user.findFirst({
    where: {
      organizationId: BigInt(organizationValue),
      isActive: true,
      OR: [
        { zid: identifier.toUpperCase() },
        { email: identifier.toLowerCase() },
      ],
      organization: { is: { isActive: true } },
    },
    include: { organization: true },
  });
  if (!user || !await verifyPassword(password, user.password)) {
    return jsonError('The organization, zID, or password is incorrect.', 422);
  }

  const challengeId = randomUUID();
  const code = String(randomInt(1000, 10000));
  const codeHash = await hashPassword(code);
  const now = new Date();
  const remember = body.remember === true || body.remember === 'true';
  await prisma.$transaction([
    prisma.loginOtpChallenge.create({
      data: {
        challengeId,
        userId: user.id,
        codeHash,
        attempts: 0,
        expiresAt: new Date(now.getTime() + 2 * 60 * 1000),
        lastSentAt: now,
        createdAt: now,
        updatedAt: now,
      },
    }),
    prisma.session.create({
      data: {
        id: `pending_${challengeId}`,
        userId: user.id,
        ipAddress: request.headers.get('x-forwarded-for')?.split(',')[0]?.trim().slice(0, 45) ?? null,
        userAgent: request.headers.get('user-agent')?.slice(0, 1000) ?? null,
        payload: JSON.stringify({ remember }),
        lastActivity: Math.floor(now.getTime() / 1000),
      },
    }),
  ]);

  try {
    await sendEmail(
      user.email,
      'Sign-in verification',
      `<h1>Sign-in verification</h1><p>Hello ${htmlEscape(user.name)},</p><p>Your CRGST verification code is:</p><p style="font-size:28px;font-weight:bold;letter-spacing:8px">${code}</p><p>This code expires in two minutes. If you did not request it, you can ignore this message.</p>`
    );
  } catch (error) {
    logAuthFailure('Could not send sign-in verification email', error);
    await prisma.$transaction([
      prisma.loginOtpChallenge.deleteMany({ where: { challengeId } }),
      prisma.session.deleteMany({ where: { id: `pending_${challengeId}` } }),
    ]);
    return jsonError('Could not send the verification email. Check SMTP settings.', 502);
  }

  return NextResponse.json({
    challengeId,
    emailHint: formatEmailHint(user.email),
    expiresInSeconds: 120,
  }, { status: 201 });
}

async function resendOtp(body: Record<string, unknown>): Promise<NextResponse> {
  if (!isSmtpConfigured()) return smtpUnavailableResponse();
  const challengeId = stringField(body, 'challengeId') ?? '';
  if (!UUID_PATTERN.test(challengeId)) {
    return validationError({ challengeId: ['The challenge id must be a valid UUID.'] });
  }

  const challenge = await prisma.loginOtpChallenge.findUnique({
    where: { challengeId },
    include: { user: true },
  });
  if (!challenge || challenge.consumedAt || challenge.expiresAt < new Date() || !challenge.user.isActive) {
    return jsonError('This sign-in challenge has expired. Start again.', 422);
  }
  if (challenge.lastSentAt && Date.now() - challenge.lastSentAt.getTime() < 60_000) {
    return jsonError('Wait before requesting another code.', 429);
  }

  const code = String(randomInt(1000, 10000));
  const codeHash = await hashPassword(code);
  try {
    await sendEmail(
      challenge.user.email,
      'Sign-in verification',
      `<h1>Sign-in verification</h1><p>Hello ${htmlEscape(challenge.user.name)},</p><p>Your CRGST verification code is:</p><p style="font-size:28px;font-weight:bold;letter-spacing:8px">${code}</p><p>This code expires in two minutes. If you did not request it, you can ignore this message.</p>`
    );
  } catch (error) {
    logAuthFailure('Could not resend sign-in verification email', error);
    return jsonError('Could not send the verification email. Check SMTP settings.', 502);
  }

  await prisma.loginOtpChallenge.update({
    where: { challengeId },
    data: {
      codeHash,
      attempts: 0,
      expiresAt: new Date(Date.now() + 2 * 60 * 1000),
      lastSentAt: new Date(),
      updatedAt: new Date(),
    },
  });
  return NextResponse.json({
    message: 'A new verification code was sent.',
    expiresInSeconds: 120,
  });
}

async function verifyOtp(
  request: NextRequest,
  body: Record<string, unknown>
): Promise<NextResponse> {
  const challengeId = stringField(body, 'challengeId') ?? '';
  const code = stringField(body, 'code') ?? '';
  if (!UUID_PATTERN.test(challengeId)
      || !/^\d{4}$/.test(code)) {
    return validationError({
      ...(!UUID_PATTERN.test(challengeId) ? { challengeId: ['The challenge id must be a valid UUID.'] } : {}),
      ...(!/^\d{4}$/.test(code) ? { code: ['The code must be four digits.'] } : {}),
    });
  }

  const result = await prisma.$transaction(async transaction => {
    await transaction.$queryRaw`
      SELECT challenge_id FROM login_otp_challenges
      WHERE challenge_id = ${challengeId}
      FOR UPDATE
    `;
    const challenge = await transaction.loginOtpChallenge.findUnique({
      where: { challengeId },
      include: { user: { include: { organization: true } } },
    });
    if (
      !challenge
      || challenge.consumedAt
      || challenge.expiresAt < new Date()
      || challenge.attempts >= 5
      || !challenge.user.isActive
      || !challenge.user.organization?.isActive
    ) {
      return { error: 'This code is invalid or expired. Start sign-in again.' };
    }

    if (!await verifyPassword(code, challenge.codeHash)) {
      await transaction.loginOtpChallenge.update({
        where: { challengeId },
        data: { attempts: { increment: 1 }, updatedAt: new Date() },
      });
      return { error: 'The verification code is incorrect.' };
    }

    const pending = await transaction.session.findUnique({
      where: { id: `pending_${challengeId}` },
    });
    let remember = false;
    if (pending?.userId === challenge.user.id) {
      try {
        const payload: unknown = JSON.parse(pending.payload);
        remember = payload !== null
          && typeof payload === 'object'
          && 'remember' in payload
          && (payload as { remember?: unknown }).remember === true;
      } catch {
        remember = false;
      }
    }
    await transaction.loginOtpChallenge.update({
      where: { challengeId },
      data: { consumedAt: new Date(), updatedAt: new Date() },
    });
    await transaction.session.deleteMany({ where: { id: `pending_${challengeId}` } });
    return { userId: challenge.user.id, remember };
  });

  if (!('userId' in result)) return jsonError(result.error, 422);
  const user = await prisma.user.findUnique({
    where: { id: result.userId },
    include: { organization: true },
  });
  if (!user) return jsonError('This account is no longer available.', 422);

  const remember = result.remember === true;
  const context = {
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
    sessionId: '',
  };
  return issueLoginSession(
    user.id,
    remember,
    request,
    publicUser(context)
  );
}

async function forgotPassword(body: Record<string, unknown>): Promise<NextResponse> {
  if (!isSmtpConfigured()) {
    return jsonError('Password recovery is not available until SMTP is configured.', 503);
  }
  const organizationValue = Number(body.organizationId);
  const zid = stringField(body, 'zid')?.trim() ?? '';
  const errors = validationMessages(body, [
    { key: 'zid', label: 'zid', max: 64, required: true },
  ]);
  if (!isPositiveInteger(organizationValue)) {
    errors.organizationId = ['The organization id must be a valid integer.'];
  }
  if (Object.keys(errors).length > 0) return validationError(errors);

  const user = await prisma.user.findFirst({
    where: {
      organizationId: BigInt(organizationValue),
      zid: zid.toUpperCase(),
      isActive: true,
    },
  });
  if (user) {
    const priorToken = await prisma.passwordResetToken.findUnique({
      where: { email: user.email },
    });
    if (!priorToken?.createdAt || Date.now() - priorToken.createdAt.getTime() >= 60_000) {
      const token = randomBytes(32).toString('hex');
      const tokenHash = await hashPassword(token);
      const createdAt = new Date();
      await prisma.passwordResetToken.upsert({
        where: { email: user.email },
        create: { email: user.email, token: tokenHash, createdAt },
        update: { token: tokenHash, createdAt },
      });

      const frontendUrl = (process.env.FRONTEND_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
      const resetUrl = new URL('/en/reset-password', frontendUrl);
      resetUrl.searchParams.set('token', token);
      resetUrl.searchParams.set('email', user.email);
      try {
        await sendEmail(
          user.email,
          'Password reset',
          `<h1>Password reset</h1><p>Hello ${htmlEscape(user.name)},</p><p>Use the link below to choose a new CRGST password:</p><p><a href="${htmlEscape(resetUrl.toString())}">Reset password</a></p><p>This link expires in one hour. If you did not request it, you can ignore this message.</p>`
        );
      } catch (error) {
        logAuthFailure('Could not send password reset email', error);
        return jsonError('Could not send the password reset email. Check SMTP settings.', 502);
      }
    }
  }
  return NextResponse.json({
    message: 'If the account exists, a password reset link has been sent to its registered email.',
  });
}

async function resetPassword(body: Record<string, unknown>): Promise<NextResponse> {
  const email = stringField(body, 'email')?.trim().toLowerCase() ?? '';
  const token = stringField(body, 'token') ?? '';
  const password = stringField(body, 'password') ?? '';
  const confirmation = stringField(body, 'password_confirmation') ?? '';
  const errors = validationMessages(body, [
    { key: 'email', label: 'email', max: 255, required: true },
    { key: 'token', label: 'token', required: true },
    { key: 'password', label: 'password', required: true },
  ]);
  if (email && !validEmail(email)) errors.email = ['The email must be a valid email address.'];
  if (password) {
    const passwordError = passwordPolicyError(password);
    if (passwordError) errors.password = [passwordError];
  }
  if (password !== confirmation) errors.password_confirmation = ['The password confirmation does not match.'];
  if (Object.keys(errors).length > 0) return validationError(errors);

  const resetRecord = await prisma.passwordResetToken.findUnique({ where: { email } });
  if (
    !resetRecord?.createdAt
    || Date.now() - resetRecord.createdAt.getTime() > 60 * 60 * 1000
    || !await verifyPassword(token, resetRecord.token)
  ) {
    return jsonError('The reset link is invalid or expired.', 422);
  }

  const passwordHash = await hashPassword(password);
  const user = await prisma.$transaction(async transaction => {
    const latestRecord = await transaction.passwordResetToken.findUnique({ where: { email } });
    if (
      !latestRecord?.createdAt
      || Date.now() - latestRecord.createdAt.getTime() > 60 * 60 * 1000
      || !await verifyPassword(token, latestRecord.token)
    ) return null;
    const existingUser = await transaction.user.findUnique({ where: { email } });
    if (!existingUser) return null;

    const updatedUser = await transaction.user.update({
      where: { email },
      data: {
        password: passwordHash,
        rememberToken: randomBytes(30).toString('hex'),
        updatedAt: new Date(),
      },
    });
    await transaction.loginOtpChallenge.deleteMany({ where: { userId: updatedUser.id } });
    await transaction.passwordResetToken.delete({ where: { email } });
    return updatedUser;
  });
  if (!user) return jsonError('The reset link is invalid or expired.', 422);
  return NextResponse.json({ message: 'Password reset complete. You can now sign in.' });
}

async function logout(request: NextRequest): Promise<NextResponse> {
  const rawToken = request.cookies.get('crgst_session')?.value;
  if (rawToken && /^[a-f0-9]{64}$/.test(rawToken)) {
    const sessionId = authSessionId(rawToken);
    await prisma.session.deleteMany({ where: { id: sessionId } });
  }
  const response = NextResponse.json({ message: 'Signed out.' });
  clearAuthCookies(response);
  return response;
}

const RATE_LIMITS: Record<string, number> = {
  setup: 5,
  login: 15,
  'verify-otp': 15,
  'resend-otp': 5,
  'forgot-password': 10,
  'reset-password': 10,
};

async function dispatchPost(
  request: NextRequest,
  segments: string[]
): Promise<NextResponse> {
  const route = segments.join('/');
  const rateLimit = RATE_LIMITS[route];
  const validRoutes = new Set([
    'setup',
    'login',
    'verify-otp',
    'resend-otp',
    'forgot-password',
    'reset-password',
    'logout',
  ]);
  if (!validRoutes.has(route)) return jsonError('Not found.', 404);
  if (!hasValidCsrf(request)) return jsonError('CSRF token mismatch.', 419);
  if (rateLimit && await consumeRateLimit(request, route, rateLimit)) {
    return rateLimitedResponse();
  }

  const body = await readJson(request);
  if (!body && route !== 'logout') {
    return jsonError('The request body must be valid JSON.', 400);
  }
  if (route === 'setup') return setup(body ?? {});
  if (route === 'login') return startLogin(request, body ?? {});
  if (route === 'verify-otp') return verifyOtp(request, body ?? {});
  if (route === 'resend-otp') return resendOtp(body ?? {});
  if (route === 'forgot-password') return forgotPassword(body ?? {});
  if (route === 'reset-password') return resetPassword(body ?? {});
  return logout(request);
}

export async function GET(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  const { segments } = await context.params;
  return dispatchGet(request, segments);
}

export async function POST(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  const { segments } = await context.params;
  return dispatchPost(request, segments);
}
