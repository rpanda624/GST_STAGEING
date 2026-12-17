export interface OrganizationBranding {
  name: string;
  short_name?: string | null;
  logo_url?: string | null;
}

export function updateOrganizationBranding(
  organization: OrganizationBranding | null | undefined,
  pageTitle: string
): void {
  document.title = `${pageTitle} | ${organization?.short_name || 'CRGST'}`;

  let favicon = document.querySelector<HTMLLinkElement>('link[rel~="icon"]');
  if (!favicon) {
    favicon = document.createElement('link');
    favicon.rel = 'icon';
    document.head.appendChild(favicon);
  }
  favicon.href = organization?.logo_url || '/images/logo.png';
}
