'use client';

import React, { useEffect, useState } from 'react';
import { Box } from '@mui/material';
import countryJson from 'flag-icons/country.json';

export type CountryName =
  | 'United States'
  | 'United Kingdom'
  | 'Canada'
  | 'Germany'
  | 'India'
  | 'Australia'
  | 'France'
  | 'Japan'
  | 'Singapore'
  | 'Brazil';

export const COUNTRY_OPTIONS: CountryName[] = [
  'United States',
  'United Kingdom',
  'Canada',
  'Germany',
  'India',
  'Australia',
  'France',
  'Japan',
  'Singapore',
  'Brazil',
];

const EXTRA_NAME_TO_ISO: Record<string, string> = {
  us: 'us',
  usa: 'us',
  'united states': 'us',
  'united states of america': 'us',
  uk: 'gb',
  gb: 'gb',
  'united kingdom': 'gb',
  'great britain': 'gb',
  england: 'gb',
  hk: 'hk',
  'hong kong': 'hk',
  'hong kong sar china': 'hk',
  mo: 'mo',
  macao: 'mo',
  macau: 'mo',
  'macao sar china': 'mo',
  uae: 'ae',
  'united arab emirates': 'ae',
  kr: 'kr',
  'south korea': 'kr',
  'korea, republic of': 'kr',
  ru: 'ru',
  russia: 'ru',
  'russian federation': 'ru',
  tw: 'tw',
  taiwan: 'tw',
  vn: 'vn',
  vietnam: 'vn',
  'viet nam': 'vn',
  cz: 'cz',
  czechia: 'cz',
  'czech republic': 'cz',
  tr: 'tr',
  turkey: 'tr',
  türkiye: 'tr',
  turkiye: 'tr',
  ps: 'ps',
  palestine: 'ps',
  'palestinian territories': 'ps',
  ir: 'ir',
  iran: 'ir',
  sy: 'sy',
  syria: 'sy',
  bo: 'bo',
  bolivia: 'bo',
  ve: 've',
  venezuela: 've',
  tz: 'tz',
  tanzania: 'tz',
  mm: 'mm',
  myanmar: 'mm',
  'myanmar (burma)': 'mm',
  la: 'la',
  laos: 'la',
  bn: 'bn',
  brunei: 'bn',
  ci: 'ci',
  "côte d'ivoire": 'ci',
  'ivory coast': 'ci',
};

const ISO_LABEL_OVERRIDES: Record<string, string> = {
  HK: 'Hong Kong',
  MO: 'Macao',
  PS: 'Palestine',
  US: 'United States',
  GB: 'United Kingdom',
};

let cachedLookup: {
  nameToIso: Map<string, string>;
  isoToName: Map<string, string>;
} | null = null;

function getRegionLookup() {
  if (cachedLookup) return cachedLookup;

  const nameToIso = new Map<string, string>(Object.entries(EXTRA_NAME_TO_ISO));
  const isoToName = new Map<string, string>();
  const validCodes = new Set<string>();

  let displayNames: Intl.DisplayNames | null = null;
  try {
    displayNames = new Intl.DisplayNames(['en'], { type: 'region' });
  } catch {
    displayNames = null;
  }

  for (const entry of countryJson as Array<{ code: string; name: string }>) {
    const iso = String(entry.code || '').toLowerCase();
    if (!iso || iso === 'xx') continue;
    validCodes.add(iso);

    const upper = iso.toUpperCase();
    const jsonName = String(entry.name || '').trim();
    const isTwoLetter = /^[A-Z]{2}$/.test(upper);
    let intlName: string | undefined;
    if (displayNames && isTwoLetter) {
      try {
        intlName = displayNames.of(upper);
      } catch {
        intlName = undefined;
      }
    }
    const preferredLabel =
      ISO_LABEL_OVERRIDES[upper] ??
      (intlName && intlName.toUpperCase() !== upper && intlName !== 'Unknown Region'
        ? intlName
        : jsonName);

    isoToName.set(iso, preferredLabel || jsonName);
    nameToIso.set(iso, iso);

    if (jsonName) {
      nameToIso.set(jsonName.toLowerCase(), iso);
    }
    if (intlName && intlName.toUpperCase() !== upper && intlName !== 'Unknown Region') {
      nameToIso.set(intlName.toLowerCase(), iso);
    }
    if (preferredLabel) {
      nameToIso.set(preferredLabel.toLowerCase(), iso);
    }
  }

  // Re-apply explicit overrides so preferred mappings stay authoritative
  for (const [k, v] of Object.entries(EXTRA_NAME_TO_ISO)) {
    if (validCodes.has(v)) {
      nameToIso.set(k, v);
    }
  }

  cachedLookup = { nameToIso, isoToName };
  return cachedLookup;
}

export function resolveCountryDisplay(country: string): { label: string; iso: string | null } {
  const trimmed = String(country || '').trim();
  if (!trimmed) return { label: '', iso: null };

  const { nameToIso, isoToName } = getRegionLookup();
  const normalized = trimmed.toLowerCase();

  if (normalized.length === 2) {
    const mappedIso = nameToIso.get(normalized) ?? normalized;
    const label = isoToName.get(mappedIso) ?? trimmed;
    return { label, iso: isoToName.has(mappedIso) ? mappedIso : null };
  }

  const iso = nameToIso.get(normalized) ?? null;
  const label = iso ? (isoToName.get(iso) ?? trimmed) : trimmed;
  return { label, iso };
}

export function CircularCountryFlag({
  country,
  size = 22,
}: {
  country: string;
  size?: number;
}) {
  const { label, iso } = resolveCountryDisplay(country);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [iso]);

  if (!iso || imgFailed) {
    return (
      <Box
        component="span"
        aria-label={label}
        sx={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: size,
          height: size,
          borderRadius: '50%',
          backgroundColor: 'var(--mui-palette-action-hover)',
          color: 'var(--mui-palette-text-secondary)',
          fontSize: Math.max(12, Math.round(size * 0.65)),
          flexShrink: 0,
        }}
      >
        <i className="ri-global-line" aria-hidden="true" />
      </Box>
    );
  }

  return (
    <Box
      component="img"
      src={`/images/flags/${iso}.svg`}
      alt={label}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      onError={() => setImgFailed(true)}
      sx={{
        width: size,
        height: size,
        borderRadius: '50%',
        objectFit: 'cover',
        display: 'inline-block',
        flexShrink: 0,
        boxShadow: '0 0 0 1px rgba(46, 38, 61, 0.14)',
      }}
    />
  );
}

export function PayPalIcon({ size = 22 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="PayPal"
      style={{ flexShrink: 0 }}
    >
      <rect width="24" height="24" rx="6" fill="#EEF4FF" />
      <path
        d="M16.92 6.84C16.55 5.42 15.17 4.5 13.38 4.5H8.52C8.08 4.5 7.7 4.82 7.63 5.25L5.72 17.34C5.67 17.66 5.91 17.95 6.24 17.95H9.18L9.92 13.26L9.9 13.4C9.97 12.97 10.34 12.65 10.78 12.65H12.61C15.83 12.65 18.35 11.34 19.08 7.56C19.1 7.45 19.12 7.34 19.13 7.24C19.03 7.09 18.14 6.95 16.92 6.84Z"
        fill="#003087"
      />
      <path
        d="M18.92 8.23C18.18 11.55 15.82 13.15 12.61 13.15H11.02L9.99 19.67C9.95 19.95 10.17 20.2 10.45 20.2H12.92C13.3 20.2 13.63 19.92 13.69 19.54L13.73 19.37L14.35 15.44L14.39 15.22C14.45 14.84 14.78 14.56 15.16 14.56H15.65C18.47 14.56 20.67 13.41 21.31 10.1C21.57 8.75 21.43 7.64 20.73 6.87C20.51 6.63 20.24 6.43 19.92 6.28C19.86 6.9 19.54 7.55 18.92 8.23Z"
        fill="#0070BA"
      />
    </svg>
  );
}

export function StripeIcon({ size = 22 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Stripe"
      style={{ flexShrink: 0 }}
    >
      <rect width="24" height="24" rx="6" fill="#635BFF" />
      <path
        d="M11.38 9.93C11.38 9.29 11.9 9.04 12.77 9.04C14.01 9.04 15.58 9.42 16.82 10.09V6.26C15.46 5.72 14.12 5.5 12.77 5.5C9.46 5.5 7.26 7.23 7.26 10.12C7.26 14.63 13.47 13.91 13.47 15.85C13.47 16.61 12.81 16.86 11.89 16.86C10.52 16.86 8.77 16.3 7.38 15.53V19.41C8.92 20.07 10.48 20.36 11.89 20.36C15.28 20.36 17.61 18.68 17.61 15.75C17.6 10.88 11.38 11.75 11.38 9.93Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}
