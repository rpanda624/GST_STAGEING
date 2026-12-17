'use client';

import React from 'react';
import Link from 'next/link';
import {
  Box,
  Button,
  Card,
  CardContent,
  CardHeader,
  Divider,
  Fade,
  FormControlLabel,
  Grid2 as Grid,
  Switch,
  Typography,
} from '@mui/material';
import { useSettings } from '@/context/SettingsContext';

export default function SettingsPage() {
  const { settings, updateSettings, resetSettings } = useSettings();

  return (
    <Fade in timeout={260}>
      <Grid container spacing={6}>
        <Grid size={{ xs: 12 }}>
          <Card>
            <CardHeader
              title="Settings"
              subheader="Manage workspace display and navigation preferences"
              action={
                <Button
                  component={Link}
                  href="/payment-details"
                  variant="outlined"
                  color="secondary"
                  size="small"
                  startIcon={<i className="ri-arrow-left-line" />}
                >
                  Back to Table
                </Button>
              }
              sx={{
                flexWrap: 'wrap',
                gap: 2,
                '& .MuiCardHeader-action': {
                  margin: 0,
                  alignSelf: 'center',
                },
              }}
            />
            <Divider />
            <CardContent>
              <Grid container spacing={4}>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Box
                    sx={{
                      p: 3,
                      borderRadius: '8px',
                      border: '1px solid var(--mui-palette-divider)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 2,
                    }}
                  >
                    <Box>
                      <Typography variant="subtitle1" fontWeight={600}>
                        Dark Mode
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        Switch between light and dark theme appearance
                      </Typography>
                    </Box>
                    <FormControlLabel
                      control={
                        <Switch
                          checked={settings.mode === 'dark'}
                          onChange={e =>
                            updateSettings({ mode: e.target.checked ? 'dark' : 'light' })
                          }
                        />
                      }
                      label=""
                      sx={{ m: 0 }}
                    />
                  </Box>
                </Grid>

                <Grid size={{ xs: 12, sm: 6 }}>
                  <Box
                    sx={{
                      p: 3,
                      borderRadius: '8px',
                      border: '1px solid var(--mui-palette-divider)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 2,
                    }}
                  >
                    <Box>
                      <Typography variant="subtitle1" fontWeight={600}>
                        Bordered Cards
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        Use bordered card outlines instead of elevated shadows
                      </Typography>
                    </Box>
                    <FormControlLabel
                      control={
                        <Switch
                          checked={settings.skin === 'bordered'}
                          onChange={e =>
                            updateSettings({ skin: e.target.checked ? 'bordered' : 'default' })
                          }
                        />
                      }
                      label=""
                      sx={{ m: 0 }}
                    />
                  </Box>
                </Grid>

                <Grid size={{ xs: 12, sm: 6 }}>
                  <Box
                    sx={{
                      p: 3,
                      borderRadius: '8px',
                      border: '1px solid var(--mui-palette-divider)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 2,
                    }}
                  >
                    <Box>
                      <Typography variant="subtitle1" fontWeight={600}>
                        Collapsed Sidebar
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        Show navigation menu as icons only
                      </Typography>
                    </Box>
                    <FormControlLabel
                      control={
                        <Switch
                          checked={settings.layout === 'collapsed'}
                          onChange={e =>
                            updateSettings({
                              layout: e.target.checked ? 'collapsed' : 'vertical',
                            })
                          }
                        />
                      }
                      label=""
                      sx={{ m: 0 }}
                    />
                  </Box>
                </Grid>

                <Grid size={{ xs: 12, sm: 6 }}>
                  <Box
                    sx={{
                      p: 3,
                      borderRadius: '8px',
                      border: '1px solid var(--mui-palette-divider)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 2,
                    }}
                  >
                    <Box>
                      <Typography variant="subtitle1" fontWeight={600}>
                        Wide Content Layout
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        Expand table and cards to full viewport width
                      </Typography>
                    </Box>
                    <FormControlLabel
                      control={
                        <Switch
                          checked={settings.contentWidth === 'wide'}
                          onChange={e =>
                            updateSettings({
                              contentWidth: e.target.checked ? 'wide' : 'compact',
                            })
                          }
                        />
                      }
                      label=""
                      sx={{ m: 0 }}
                    />
                  </Box>
                </Grid>

                <Grid size={{ xs: 12 }}>
                  <Box sx={{ display: 'flex', justifyContent: 'flex-end', pt: 1 }}>
                    <Button
                      variant="outlined"
                      color="secondary"
                      startIcon={<i className="ri-refresh-line" />}
                      onClick={resetSettings}
                    >
                      Reset to Defaults
                    </Button>
                  </Box>
                </Grid>
              </Grid>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Fade>
  );
}
