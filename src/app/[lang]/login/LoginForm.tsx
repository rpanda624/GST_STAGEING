'use client';

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Alert,
  Box,
  Button,
  Card,
  Checkbox,
  CircularProgress,
  Collapse,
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
  const [otpSecondsRemaining, setOtpSecondsRemaining] = useState(120);
  const [mode, setMode] = useState<LoginMode>('credentials');
  const [secondaryMode, setSecondaryMode] = useState<'forgot' | 'otp'>('forgot');
  const [trackHeight, setTrackHeight] = useState<number | null>(null);
  const credentialsPanelRef = useRef<HTMLDivElement>(null);
  const secondaryPanelRef = useRef<HTMLDivElement>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [setupCheckComplete, setSetupCheckComplete] = useState(initialOrganizations.length > 0);
  const [organizationLoadError, setOrganizationLoadError] = useState(false);
  const [organizationLoadAttempt, setOrganizationLoadAttempt] = useState(0);

  useEffect(() => {
    router.prefetch('/payment-details');
  }, [router]);

  useEffect(() => {
    if (user) {
      setRedirecting(true);
      router.replace('/payment-details');
    }
  }, [router, user]);

  useEffect(() => {
    if (mode !== 'otp' || !challengeReady || otpSecondsRemaining <= 0) return;
    const timer = setTimeout(() => {
      setOtpSecondsRemaining(seconds => Math.max(0, seconds - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [challengeReady, mode, otpSecondsRemaining]);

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

  useLayoutEffect(() => {
    const activePanel = mode === 'credentials'
      ? credentialsPanelRef.current
      : secondaryPanelRef.current;
    if (!activePanel) return;

    const updateHeight = () => {
      const nextHeight = activePanel.offsetHeight;
      if (nextHeight > 0) {
        setTrackHeight(nextHeight);
      }
    };

    updateHeight();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateHeight);
    observer.observe(activePanel);
    return () => observer.disconnect();
  }, [mode, secondaryMode, setupCheckComplete, organizationLoadError, organizations.length]);

  const openSecondaryMode = (nextMode: 'forgot' | 'otp') => {
    setError('');
    setNotice('');
    setSecondaryMode(nextMode);
    setMode(nextMode);
  };

  const backToCredentials = () => {
    setError('');
    setNotice('');
    setMode('credentials');
  };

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
      setCode('');
      setOtpSecondsRemaining(body.expiresInSeconds ?? 120);
      setChallengeReady(true);
      openSecondaryMode('otp');
    } catch (requestError) {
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
    let verified = false;
    try {
      const response = await apiFetch('/api/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ challengeId, code }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || 'Could not verify the code.');

      verified = true;
      setRedirecting(true);
      setAuthenticatedUser(body.user);
      router.replace('/payment-details');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not verify the code.');
    } finally {
      if (!verified) {
        setLoading(false);
      }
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
      setOtpSecondsRemaining(body.expiresInSeconds ?? 120);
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
  const buttonGradient = 'linear-gradient(90deg, #7438ef 0%, #5c22d6 100%)';
  const buttonGradientHover = 'linear-gradient(90deg, #672ce4 0%, #4f1ac2 100%)';
  const labelColor = isDark ? 'text.primary' : '#1d1a31';
  const mutedColor = isDark ? 'text.secondary' : '#6c6880';
  const iconColor = isDark ? 'var(--mui-palette-text-secondary)' : '#646078';
  const fieldSx = {
    '& .MuiOutlinedInput-root': {
      minHeight: 44,
      height: 44,
      borderRadius: '10px',
      backgroundColor: 'background.paper',
      fontSize: 14.5,
      color: isDark ? 'var(--mui-palette-text-primary)' : '#1d1a31',
      '& .MuiInputAdornment-positionStart': {
        marginRight: '10px',
      },
    },
    '& .MuiOutlinedInput-input': {
      paddingBlock: '10px',
      '&::placeholder': {
        color: isDark ? 'var(--mui-palette-text-secondary)' : '#8c879e',
        opacity: 1,
      },
    },
    '& .MuiSelect-select': {
      display: 'flex',
      alignItems: 'center',
      paddingBlock: '10px',
      paddingLeft: '14px',
    },
    '& .MuiOutlinedInput-notchedOutline': {
      borderColor: isDark ? 'var(--mui-palette-divider)' : '#dcd8e8',
    },
    '&:hover .MuiOutlinedInput-notchedOutline': {
      borderColor: isDark ? 'var(--mui-palette-text-secondary)' : '#c0bad4',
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
        position: 'relative',
        overflow: 'hidden',
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        p: { xs: 2, sm: 3 },
        background: isDark
          ? 'linear-gradient(135deg, #1b1828 0%, #241e38 100%)'
          : 'linear-gradient(135deg, #f9f8ff 0%, #efecfe 52%, #e7e2fd 100%)',
      }}
    >
      <Box
        sx={{
          position: 'relative',
          zIndex: 1,
          width: 'min(432px, 100%)',
        }}
      >
        <Box
          sx={{
            position: { xs: 'fixed', sm: 'absolute' },
            top: { xs: 14, sm: 'auto' },
            bottom: { xs: 'auto', sm: 'calc(100% + 14px)' },
            left: { xs: 16, sm: 0 },
            right: { xs: 16, sm: 0 },
            zIndex: 2,
            pointerEvents: (error && !organizationLoadError) || notice ? 'auto' : 'none',
          }}
        >
          <Collapse in={Boolean(error && !organizationLoadError)} timeout={200} unmountOnExit>
            <Alert
              severity="error"
              onClose={() => setError('')}
              sx={{
                fontSize: 14,
                borderRadius: '14px',
                boxShadow: '0 12px 32px rgba(46, 38, 76, 0.14)',
              }}
            >
              {error}
            </Alert>
          </Collapse>
          <Collapse in={Boolean(notice)} timeout={200} unmountOnExit>
            <Alert
              severity="info"
              onClose={() => setNotice('')}
              sx={{
                mt: error && !organizationLoadError ? 1 : 0,
                fontSize: 14,
                borderRadius: '14px',
                boxShadow: '0 12px 32px rgba(46, 38, 76, 0.14)',
              }}
            >
              {notice}
            </Alert>
          </Collapse>
        </Box>

        <Card
          elevation={0}
          sx={{
            width: '100%',
            borderRadius: '22px',
            overflow: 'hidden',
            boxShadow: isDark
              ? '0 24px 64px rgba(0, 0, 0, .42)'
              : '0 24px 64px rgba(46, 38, 76, .10)',
            backgroundColor: 'background.paper',
          }}
        >
          <Box sx={{ p: { xs: 3.5, sm: '40px' } }}>
            <Box
              sx={{
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                mb: '18px',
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
                sx={{ width: 72, height: 54, objectFit: 'contain' }}
              />
            </Box>

            {!setupCheckComplete ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}><CircularProgress size={26} /></Box>
            ) : organizationLoadError ? (
              <Box sx={{ display: 'grid', gap: 2 }}>
                <Typography
                  align="center"
                  sx={{
                    fontSize: 26,
                    lineHeight: 1.25,
                    fontWeight: 700,
                    letterSpacing: '-0.015em',
                    color: labelColor,
                    mb: '4px',
                  }}
                >
                  {`Welcome to ${selectedOrganization?.short_name || 'CRGST'}`}
                </Typography>
                <Alert severity="error" sx={{ fontSize: 14 }}>{error}</Alert>
                <Button
                  variant="contained"
                  onClick={retryOrganizationLoad}
                  sx={{
                    minHeight: 46,
                    borderRadius: '10px',
                    background: buttonGradient,
                    color: '#fff',
                    fontSize: 16,
                    fontWeight: 600,
                    textTransform: 'none',
                    '&:hover': { background: buttonGradientHover },
                  }}
                >
                  Retry
                </Button>
              </Box>
            ) : (
              <Box
                sx={{
                  overflow: 'hidden',
                  width: '100%',
                  height: trackHeight !== null ? `${trackHeight}px` : 'auto',
                  transition: trackHeight !== null ? 'height 360ms cubic-bezier(0.22, 1, 0.36, 1)' : undefined,
                }}
              >
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    width: '200%',
                    transform: mode === 'credentials' ? 'translateX(0%)' : 'translateX(-50%)',
                    transition: 'transform 360ms cubic-bezier(0.22, 1, 0.36, 1)',
                    willChange: 'transform',
                  }}
                >
                  <Box
                    ref={credentialsPanelRef}
                    aria-hidden={mode !== 'credentials'}
                    sx={{
                      width: '50%',
                      flexShrink: 0,
                      px: '2px',
                      pointerEvents: mode === 'credentials' ? 'auto' : 'none',
                      opacity: mode === 'credentials' ? 1 : 0.15,
                      transition: 'opacity 280ms ease',
                    }}
                  >
                    <Typography
                      align="center"
                      sx={{
                        fontSize: 26,
                        lineHeight: 1.25,
                        fontWeight: 700,
                        letterSpacing: '-0.015em',
                        color: labelColor,
                        mb: '8px',
                      }}
                    >
                      {`Welcome to ${selectedOrganization?.short_name || 'CRGST'}`}
                    </Typography>
                    <Typography
                      align="center"
                      sx={{
                        fontSize: 14.5,
                        color: mutedColor,
                        maxWidth: 310,
                        mx: 'auto',
                        mb: '26px',
                        lineHeight: 1.5,
                      }}
                    >
                      Please sign in to your account and start the adventure.
                    </Typography>

                    <Box
                      component="form"
                      onSubmit={submitCredentials}
                      sx={{
                        display: 'grid',
                        gap: '16px',
                      }}
                    >
                      <Box>
                        <Typography component="label" htmlFor="organization-id" sx={{ display: 'block', mb: '6px', fontSize: 13.5, fontWeight: 600, color: labelColor }}>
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
                        <Typography component="label" htmlFor="login-zid" sx={{ display: 'block', mb: '6px', fontSize: 13.5, fontWeight: 600, color: labelColor }}>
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
                                  <i className="ri-user-line" style={{ fontSize: 17 }} />
                                </InputAdornment>
                              ),
                            },
                          }}
                        />
                      </Box>
                      <Box>
                        <Typography component="label" htmlFor="login-password" sx={{ display: 'block', mb: '6px', fontSize: 13.5, fontWeight: 600, color: labelColor }}>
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
                                  <i className="ri-lock-line" style={{ fontSize: 17 }} />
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
                      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mt: '2px', mb: '6px' }}>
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
                                    width: 16,
                                    height: 16,
                                    borderRadius: '4px',
                                    border: isDark ? '1.5px solid var(--mui-palette-text-secondary)' : '1.5px solid #9691a8',
                                    display: 'inline-block',
                                  }}
                                />
                              }
                              sx={{
                                p: 0,
                                mr: '8px',
                                color: primaryPurple,
                                '&.Mui-checked': { color: primaryPurple },
                                '& .MuiSvgIcon-root': { fontSize: 19 },
                              }}
                            />
                          }
                          label={<Typography sx={{ fontSize: 14, color: labelColor }}>Remember me</Typography>}
                          sx={{ ml: 0, mr: 0 }}
                        />
                        <Button
                          size="small"
                          onClick={() => openSecondaryMode('forgot')}
                          sx={{
                            p: 0,
                            minWidth: 'auto',
                            textTransform: 'none',
                            fontSize: 14,
                            fontWeight: 500,
                            color: primaryPurple,
                            '&:hover': { backgroundColor: 'transparent', textDecoration: 'underline' },
                          }}
                        >
                          Forgot password?
                        </Button>
                      </Box>
                      <Button
                        type="submit"
                        variant="contained"
                        size="large"
                        disabled={loading || !organizationId || !zid || !password}
                        sx={{
                          minHeight: 46,
                          mt: 0,
                          borderRadius: '10px',
                          background: buttonGradient,
                          textTransform: 'none',
                          fontWeight: 600,
                          fontSize: 16,
                          boxShadow: '0 10px 22px rgba(95, 34, 217, .28)',
                          '&:hover': { background: buttonGradientHover, boxShadow: '0 12px 26px rgba(95, 34, 217, .34)' },
                          '&.Mui-disabled': { background: buttonGradient, color: '#fff', opacity: 1, boxShadow: '0 10px 22px rgba(95, 34, 217, .28)' },
                        }}
                      >
                        {loading ? <CircularProgress size={22} color="inherit" /> : 'Login'}
                      </Button>
                    </Box>
                  </Box>

                  <Box
                    ref={secondaryPanelRef}
                    aria-hidden={mode === 'credentials'}
                    sx={{
                      width: '50%',
                      flexShrink: 0,
                      px: '2px',
                      pointerEvents: mode !== 'credentials' ? 'auto' : 'none',
                      opacity: mode !== 'credentials' ? 1 : 0.15,
                      transition: 'opacity 280ms ease',
                    }}
                  >
                    <Typography
                      align="center"
                      sx={{
                        fontSize: 26,
                        lineHeight: 1.25,
                        fontWeight: 700,
                        letterSpacing: '-0.015em',
                        color: labelColor,
                        mb: '8px',
                      }}
                    >
                      {secondaryMode === 'otp' ? 'Verify it’s you' : 'Forgot password?'}
                    </Typography>
                    <Typography
                      align="center"
                      sx={{
                        fontSize: 14.5,
                        color: mutedColor,
                        maxWidth: 310,
                        mx: 'auto',
                        mb: '26px',
                        lineHeight: 1.5,
                      }}
                    >
                      {secondaryMode === 'otp'
                        ? `Enter the four-digit code sent to ${emailHint}.`
                        : 'We’ll send a reset link to the email registered to your account.'}
                    </Typography>

                    {secondaryMode === 'otp' ? (
                      <Box
                        component="form"
                        onSubmit={submitOtp}
                        sx={{
                          display: 'grid',
                          gap: '16px',
                        }}
                      >
                        <Box>
                          <Typography component="label" htmlFor="otp-code" sx={{ display: 'block', mb: '6px', fontSize: 13.5, fontWeight: 600, color: labelColor }}>
                            Verification code
                          </Typography>
                          <TextField
                            id="otp-code"
                            fullWidth
                            size="small"
                            placeholder="Enter your 4-digit code"
                            value={code}
                            onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 4))}
                            disabled={loading || redirecting}
                            autoComplete="one-time-code"
                            inputProps={{ inputMode: 'numeric', maxLength: 4, pattern: '[0-9]{4}' }}
                            sx={fieldSx}
                            required
                          />
                          <Typography
                            role="timer"
                            aria-live="polite"
                            sx={{
                              mt: '6px',
                              fontSize: 12.5,
                              fontWeight: 700,
                              color: otpSecondsRemaining > 0 ? '#e5484d' : '#d32f2f',
                              textAlign: 'right',
                            }}
                          >
                            {otpSecondsRemaining > 0
                              ? `Code expires in ${Math.floor(otpSecondsRemaining / 60)}:${String(otpSecondsRemaining % 60).padStart(2, '0')}`
                              : 'Code expired — request a new one'}
                          </Typography>
                        </Box>
                        <Button
                          type="submit"
                          variant="contained"
                          size="large"
                          disabled={loading || redirecting || code.length !== 4 || otpSecondsRemaining <= 0}
                          sx={{
                            minHeight: 46,
                            mt: '4px',
                            borderRadius: '10px',
                            background: buttonGradient,
                            color: '#fff',
                            textTransform: 'none',
                            fontWeight: 600,
                            fontSize: 16,
                            boxShadow: '0 10px 22px rgba(95, 34, 217, .26)',
                            '&:hover': { background: buttonGradientHover },
                            '&.Mui-disabled': {
                              background: buttonGradient,
                              color: '#fff',
                              opacity: 1,
                              boxShadow: '0 10px 22px rgba(95, 34, 217, .26)',
                            },
                          }}
                        >
                          {loading || redirecting ? (
                            <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>
                              <CircularProgress size={18} color="inherit" />
                              <span>{redirecting ? 'Loading dashboard...' : 'Verifying...'}</span>
                            </Box>
                          ) : (
                            'Verify and sign in'
                          )}
                        </Button>
                        <Button variant="text" onClick={() => void resendOtp()} disabled={loading || redirecting} sx={{ textTransform: 'none', color: primaryPurple }}>
                          Resend code
                        </Button>
                        <Button
                          variant="text"
                          color="inherit"
                          disabled={loading || redirecting}
                          onClick={() => {
                            setChallengeReady(false);
                            setOtpSecondsRemaining(120);
                            backToCredentials();
                          }}
                          sx={{ textTransform: 'none' }}
                        >
                          Back to sign in
                        </Button>
                      </Box>
                    ) : (
                      <Box
                        component="form"
                        onSubmit={requestPasswordReset}
                        sx={{
                          display: 'grid',
                          gap: '16px',
                        }}
                      >
                        <Box>
                          <Typography component="label" htmlFor="forgot-organization-id" sx={{ display: 'block', mb: '6px', fontSize: 13.5, fontWeight: 600, color: labelColor }}>
                            Organization
                          </Typography>
                          <TextField
                            id="forgot-organization-id"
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
                        <Box>
                          <Typography component="label" htmlFor="forgot-zid" sx={{ display: 'block', mb: '6px', fontSize: 13.5, fontWeight: 600, color: labelColor }}>
                            Email or Username
                          </Typography>
                          <TextField
                            id="forgot-zid"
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
                                    <i className="ri-user-line" style={{ fontSize: 17 }} />
                                  </InputAdornment>
                                ),
                              },
                            }}
                          />
                        </Box>
                        <Button
                          type="submit"
                          variant="contained"
                          size="large"
                          disabled={loading || !organizationId || !zid}
                          sx={{
                            minHeight: 46,
                            mt: 0,
                            borderRadius: '10px',
                            background: buttonGradient,
                            textTransform: 'none',
                            fontWeight: 600,
                            fontSize: 16,
                            boxShadow: '0 10px 22px rgba(95, 34, 217, .28)',
                            '&:hover': { background: buttonGradientHover, boxShadow: '0 12px 26px rgba(95, 34, 217, .34)' },
                            '&.Mui-disabled': { background: buttonGradient, color: '#fff', opacity: 1, boxShadow: '0 10px 22px rgba(95, 34, 217, .28)' },
                          }}
                        >
                          {loading ? <CircularProgress size={22} color="inherit" /> : 'Send reset link'}
                        </Button>
                        <Button variant="text" color="inherit" onClick={backToCredentials} sx={{ textTransform: 'none' }}>
                          Back to sign in
                        </Button>
                      </Box>
                    )}
                  </Box>
                </Box>
              </Box>
            )}
          </Box>
        </Card>
      </Box>
    </Box>
  );
}
