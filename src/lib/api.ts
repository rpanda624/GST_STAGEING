let csrfToken: string | null = null;

export async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const method = (init.method || 'GET').toUpperCase();
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');

  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const csrfResponse = await fetch('/api/auth/csrf', {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!csrfResponse.ok) {
      throw new Error('Could not establish a secure session. Refresh and try again.');
    }

    const csrfBody = (await csrfResponse.json()) as { csrfToken?: string };
    csrfToken = csrfBody.csrfToken || null;
    if (!csrfToken) {
      throw new Error('Could not establish a secure session. Refresh and try again.');
    }
    headers.set('X-CSRF-TOKEN', csrfToken);
  }

  const response = await fetch(input, {
    ...init,
    method,
    headers,
    credentials: 'same-origin',
    cache: init.cache || 'no-store',
  });

  if (response.status === 401 && typeof window !== 'undefined') {
    window.dispatchEvent(new Event('crgst:unauthenticated'));
  }

  return response;
}
