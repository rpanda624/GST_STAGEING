'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Alert, Box, Button, Card, CircularProgress, TextField, Typography } from '@mui/material';
import { apiFetch } from '@/lib/api';

export default function InitialSetupPage() {
  const router = useRouter();
  const [available, setAvailable] = useState<boolean | null>(null);
  const [organizationName, setOrganizationName] = useState('');
  const [name, setName] = useState('');
  const [zid, setZid] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    void apiFetch('/api/auth/setup-status')
      .then(response => response.json())
      .then(body => {
        setAvailable(Boolean(body.needsSetup));
        if (!body.needsSetup) router.replace('/login');
      })
      .catch(() => {
        setAvailable(false);
        setError('Could not check initial setup. Ensure the backend is running.');
      });
  }, [router]);

  const createAdmin = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const response = await apiFetch('/api/auth/setup', {
        method: 'POST',
        body: JSON.stringify({ organizationName, name, zid, email, password, password_confirmation: passwordConfirmation }),
      });
      const body = await response.json();
      if (!response.ok) {
        const validationMessage = body.errors
          ? Object.values(body.errors as Record<string, string[]>).flat()[0]
          : null;
        throw new Error(validationMessage || body.message || 'Could not complete first-time setup.');
      }
      router.replace('/login');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not complete first-time setup.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', p: 2, bgcolor: 'var(--mui-palette-background-default)' }}>
      <Card sx={{ width: 'min(560px, 100%)', p: { xs: 3, sm: 5 }, borderRadius: 4 }}>
        <Typography variant="overline" color="primary" fontWeight={700}>CRGST · FIRST-TIME SETUP</Typography>
        <Typography variant="h4" fontWeight={700} sx={{ mt: 1 }}>Create your organization</Typography>
        <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
          This one-time setup creates the first organization and its administrator. Existing Stripe payments will be assigned to this organization.
        </Typography>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {available === null ? (
          <Box sx={{ display: 'grid', placeItems: 'center', py: 4 }}><CircularProgress size={26} /></Box>
        ) : available ? (
          <Box component="form" onSubmit={createAdmin} sx={{ display: 'grid', gap: 2 }}>
            <TextField label="Organization name" value={organizationName} onChange={event => setOrganizationName(event.target.value)} required autoComplete="organization" />
            <TextField label="Administrator name" value={name} onChange={event => setName(event.target.value)} required autoComplete="name" />
            <TextField label="Administrator zID" value={zid} onChange={event => setZid(event.target.value)} required autoComplete="username" />
            <TextField label="Administrator email" type="email" value={email} onChange={event => setEmail(event.target.value)} required autoComplete="email" />
            <TextField
              label="Password"
              type="password"
              value={password}
              onChange={event => setPassword(event.target.value)}
              helperText="At least 8 characters, including uppercase, lowercase, a number, and a symbol."
              inputProps={{ minLength: 8, pattern: '(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[^A-Za-z0-9]).{8,}' }}
              required
              autoComplete="new-password"
            />
            <TextField label="Confirm password" type="password" value={passwordConfirmation} onChange={event => setPasswordConfirmation(event.target.value)} required autoComplete="new-password" />
            <Button type="submit" variant="contained" size="large" disabled={loading}>
              {loading ? <CircularProgress size={22} color="inherit" /> : 'Create organization and Admin'}
            </Button>
          </Box>
        ) : (
          <Alert severity="info">First-time setup is already complete. Sign in with an administrator account.</Alert>
        )}
      </Card>
    </Box>
  );
}
