import { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/prisma', () => ({ prisma: {} }));

import {
  hasValidCsrf,
  organizationShortName,
  passwordPolicyError,
  safeIdNumber,
  verifyPassword,
} from '@/lib/auth-server';
import { GET, POST } from '@/app/api/auth/[...segments]/route';
import {
  GET as getAdmin,
  POST as postAdmin,
} from '@/app/api/admin/[...segments]/route';
import { GET as getPayments } from '@/app/api/payments/route';

describe('password compatibility', () => {
  it('accepts Laravel bcrypt hashes with the 2y prefix', async () => {
    const hash = await bcrypt.hash('ExistingPassword1!', 4);
    const laravelHash = hash.replace(/^\$2b\$/, '$2y$');

    await expect(verifyPassword('ExistingPassword1!', laravelHash)).resolves.toBe(true);
    await expect(verifyPassword('WrongPassword1!', laravelHash)).resolves.toBe(false);
    await expect(verifyPassword('ExistingPassword1!', '$argon2id$unsupported')).resolves.toBe(false);
  });

  it('enforces the existing password complexity requirements', () => {
    expect(passwordPolicyError('GoodPassword1!')).toBeNull();
    expect(passwordPolicyError('short')).toContain('8 characters');
    expect(passwordPolicyError('alllowercase1!')).toContain('uppercase and lowercase');
    expect(passwordPolicyError('NoNumber!')).toContain('number');
    expect(passwordPolicyError('NoSymbol123')).toContain('symbol');
  });
});

describe('request and organization helpers', () => {
  it('requires an authenticated session for payment reads', async () => {
    const request = new NextRequest('http://localhost/api/payments', {
      headers: { host: 'localhost' },
    });
    const response = await getPayments(request);
    expect(response.status).toBe(401);
  });

  it('issues a fresh double-submit CSRF token and rejects protected posts without it', async () => {
    const csrfRequest = new NextRequest('http://localhost/api/auth/csrf', {
      headers: { host: 'localhost' },
    });
    const csrfResponse = await GET(csrfRequest, {
      params: Promise.resolve({ segments: ['csrf'] }),
    });
    const csrfBody = await csrfResponse.json() as { csrfToken: string };
    expect(csrfResponse.status).toBe(200);
    expect(csrfBody.csrfToken).toMatch(/^[a-f0-9]{64}$/);
    expect(csrfResponse.headers.get('set-cookie')).toContain('crgst_csrf=');

    const postRequest = new NextRequest('http://localhost/api/auth/login', {
      method: 'POST',
      headers: { host: 'localhost' },
    });
    const rejected = await POST(postRequest, {
      params: Promise.resolve({ segments: ['login'] }),
    });
    expect(rejected.status).toBe(419);
  });

  it('protects administration endpoints with an authenticated admin session and CSRF', async () => {
    const request = new NextRequest('http://localhost/api/admin/users', {
      headers: { host: 'localhost' },
    });
    const unauthorized = await getAdmin(request, {
      params: Promise.resolve({ segments: ['users'] }),
    });
    expect(unauthorized.status).toBe(401);

    const missingCsrf = new NextRequest('http://localhost/api/admin/users', {
      method: 'POST',
      headers: { host: 'localhost' },
      body: JSON.stringify({}),
    });
    const rejected = await postAdmin(missingCsrf, {
      params: Promise.resolve({ segments: ['users'] }),
    });
    expect(rejected.status).toBe(419);
  });

  it('requires matching CSRF cookie/header and same-host origin', () => {
    const sameOrigin = new NextRequest('http://localhost/api/auth/setup', {
      headers: {
        host: 'localhost',
        cookie: 'crgst_csrf=valid-token',
        'x-csrf-token': 'valid-token',
        origin: 'http://localhost',
      },
    });
    const mismatch = new NextRequest('http://localhost/api/auth/setup', {
      headers: {
        host: 'localhost',
        cookie: 'crgst_csrf=valid-token',
        'x-csrf-token': 'other-token',
        origin: 'http://localhost',
      },
    });
    const foreignOrigin = new NextRequest('http://localhost/api/auth/setup', {
      headers: {
        host: 'localhost',
        cookie: 'crgst_csrf=valid-token',
        'x-csrf-token': 'valid-token',
        origin: 'https://attacker.example',
      },
    });

    expect(hasValidCsrf(sameOrigin)).toBe(true);
    expect(hasValidCsrf(mismatch)).toBe(false);
    expect(hasValidCsrf(foreignOrigin)).toBe(false);
  });

  it('preserves organization short-name derivation and safe JSON IDs', () => {
    expect(organizationShortName('Corporate Ranking GST', null)).toBe('CRG');
    expect(organizationShortName('Corporate Ranking GST', 'cr')).toBe('cr');
    expect(safeIdNumber(BigInt(42))).toBe(42);
    expect(() => safeIdNumber(BigInt(Number.MAX_SAFE_INTEGER) + BigInt(1))).toThrow();
  });
});
