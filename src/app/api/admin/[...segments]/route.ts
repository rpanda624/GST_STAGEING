import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  getAuthenticatedContext,
  hashPassword,
  hasValidCsrf,
  isUniqueConstraintError,
  jsonError,
  organizationLogoUrl,
  organizationShortName,
  passwordPolicyError,
  readJson,
  safeIdNumber,
  stringField,
  validationError,
  validEmail,
} from '@/lib/auth-server';
import {
  deleteOrganizationLogo,
  InvalidOrganizationLogoError,
  saveOrganizationLogo,
} from '@/lib/organization-logo';

type RouteContext = { params: Promise<{ segments: string[] }> };
type FormBody = {
  name: string;
  shortName: string | null;
  shortNameProvided: boolean;
  isActive: boolean;
  logo: File | null;
};

function isPositiveInteger(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

function parseId(value: string): bigint | null {
  if (!/^\d+$/.test(value) || !isPositiveInteger(Number(value))) return null;
  return BigInt(value);
}

function parseBoolean(value: unknown): boolean | null {
  if (value === true || value === 1 || value === '1' || value === 'true') return true;
  if (value === false || value === 0 || value === '0' || value === 'false') return false;
  return null;
}

async function requireAdmin(request: NextRequest): Promise<
  { userId: bigint } | { response: NextResponse }
> {
  const context = await getAuthenticatedContext(request);
  if (!context) return { response: jsonError('Unauthenticated.', 401) };
  if (context.user.role !== 'admin') {
    return { response: jsonError('Administrator access required.', 403) };
  }
  return { userId: context.user.id };
}

function serializeOrganization(
  organization: {
    id: bigint;
    name: string;
    shortName: string | null;
    logoPath: string | null;
    isActive: boolean;
    updatedAt: Date | null;
    createdAt: Date | null;
  }
) {
  return {
    id: safeIdNumber(organization.id),
    name: organization.name,
    short_name: organizationShortName(organization.name, organization.shortName),
    logo_url: organization.logoPath
      ? organizationLogoUrl(organization.id, organization.updatedAt)
      : null,
    is_active: organization.isActive,
    created_at: organization.createdAt?.toISOString() ?? null,
    updated_at: organization.updatedAt?.toISOString() ?? null,
  };
}

async function listOrganizations(): Promise<NextResponse> {
  const organizations = await prisma.organization.findMany({
    select: {
      id: true,
      name: true,
      shortName: true,
      logoPath: true,
      isActive: true,
      updatedAt: true,
      createdAt: true,
    },
    orderBy: { name: 'asc' },
  });
  return NextResponse.json({ data: organizations.map(serializeOrganization) });
}

async function listUsers(): Promise<NextResponse> {
  const users = await prisma.user.findMany({
    select: {
      id: true,
      organizationId: true,
      zid: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      createdAt: true,
      organization: { select: { id: true, name: true } },
    },
    orderBy: { name: 'asc' },
  });
  return NextResponse.json({
    data: users.map(user => ({
      id: safeIdNumber(user.id),
      organization_id: user.organizationId === null ? null : safeIdNumber(user.organizationId),
      zid: user.zid ?? '',
      name: user.name,
      email: user.email,
      role: user.role,
      is_active: user.isActive,
      created_at: user.createdAt?.toISOString() ?? null,
      organization: user.organization ? {
        id: safeIdNumber(user.organization.id),
        name: user.organization.name,
      } : null,
    })),
  });
}

function parseOrganizationForm(form: FormData, editing: boolean): {
  body?: FormBody;
  errors?: Record<string, string[]>;
} {
  const name = typeof form.get('name') === 'string' ? String(form.get('name')).trim() : '';
  const rawShortName = typeof form.get('short_name') === 'string'
    ? String(form.get('short_name')).trim()
    : '';
  const shortNameProvided = form.has('short_name');
  const rawActive = form.get('is_active');
  const isActive = rawActive === null && !editing ? true : parseBoolean(rawActive);
  const logoEntry = form.get('logo');
  const logo = typeof File !== 'undefined' && logoEntry instanceof File && logoEntry.size > 0
    ? logoEntry
    : null;
  const errors: Record<string, string[]> = {};

  if (!name) errors.name = ['The name field is required.'];
  else if (name.length > 150) errors.name = ['The name must not be greater than 150 characters.'];
  if (rawShortName.length > 20) {
    errors.short_name = ['The short name must not be greater than 20 characters.'];
  }
  if (isActive === null) errors.is_active = ['The is active field must be true or false.'];
  if (logoEntry !== null && (typeof logoEntry === 'string' || !logo)) {
    errors.logo = ['The logo must be a JPG, PNG, or WebP image no larger than 2 MB.'];
  }
  if (Object.keys(errors).length > 0 || isActive === null) return { errors };
  return {
    body: {
      name,
      shortName: rawShortName || null,
      shortNameProvided,
      isActive,
      logo,
    },
  };
}

async function readOrganizationForm(request: NextRequest): Promise<FormData | NextResponse> {
  try {
    return await request.formData();
  } catch {
    return jsonError('The request body could not be read.', 400);
  }
}

async function storeLogo(file: File | null): Promise<string | null | NextResponse> {
  if (!file) return null;
  try {
    return await saveOrganizationLogo(file);
  } catch (error) {
    if (error instanceof InvalidOrganizationLogoError) {
      return validationError({ logo: [error.message] });
    }
    throw error;
  }
}

async function cleanupLogo(relativePath: string | null): Promise<void> {
  if (!relativePath) return;
  try {
    await deleteOrganizationLogo(relativePath);
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'Unknown filesystem error';
    console.error(`[admin] Could not remove organization logo: ${detail}`);
  }
}

async function createOrganization(form: FormData): Promise<NextResponse> {
  const parsed = parseOrganizationForm(form, false);
  if (parsed.errors || !parsed.body) return validationError(parsed.errors ?? {});
  const logoPath = await storeLogo(parsed.body.logo);
  if (logoPath instanceof NextResponse) return logoPath;

  try {
    const organization = await prisma.organization.create({
      data: {
        name: parsed.body.name,
        shortName: organizationShortName(parsed.body.name, parsed.body.shortName),
        isActive: parsed.body.isActive,
        logoPath,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    });
    return NextResponse.json({ data: serializeOrganization(organization) }, { status: 201 });
  } catch (error) {
    await cleanupLogo(logoPath);
    if (isUniqueConstraintError(error)) {
      return validationError({ name: ['The name has already been taken.'] });
    }
    throw error;
  }
}

async function updateOrganization(
  organizationId: bigint,
  form: FormData
): Promise<NextResponse> {
  const parsed = parseOrganizationForm(form, true);
  if (parsed.errors || !parsed.body) return validationError(parsed.errors ?? {});
  const existing = await prisma.organization.findUnique({ where: { id: organizationId } });
  if (!existing) return jsonError('Organization not found.', 404);

  const logoPath = await storeLogo(parsed.body.logo);
  if (logoPath instanceof NextResponse) return logoPath;
  try {
    const organization = await prisma.organization.update({
      where: { id: organizationId },
      data: {
        name: parsed.body.name,
        shortName: organizationShortName(
          parsed.body.name,
          parsed.body.shortNameProvided ? parsed.body.shortName : existing.shortName
        ),
        isActive: parsed.body.isActive,
        updatedAt: new Date(),
        ...(logoPath ? { logoPath } : {}),
      },
    });
    if (logoPath && existing.logoPath) await cleanupLogo(existing.logoPath);
    return NextResponse.json({ data: serializeOrganization(organization) });
  } catch (error) {
    await cleanupLogo(logoPath);
    if (isUniqueConstraintError(error)) {
      return validationError({ name: ['The name has already been taken.'] });
    }
    throw error;
  }
}

async function deleteOrganization(organizationId: bigint): Promise<NextResponse> {
  const result = await prisma.$transaction(async transaction => {
    const rows = await transaction.$queryRaw<Array<{ id: bigint }>>`
      SELECT id FROM organizations WHERE id = ${organizationId} FOR UPDATE
    `;
    if (rows.length === 0) return { kind: 'missing' as const };
    const [users, payments] = await Promise.all([
      transaction.user.count({ where: { organizationId } }),
      transaction.payment.count({ where: { organizationId } }),
    ]);
    if (users > 0 || payments > 0) return { kind: 'in-use' as const };

    const organization = await transaction.organization.delete({
      where: { id: organizationId },
      select: { logoPath: true },
    });
    return { kind: 'deleted' as const, logoPath: organization.logoPath };
  });

  if (result.kind === 'missing') return jsonError('Organization not found.', 404);
  if (result.kind === 'in-use') {
    return jsonError('Move or remove this organization’s users and payments before deleting it.', 409);
  }
  await cleanupLogo(result.logoPath);
  return NextResponse.json({ deleted: true });
}

function validateUserFields(body: Record<string, unknown>, updating: boolean) {
  const organizationId = Number(body.organization_id);
  const zid = stringField(body, 'zid')?.trim().toUpperCase() ?? '';
  const name = stringField(body, 'name')?.trim() ?? '';
  const email = stringField(body, 'email')?.trim().toLowerCase() ?? '';
  const role = stringField(body, 'role') ?? '';
  const isActive = parseBoolean(body.is_active);
  const password = stringField(body, 'password') ?? '';
  const confirmation = stringField(body, 'password_confirmation') ?? '';
  const errors: Record<string, string[]> = {};

  if (!isPositiveInteger(organizationId)) {
    errors.organization_id = ['The organization id must be a valid integer.'];
  }
  if (!zid) errors.zid = ['The zid field is required.'];
  else if (zid.length > 64) errors.zid = ['The zid must not be greater than 64 characters.'];
  else if (!/^[A-Z0-9._-]+$/.test(zid)) errors.zid = ['The zid format is invalid.'];
  if (!name) errors.name = ['The name field is required.'];
  else if (name.length > 150) errors.name = ['The name must not be greater than 150 characters.'];
  if (!email || !validEmail(email)) errors.email = ['The email must be a valid email address.'];
  else if (email.length > 255) errors.email = ['The email must not be greater than 255 characters.'];
  if (role !== 'admin' && role !== 'user') errors.role = ['The selected role is invalid.'];
  if (isActive === null) errors.is_active = ['The is active field must be true or false.'];

  if (!updating || password !== '') {
    if (!password) errors.password = ['The password field is required.'];
    else {
      const passwordError = passwordPolicyError(password);
      if (passwordError) errors.password = [passwordError];
    }
    if (password !== confirmation) {
      errors.password_confirmation = ['The password confirmation does not match.'];
    }
  }

  return {
    values: {
      organizationId,
      zid,
      name,
      email,
      role,
      isActive: isActive ?? true,
      password,
    },
    errors,
  };
}

async function createUser(body: Record<string, unknown>): Promise<NextResponse> {
  const { values, errors } = validateUserFields(body, false);
  if (Object.keys(errors).length > 0) return validationError(errors);
  const organization = await prisma.organization.findUnique({
    where: { id: BigInt(values.organizationId) },
  });
  if (!organization) {
    return validationError({ organization_id: ['The selected organization does not exist.'] });
  }

  try {
    const user = await prisma.user.create({
      data: {
        organizationId: organization.id,
        zid: values.zid,
        name: values.name,
        email: values.email,
        password: await hashPassword(values.password),
        role: values.role,
        isActive: values.isActive,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      include: { organization: { select: { id: true, name: true } } },
    });
    return NextResponse.json({
      data: {
        id: safeIdNumber(user.id),
        organization_id: safeIdNumber(organization.id),
        zid: user.zid,
        name: user.name,
        email: user.email,
        role: user.role,
        is_active: user.isActive,
        created_at: user.createdAt?.toISOString() ?? null,
        organization: user.organization ? {
          id: safeIdNumber(user.organization.id),
          name: user.organization.name,
        } : null,
      },
    }, { status: 201 });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return jsonError('A user with this email or zID already exists in the organization.', 422);
    }
    throw error;
  }
}

async function updateUser(
  requestUserId: bigint,
  userId: bigint,
  body: Record<string, unknown>
): Promise<NextResponse> {
  const { values, errors } = validateUserFields(body, true);
  if (Object.keys(errors).length > 0) return validationError(errors);
  const existing = await prisma.user.findUnique({ where: { id: userId } });
  if (!existing) return jsonError('User not found.', 404);
  const organization = await prisma.organization.findUnique({
    where: { id: BigInt(values.organizationId) },
  });
  if (!organization) {
    return validationError({ organization_id: ['The selected organization does not exist.'] });
  }

  const passwordHash = values.password ? await hashPassword(values.password) : null;
  try {
    const result = await prisma.$transaction(async transaction => {
      await transaction.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
      const current = await transaction.user.findUnique({ where: { id: userId } });
      if (!current) return { kind: 'missing' as const };
      const removingActiveAdmin = current.role === 'admin'
        && current.isActive
        && (values.role !== 'admin' || !values.isActive);
      if (removingActiveAdmin) {
        const activeAdmins = await transaction.$queryRaw<Array<{ id: bigint }>>`
          SELECT id FROM users WHERE role = 'admin' AND is_active = 1 FOR UPDATE
        `;
        if (activeAdmins.length <= 1) return { kind: 'last-admin' as const };
      }

      const user = await transaction.user.update({
        where: { id: userId },
        data: {
          organizationId: organization.id,
          zid: values.zid,
          name: values.name,
          email: values.email,
          role: values.role,
          isActive: values.isActive,
          updatedAt: new Date(),
          ...(passwordHash ? { password: passwordHash } : {}),
        },
        include: { organization: { select: { id: true, name: true } } },
      });
      return { kind: 'updated' as const, user };
    });

    if (result.kind === 'missing') return jsonError('User not found.', 404);
    if (result.kind === 'last-admin') {
      return jsonError('The last active administrator cannot be disabled or demoted.', 422);
    }
    const user = result.user;
    return NextResponse.json({
      data: {
        id: safeIdNumber(user.id),
        organization_id: safeIdNumber(organization.id),
        zid: user.zid,
        name: user.name,
        email: user.email,
        role: user.role,
        is_active: user.isActive,
        created_at: user.createdAt?.toISOString() ?? null,
        organization: user.organization ? {
          id: safeIdNumber(user.organization.id),
          name: user.organization.name,
        } : null,
      },
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return jsonError('A user with this email or zID already exists in the organization.', 422);
    }
    throw error;
  }
}

async function deleteUser(requestUserId: bigint, userId: bigint): Promise<NextResponse> {
  if (requestUserId === userId) {
    return jsonError('You cannot delete your own administrator account.', 422);
  }
  const result = await prisma.$transaction(async transaction => {
    await transaction.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
    const user = await transaction.user.findUnique({ where: { id: userId } });
    if (!user) return 'missing' as const;
    if (user.role === 'admin' && user.isActive) {
      const activeAdmins = await transaction.$queryRaw<Array<{ id: bigint }>>`
        SELECT id FROM users WHERE role = 'admin' AND is_active = 1 FOR UPDATE
      `;
      if (activeAdmins.length <= 1) return 'last-admin' as const;
    }
    await transaction.user.delete({ where: { id: userId } });
    return 'deleted' as const;
  });

  if (result === 'missing') return jsonError('User not found.', 404);
  if (result === 'last-admin') {
    return jsonError('The last active administrator cannot be deleted.', 422);
  }
  return NextResponse.json({ deleted: true });
}

async function dispatchGet(request: NextRequest, segments: string[]): Promise<NextResponse> {
  const admin = await requireAdmin(request);
  if ('response' in admin) return admin.response;
  const route = segments.join('/');
  if (route === 'organizations') return listOrganizations();
  if (route === 'users') return listUsers();
  return jsonError('Not found.', 404);
}

async function dispatchPost(request: NextRequest, segments: string[]): Promise<NextResponse> {
  if (!hasValidCsrf(request)) return jsonError('CSRF token mismatch.', 419);
  const admin = await requireAdmin(request);
  if ('response' in admin) return admin.response;

  if (segments[0] === 'organizations' && segments.length === 1) {
    const form = await readOrganizationForm(request);
    if (form instanceof NextResponse) return form;
    return createOrganization(form);
  }
  if (segments[0] === 'organizations' && segments.length === 2) {
    const organizationId = parseId(segments[1]);
    if (organizationId === null) return jsonError('Organization not found.', 404);
    const form = await readOrganizationForm(request);
    if (form instanceof NextResponse) return form;
    if (form.get('_method') !== 'PUT') return jsonError('Method not allowed.', 405);
    return updateOrganization(organizationId, form);
  }
  if (segments.length === 1 && segments[0] === 'users') {
    const body = await readJson(request);
    if (!body) return jsonError('The request body must be valid JSON.', 400);
    return createUser(body);
  }
  return jsonError('Not found.', 404);
}

async function dispatchPut(request: NextRequest, segments: string[]): Promise<NextResponse> {
  if (!hasValidCsrf(request)) return jsonError('CSRF token mismatch.', 419);
  const admin = await requireAdmin(request);
  if ('response' in admin) return admin.response;
  if (segments.length !== 2 || segments[0] !== 'users') {
    return jsonError('Not found.', 404);
  }
  const userId = parseId(segments[1]);
  if (userId === null) return jsonError('User not found.', 404);
  const body = await readJson(request);
  if (!body) return jsonError('The request body must be valid JSON.', 400);
  return updateUser(admin.userId, userId, body);
}

async function dispatchDelete(request: NextRequest, segments: string[]): Promise<NextResponse> {
  if (!hasValidCsrf(request)) return jsonError('CSRF token mismatch.', 419);
  const admin = await requireAdmin(request);
  if ('response' in admin) return admin.response;
  if (segments.length !== 2) return jsonError('Not found.', 404);
  const id = parseId(segments[1]);
  if (id === null) return jsonError('Not found.', 404);
  if (segments[0] === 'users') return deleteUser(admin.userId, id);
  if (segments[0] === 'organizations') return deleteOrganization(id);
  return jsonError('Not found.', 404);
}

export const runtime = 'nodejs';

export async function GET(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  return dispatchGet(request, (await context.params).segments);
}

export async function POST(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  return dispatchPost(request, (await context.params).segments);
}

export async function PUT(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  return dispatchPut(request, (await context.params).segments);
}

export async function DELETE(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  return dispatchDelete(request, (await context.params).segments);
}
