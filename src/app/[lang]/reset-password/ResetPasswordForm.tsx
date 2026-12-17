'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Alert, Box, Button, Card, CircularProgress, TextField, Typography } from '@mui/material';
import { apiFetch } from '@/lib/api';

export default function ResetPasswordForm({ token, email }: { token: string; email: string }) {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const resetPassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const response = await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, email, password, password_confirmation: passwordConfirmation }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || 'Could not reset the password.');
      router.replace('/login?reset=success');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not reset the password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', p: 2, bgcolor: 'var(--mui-palette-background-default)' }}>
      <Card sx={{ width: 'min(460px, 100%)', p: { xs: 3, sm: 5 }, borderRadius: 4 }}>
        <Typography variant="h4" fontWeight={700}>Reset password</Typography>
        <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
          Use at least 8 characters, including uppercase, lowercase, a number, and a symbol.
        </Typography>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {!token || !email ? (
          <Alert severity="error">This reset link is incomplete. Request a new one from the sign-in page.</Alert>
        ) : (
          <Box component="form" onSubmit={resetPassword} sx={{ display: 'grid', gap: 2 }}>
            <TextField
              label="New password"
              type="password"
              value={password}
              onChange={event => setPassword(event.target.value)}
              helperText="Include uppercase, lowercase, a number, and a symbol."
              inputProps={{ minLength: 8, pattern: '(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[^A-Za-z0-9]).{8,}' }}
              required
              autoComplete="new-password"
            />
            <TextField label="Confirm new password" type="password" value={passwordConfirmation} onChange={event => setPasswordConfirmation(event.target.value)} required autoComplete="new-password" />
            <Button type="submit" variant="contained" size="large" disabled={loading}>
              {loading ? <CircularProgress size={22} color="inherit" /> : 'Save new password'}
            </Button>
          </Box>
        )}
      </Card>
    </Box>
  );
}
