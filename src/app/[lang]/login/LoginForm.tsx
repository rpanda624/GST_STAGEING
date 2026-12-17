'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Alert,
  Box,
  Button,
  Card,
  Checkbox,
  CircularProgress,
  FormControlLabel,
  IconButton,
  InputAdornment,
  MenuItem,
  TextField,
  Typography,
} from '@mui/material';
import { useAuth } from '@/context/AuthContext';
import { useSettings } from '@/context/SettingsContext';
import { apiFetch } from '@/lib/api';
import { updateOrganizationBranding } from '@/lib/organizationBranding';

export interface OrganizationOption {
  id: number;
  name: string;
  short_name?: string;
  logo_url?: string | null;
}

type LoginMode = 'credentials' | 'otp' | 'forgot';
const organizationCacheKey = 'crgst.login.organizations';

function readCachedOrganizations(): OrganizationOption[] | null {
  try {
    const cachedRows: unknown = JSON.parse(sessionStorage.getItem(organizationCacheKey) || 'null');
    if (Array.isArray(cachedRows) && cachedRows.length > 0
      && cachedRows.every(row => Number.isInteger(row.id) && typeof row.name === 'string')) {
      return cachedRows;
    }
  } catch (cacheError) {
    console.warn('Could not read the cached organization list.', cacheError);
  }

  return null;
}

export default function LoginForm({ initialOrganizations }: { initialOrganizations: OrganizationOption[] }) {
  const router = useRouter();
  const { user, setAuthenticatedUser } = useAuth();
  const { settings } = useSettings();
  const [organizations, setOrganizations] = useState<OrganizationOption[]>(initialOrganizations);
  const [organizationId, setOrganizationId] = useState(initialOrganizations[0] ? String(initialOrganizations[0].id) : '');
  const selectedOrganization = organizations.find(organization => String(organization.id) === organizationId);
  const [zid, setZid] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [code, setCode] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [emailHint, setEmailHint] = useState('');
  const [challengeReady, setChallengeReady] = useState(false);
  const [mode, setMode] = useState<LoginMode>('credentials');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [setupCheckComplete, setSetupCheckComplete] = useState(initialOrganizations.length > 0);
  const [organizationLoadError, setOrganizationLoadError] = useState(false);
  const [organizationLoadAttempt, setOrganizationLoadAttempt] = useState(0);

  useEffect(() => {
    if (user) {
      router.replace('/payment-details');
    }
  }, [router, user]);

  useEffect(() => {
    const pageTitle = mode === 'otp' ? 'Verify it’s you' : mode === 'forgot' ? 'Forgot password' : 'Sign in';
    updateOrganizationBranding(selectedOrganization, pageTitle);
  }, [mode, selectedOrganization]);

  useEffect(() => {
    if (user) return;
    let active = true;
    let hasCachedOrganizations = initialOrganizations.length > 0;
    const controller = new AbortController();

    if (initialOrganizations.length > 0) {
      try {
        sessionStorage.setItem(organizationCacheKey, JSON.stringify(initialOrganizations));
      } catch (cacheError) {
        console.warn('Could not cache the organization list.', cacheError);
      }

      return () => {
        active = false;
        controller.abort();
      };
    }

    const cachedRows = readCachedOrganizations();
    if (cachedRows) {
      hasCachedOrganizations = true;
      setOrganizations(cachedRows);
      setOrganizationId(currentId => currentId || String(cachedRows[0].id));
      setSetupCheckComplete(true);
    }

    const loadOrganizations = async () => {
      const response = await apiFetch('/api/auth/organizations', { signal: controller.signal });
      if (!response.ok) {
        throw new Error('Could not load organizations. Check that the backend is running.');
      }

      const body = await response.json();
      if (!Array.isArray(body.data)) {
        throw new Error('The organization list could not be loaded. Please try again.');
      }

      const rows = body.data as OrganizationOption[];
      if (rows.length === 0) {
        const setupResponse = await apiFetch('/api/auth/setup-status', { signal: controller.signal });
        if (!setupResponse.ok) {
          throw new Error('Could not check the initial setup status. Please try again.');
        }
        const setupBody = await setupResponse.json();
        if (setupBody.needsSetup) {
          router.replace('/setup');
        }
      }

      if (!active) return;
      setOrganizations(rows);
      setOrganizationId(currentId => rows.some(row => String(row.id) === currentId)
        ? currentId
        : rows[0] ? String(rows[0].id) : '');
      try {
        sessionStorage.setItem(organizationCacheKey, JSON.stringify(rows));
      } catch (cacheError) {
        console.warn('Could not cache the organization list.', cacheError);
      }
      setError('');
      setNotice('');
      setOrganizationLoadError(false);
      setSetupCheckComplete(true);
    };

    void loadOrganizations().catch(requestError => {
      if (!active) return;
      if (hasCachedOrganizations) {
        setNotice('Using the saved organization list because it could not be refreshed.');
        setSetupCheckComplete(true);
        return;
      }

      setError(requestError instanceof TypeError
        ? 'Could not load organizations. Check that the backend is running.'
        : requestError instanceof Error
          ? requestError.message
          : 'Could not load organizations. Check that the backend is running.');
      setOrganizationLoadError(true);
      setSetupCheckComplete(true);
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, [initialOrganizations, organizationLoadAttempt, router, user]);

  const retryOrganizationLoad = () => {
    setError('');
    setOrganizationLoadError(false);
    setSetupCheckComplete(false);
    setOrganizationLoadAttempt(attempt => attempt + 1);
  };

  const submitCredentials = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setChallengeId('');
    setEmailHint('');
    setCode('');
    setChallengeReady(false);
    setMode('otp');
    setLoading(true);
    try {
      const response = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ organizationId: Number(organizationId), zid, password, remember: rememberMe }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || 'Could not start sign-in.');

      setChallengeId(body.challengeId);
      setEmailHint(body.emailHint);
      setChallengeReady(true);
    } catch (requestError) {
      setMode('credentials');
      setError(requestError instanceof Error ? requestError.message : 'Could not start sign-in.');
    } finally {
      setLoading(false);
    }
  };

  const submitOtp = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const response = await apiFetch('/api/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ challengeId, code }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || 'Could not verify the code.');

      setAuthenticatedUser(body.user);
      router.replace('/payment-details');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not verify the code.');
    } finally {
      setLoading(false);
    }
  };

  const resendOtp = async () => {
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const response = await apiFetch('/api/auth/resend-otp', {
        method: 'POST',
        body: JSON.stringify({ challengeId }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || 'Could not resend the code.');
      setNotice(body.message);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not resend the code.');
    } finally {
      setLoading(false);
    }
  };

  const requestPasswordReset = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const response = await apiFetch('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ organizationId: Number(organizationId), zid }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || 'Could not request password recovery.');
      setNotice(body.message);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not request password recovery.');
    } finally {
      setLoading(false);
    }
  };

  const isDark = settings.mode === 'dark';
  const primaryPurple = '#5f22d9';
  const primaryPurpleHover = '#501ab8';
  const labelColor = isDark ? 'text.primary' : '#1b1730';
  const mutedColor = isDark ? 'text.secondary' : '#656078';
  const iconColor = isDark ? 'var(--mui-palette-text-secondary)' : '#6b6680';
  const fieldSx = {
    '& .MuiOutlinedInput-root': {
      minHeight: 46,
      height: 46,
      borderRadius: '10px',
      backgroundColor: 'background.paper',
      fontSize: 15,
      color: isDark ? 'var(--mui-palette-text-primary)' : '#1b1730',
      '& .MuiInputAdornment-positionStart': {
        marginRight: '10px',
      },
    },
    '& .MuiOutlinedInput-input': {
      paddingBlock: '11px',
      '&::placeholder': {
        color: isDark ? 'var(--mui-palette-text-secondary)' : '#8a859c',
        opacity: 1,
      },
    },
    '& .MuiSelect-select': {
      display: 'flex',
      alignItems: 'center',
      paddingBlock: '11px',
      paddingLeft: '14px',
    },
    '& .MuiOutlinedInput-notchedOutline': {
      borderColor: isDark ? 'var(--mui-palette-divider)' : '#dad6e6',
    },
    '&:hover .MuiOutlinedInput-notchedOutline': {
      borderColor: isDark ? 'var(--mui-palette-text-secondary)' : '#bdb6d1',
    },
    '& .Mui-focused .MuiOutlinedInput-notchedOutline': {
      borderColor: primaryPurple,
      borderWidth: 1.5,
    },
    '& .MuiInputBase-input:-webkit-autofill, & .MuiInputBase-input:-webkit-autofill:hover, & .MuiInputBase-input:-webkit-autofill:focus, & .MuiInputBase-input:-webkit-autofill:active, & .MuiInputBase-input:autofill': {
      WebkitBoxShadow: '0 0 0 1000px var(--mui-palette-background-paper) inset',
      boxShadow: '0 0 0 1000px var(--mui-palette-background-paper) inset',
      WebkitTextFillColor: 'var(--mui-palette-text-primary)',
      caretColor: 'var(--mui-palette-text-primary)',
      borderRadius: 'inherit',
    },
  };

  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        p: { xs: 2, sm: 3 },
        background: isDark
          ? 'var(--mui-palette-background-default)'
          : '#f5f2fb',
      }}
    >
      <Card
        elevation={0}
        sx={{
          width: 'min(440px, 100%)',
          borderRadius: '22px',
          boxShadow: isDark
            ? '0 22px 60px rgba(0, 0, 0, .35)'
            : '0 22px 60px rgba(46, 38, 76, .08)',
          backgroundColor: 'background.paper',
        }}
      >
        <Box
          sx={{
            p: { xs: 3.5, sm: '40px 42px' },
          }}
        >
          <Box
            key={`${mode}-${mode === 'otp' ? challengeReady ? 'ready' : 'sending' : 'active'}`}
            sx={{
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              animation: 'login-step-enter 240ms ease-out',
              '@keyframes login-step-enter': {
                from: { opacity: 0, transform: 'translateY(8px)' },
                to: { opacity: 1, transform: 'translateY(0)' },
              },
            }}
          >
            <Box
              sx={{
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                gap: '12px',
                mb: '22px',
              }}
            >
              <Box
                component="img"
                src={selectedOrganization?.logo_url || '/images/logo.png'}
                alt={`${selectedOrganization?.name || 'CRGST'} logo`}
                onError={(event: React.SyntheticEvent<HTMLImageElement>) => {
                  const img = event.currentTarget;
                  if (new URL(img.src, window.location.origin).pathname !== '/images/logo.png') {
                    img.src = '/images/logo.png';
                  }
                }}
                sx={{ width: 52, height: 44, objectFit: 'contain' }}
              />
              <Typography
                sx={{
                  fontSize: 30,
                  fontWeight: 700,
                  lineHeight: 1,
                  letterSpacing: '-0.02em',
                  color: isDark ? 'text.primary' : '#18142e',
                }}
              >
                {selectedOrganization?.short_name || 'CRGST'}
              </Typography>
            </Box>

            <Box
              sx={{
                position: 'relative',
                width: '100%',
                height: '1px',
                backgroundColor: isDark ? 'divider' : '#e5e2ef',
                mb: '18px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Box
                sx={{
                  width: 60,
                  height: 3.5,
                  borderRadius: '999px',
                  backgroundColor: primaryPurple,
                }}
              />
            </Box>

            {mode !== 'credentials' && (
              <Typography
                align="center"
                sx={{
                  fontSize: 22,
                  lineHeight: 1.3,
                  fontWeight: 700,
                  color: labelColor,
                  mb: '6px',
                }}
              >
                {mode === 'otp' ? 'Verify it’s you' : 'Forgot password?'}
              </Typography>
            )}

            {(mode !== 'otp' || challengeReady) && (
              <Typography
                align="center"
                sx={{
                  fontSize: 16.5,
                  color: mutedColor,
                  mb: '26px',
                  lineHeight: 1.45,
                }}
              >
                {mode === 'credentials'
                  ? 'Sign in to your account'
                  : mode === 'otp'
                    ? `Enter the four-digit code sent to ${emailHint}.`
                    : 'We’ll send a reset link to the email registered to your account.'}
              </Typography>
            )}

            {error && !organizationLoadError && <Alert severity="error" sx={{ mb: 2, fontSize: 14.5 }}>{error}</Alert>}
            {notice && <Alert severity="info" sx={{ mb: 2, fontSize: 14.5 }}>{notice}</Alert>}

            {!setupCheckComplete ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}><CircularProgress size={26} /></Box>
            ) : organizationLoadError ? (
              <Box sx={{ display: 'grid', gap: 2 }}>
                <Alert severity="error" sx={{ fontSize: 14.5 }}>{error}</Alert>
                <Button
                  variant="contained"
                  onClick={retryOrganizationLoad}
                  sx={{ minHeight: 48, borderRadius: '10px', backgroundColor: primaryPurple, fontSize: 16, fontWeight: 600, textTransform: 'none', '&:hover': { backgroundColor: primaryPurpleHover } }}
                >
                  Retry
                </Button>
              </Box>
            ) : mode === 'otp' && !challengeReady ? (
              <Box
                role="status"
                sx={{
                  minHeight: 48,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 1.5,
                  color: mutedColor,
                  fontSize: 15,
                }}
              >
                <CircularProgress size={22} />
                <Typography sx={{ fontSize: 15 }}>Sending verification code…</Typography>
              </Box>
            ) : mode === 'otp' ? (
              <Box
                component="form"
                onSubmit={submitOtp}
                sx={{
                  display: 'grid',
                  gap: '18px',
                }}
              >
                <Box>
                  <Typography component="label" htmlFor="otp-code" sx={{ display: 'block', mb: '6px', fontSize: 14, fontWeight: 600, color: labelColor }}>
                    Verification code
                  </Typography>
                  <TextField
                    id="otp-code"
                    fullWidth
                    size="small"
                    placeholder="Enter your 4-digit code"
                    value={code}
                    onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 4))}
                    autoComplete="one-time-code"
                    inputProps={{ inputMode: 'numeric', maxLength: 4, pattern: '[0-9]{4}' }}
                    sx={fieldSx}
                    autoFocus
                    required
                  />
                </Box>
                <Button
                  type="submit"
                  variant="contained"
                  size="large"
                  disabled={loading || code.length !== 4}
                  sx={{
                    minHeight: 48,
                    mt: '4px',
                    borderRadius: '10px',
                    backgroundColor: primaryPurple,
                    textTransform: 'none',
                    fontWeight: 600,
                    fontSize: 16,
                    boxShadow: '0 8px 20px rgba(95, 34, 217, .22)',
                    '&:hover': { backgroundColor: primaryPurpleHover },
                  }}
                >
                  {loading ? <CircularProgress size={22} color="inherit" /> : 'Verify and sign in'}
                </Button>
                <Button variant="text" onClick={() => void resendOtp()} disabled={loading} sx={{ textTransform: 'none', color: primaryPurple }}>
                  Resend code
                </Button>
                <Button variant="text" color="inherit" onClick={() => { setMode('credentials'); setChallengeReady(false); setError(''); setNotice(''); }} sx={{ textTransform: 'none' }}>
                  Back to sign in
                </Button>
              </Box>
            ) : (
              <Box
                component="form"
                onSubmit={mode === 'forgot' ? requestPasswordReset : submitCredentials}
                sx={{
                  display: 'grid',
                  gap: '18px',
                }}
              >
                <Box>
                  <Typography component="label" htmlFor="organization-id" sx={{ display: 'block', mb: '6px', fontSize: 14, fontWeight: 600, color: labelColor }}>
                    Organization
                  </Typography>
                  <TextField
                    id="organization-id"
                    select
                    fullWidth
                    size="small"
                    value={organizationId}
                    onChange={event => setOrganizationId(event.target.value)}
                    disabled={organizations.length === 0}
                    inputProps={{ 'aria-label': 'Organization' }}
                    sx={fieldSx}
                    required
                  >
                    {organizations.map(organization => (
                      <MenuItem key={organization.id} value={String(organization.id)}>{organization.name}</MenuItem>
                    ))}
                  </TextField>
                </Box>
                {organizations.length === 0 && (
                  <Alert severity="warning">No organizations are available. Complete first-time setup to create the initial Admin account.</Alert>
                )}
                <Box>
                  <Typography component="label" htmlFor="login-zid" sx={{ display: 'block', mb: '6px', fontSize: 14, fontWeight: 600, color: labelColor }}>
                    Email or Username
                  </Typography>
                  <TextField
                    id="login-zid"
                    fullWidth
                    size="small"
                    placeholder="you@example.com"
                    value={zid}
                    onChange={event => setZid(event.target.value)}
                    autoComplete="username"
                    sx={fieldSx}
                    required
                    slotProps={{
                      input: {
                        startAdornment: (
                          <InputAdornment position="start" sx={{ mr: '10px', color: iconColor }}>
                            <i className="ri-user-line" style={{ fontSize: 18 }} />
                          </InputAdornment>
                        ),
                      },
                    }}
                  />
                </Box>
                {mode === 'credentials' && (
                  <Box>
                    <Typography component="label" htmlFor="login-password" sx={{ display: 'block', mb: '6px', fontSize: 14, fontWeight: 600, color: labelColor }}>
                      Password
                    </Typography>
                    <TextField
                      id="login-password"
                      fullWidth
                      size="small"
                      placeholder="Enter your password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={event => setPassword(event.target.value)}
                      autoComplete="current-password"
                      sx={fieldSx}
                      required
                      slotProps={{
                        input: {
                          startAdornment: (
                            <InputAdornment position="start" sx={{ mr: '10px', color: iconColor }}>
                              <i className="ri-lock-line" style={{ fontSize: 18 }} />
                            </InputAdornment>
                          ),
                          endAdornment: (
                            <InputAdornment position="end">
                              <IconButton
                                size="small"
                                onClick={() => setShowPassword(value => !value)}
                                edge="end"
                                aria-label="Toggle password visibility"
                                sx={{ color: isDark ? 'var(--mui-palette-text-primary)' : '#2b2640' }}
                              >
                                <i className={showPassword ? 'ri-eye-off-line' : 'ri-eye-line'} style={{ fontSize: 18 }} />
                              </IconButton>
                            </InputAdornment>
                          ),
                        },
                      }}
                    />
                  </Box>
                )}
                {mode === 'credentials' && (
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mt: '-2px', mb: '4px' }}>
                    <FormControlLabel
                      control={
                        <Checkbox
                          size="small"
                          checked={rememberMe}
                          onChange={event => setRememberMe(event.target.checked)}
                          icon={
                            <Box
                              component="span"
                              sx={{
                                width: 17,
                                height: 17,
                                borderRadius: '4px',
                                border: isDark ? '1.5px solid var(--mui-palette-text-secondary)' : '1.5px solid #8a859e',
                                display: 'inline-block',
                              }}
                            />
                          }
                          sx={{
                            p: 0,
                            mr: '9px',
                            color: primaryPurple,
                            '&.Mui-checked': { color: primaryPurple },
                            '& .MuiSvgIcon-root': { fontSize: 20 },
                          }}
                        />
                      }
                      label={<Typography sx={{ fontSize: 14.5, color: labelColor }}>Remember me</Typography>}
                      sx={{ ml: 0, mr: 0 }}
                    />
                    <Button
                      size="small"
                      onClick={() => { setMode('forgot'); setError(''); setNotice(''); }}
                      sx={{
                        p: 0,
                        minWidth: 'auto',
                        textTransform: 'none',
                        fontSize: 14.5,
                        fontWeight: 500,
                        color: primaryPurple,
                        '&:hover': { backgroundColor: 'transparent', textDecoration: 'underline' },
                      }}
                    >
                      Forgot password?
                    </Button>
                  </Box>
                )}
                <Button
                  type="submit"
                  variant="contained"
                  size="large"
                  disabled={loading || !organizationId || !zid || (mode === 'credentials' && !password)}
                  sx={{
                    minHeight: 48,
                    mt: 0,
                    borderRadius: '10px',
                    backgroundColor: primaryPurple,
                    textTransform: 'none',
                    fontWeight: 600,
                    fontSize: 16,
                    boxShadow: '0 8px 20px rgba(95, 34, 217, .22)',
                    '&:hover': { backgroundColor: primaryPurpleHover, boxShadow: '0 10px 24px rgba(95, 34, 217, .28)' },
                    '&.Mui-disabled': { backgroundColor: primaryPurple, color: '#fff', opacity: 1, boxShadow: '0 8px 20px rgba(95, 34, 217, .22)' },
                  }}
                >
                  {loading ? <CircularProgress size={22} color="inherit" /> : mode === 'forgot' ? 'Send reset link' : 'Login'}
                </Button>
                {mode === 'forgot' && (
                  <Button variant="text" color="inherit" onClick={() => { setMode('credentials'); setError(''); setNotice(''); }} sx={{ textTransform: 'none' }}>
                    Back to sign in
                  </Button>
                )}
              </Box>
            )}
          </Box>
        </Box>
      </Card>
    </Box>
  );
}
