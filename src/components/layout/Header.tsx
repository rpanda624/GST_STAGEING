'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import {
  Avatar,
  Badge,
  Box,
  Button,
  Chip,
  ClickAwayListener,
  Dialog,
  Divider,
  Grid2 as Grid,
  Grow,
  IconButton,
  InputBase,
  ListItemIcon,
  ListItemText,
  MenuItem,
  MenuList,
  Paper,
  Popper,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { styled } from '@mui/material/styles';
import { useSettings } from '@/context/SettingsContext';
import { useAuth } from '@/context/AuthContext';
import {
  NOTIFICATIONS_DATA,
  POPULAR_SEARCH_SECTIONS,
  SEARCH_ITEMS,
  SHORTCUTS_DATA,
  type NotificationItem,
} from '@/data/navigation';

interface HeaderProps {
  onMobileMenuClick: () => void;
}

const OnlineDot = styled('span')({
  width: 8,
  height: 8,
  borderRadius: '50%',
  cursor: 'pointer',
  backgroundColor: 'var(--mui-palette-success-main)',
  boxShadow: '0 0 0 2px var(--mui-palette-background-paper)',
});

function getInitialsAvatar(name: string) {
  return name
    .split(/\s+/)
    .map(p => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export function Header({ onMobileMenuClick }: HeaderProps) {
  const theme = useTheme();
  const isLgDown = useMediaQuery(theme.breakpoints.down('lg'));
  const router = useRouter();
  const pathname = usePathname() || '/payment-details';
  const { settings, updateSettings } = useSettings();
  const { logout } = useAuth();

  const [scrolled, setScrolled] = useState(false);

  // Search dialog state
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Dropdown anchors (using state avoids React 19 ref-read-during-render warning)
  const [langAnchor, setLangAnchor] = useState<HTMLElement | null>(null);
  const [currentLang, setCurrentLang] = useState('en');
  const [modeAnchor, setModeAnchor] = useState<HTMLElement | null>(null);
  const [shortcutsAnchor, setShortcutsAnchor] = useState<HTMLElement | null>(null);
  const [notifAnchor, setNotifAnchor] = useState<HTMLElement | null>(null);
  const [userAnchor, setUserAnchor] = useState<HTMLElement | null>(null);

  const handleLogout = () => {
    void logout().catch(error => console.error('Could not complete the logout request.', error));
    router.replace('/login');
  };

  const [notifications, setNotifications] = useState<NotificationItem[]>(NOTIFICATIONS_DATA);

  const unreadCount = notifications.filter(n => !n.read).length;
  const allRead = notifications.length > 0 && notifications.every(n => n.read);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setSearchOpen(prev => !prev);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!searchOpen) setSearchQuery('');
  }, [searchOpen]);

  const filteredSearchSections = SEARCH_ITEMS.map(section => ({
    ...section,
    items: section.items.filter(
      item =>
        section.title.toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
        item.name.toLowerCase().includes(searchQuery.trim().toLowerCase())
    ),
  })).filter(section => section.items.length > 0);

  const toggleAllRead = () => {
    setNotifications(prev => prev.map(n => ({ ...n, read: !allRead })));
  };

  const toggleOneRead = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setNotifications(prev => prev.map(n => (n.id === id ? { ...n, read: !n.read } : n)));
  };

  const removeNotification = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setNotifications(prev => prev.filter(n => n.id !== id));
  };

  return (
    <Box
      component="header"
      sx={{
        position: 'sticky',
        top: 0,
        zIndex: 'var(--header-z-index)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '100%',
        minBlockSize: 'var(--header-height)',
        paddingInline: { xs: '12px', sm: '12px 16px' },
        borderBlockEnd: '1px solid var(--mui-palette-divider)',
        backgroundColor: 'rgb(var(--mui-palette-background-defaultChannel) / 0.85)',
        backdropFilter: 'blur(9px)',
        pointerEvents: 'none',
        ...(scrolled && {
          '&::before': {
            content: '""',
            position: 'absolute',
            zIndex: -1,
            insetBlockStart: 0,
            insetInline: 0,
            blockSize: '100%',
            background:
              'linear-gradient(180deg, rgb(var(--mui-palette-background-defaultChannel) / 0.7) 44%, rgb(var(--mui-palette-background-defaultChannel) / 0.43) 73%, rgb(var(--mui-palette-background-defaultChannel) / 0))',
            backdropFilter: 'blur(10px)',
          },
        }),
      }}
    >
      <Box
        sx={{
          pointerEvents: 'auto',
          width: '100%',
          maxWidth: settings.contentWidth === 'compact' ? 'calc(1440px - 48px)' : '100%',
          marginInline: 'auto',
          minBlockSize: 'var(--header-height)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '16px',
          paddingBlock: '10px',
          transition: 'padding 0.2s ease, background-color 0.2s ease, box-shadow 0.2s ease',
          borderEndStartRadius: 'var(--border-radius)',
          borderEndEndRadius: 'var(--border-radius)',
          ...(scrolled
            ? {
                paddingInline: { xs: '12px', sm: '12px 16px' },
                backdropFilter: 'blur(9px)',
                backgroundColor: 'rgb(var(--mui-palette-background-paperChannel) / 0.85)',
                boxShadow:
                  settings.skin === 'bordered'
                    ? 'none'
                    : '0 4px 8px -4px rgb(var(--mui-mainColorChannels-shadow) / 0.42)',
                ...(settings.skin === 'bordered' && {
                  borderInline: '1px solid var(--border-color)',
                  borderBlockEnd: '1px solid var(--border-color)',
                }),
              }
            : {
                paddingInline: 0,
                backgroundColor: 'transparent',
              }),
        }}
      >
        {/* Left: Hamburger + Heading */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {isLgDown && (
            <IconButton
              onClick={onMobileMenuClick}
              sx={{ color: 'var(--mui-palette-text-primary)' }}
              aria-label="Open menu"
            >
              <i className="ri-menu-line" />
            </IconButton>
          )}

          <Typography
            variant="h5"
            fontWeight={600}
            color="text.primary"
            sx={{ whiteSpace: 'nowrap', userSelect: 'none' }}
          >
            Data Dashboard
          </Typography>
        </Box>

        {/* Right: Language, Mode, Shortcuts, Notifications, User */}
        <Box sx={{ display: 'flex', alignItems: 'center' }}>
          {/* Language Dropdown */}
          <IconButton
            onClick={e => setLangAnchor(prev => (prev ? null : e.currentTarget))}
            sx={{ color: 'var(--mui-palette-text-primary)' }}
            aria-label="Language"
          >
            <i className="ri-translate-2" />
          </IconButton>
          <Popper
            open={Boolean(langAnchor)}
            anchorEl={langAnchor}
            placement="bottom-start"
            transition
            disablePortal
            sx={{ zIndex: 1300 }}
          >
            {({ TransitionProps, placement }) => (
              <Grow
                {...TransitionProps}
                style={{
                  transformOrigin: placement === 'bottom-start' ? 'left top' : 'right top',
                }}
              >
                <Paper
                  sx={{
                    minWidth: 160,
                    mt: '14px',
                    boxShadow:
                      settings.skin === 'bordered' ? 'none' : 'var(--mui-customShadows-lg)',
                    ...(settings.skin === 'bordered' && {
                      border: '1px solid var(--mui-palette-divider)',
                    }),
                  }}
                >
                  <ClickAwayListener onClickAway={() => setLangAnchor(null)}>
                    <MenuList>
                      {[
                        { code: 'en', name: 'English' },
                        { code: 'fr', name: 'French' },
                        { code: 'ar', name: 'Arabic' },
                      ].map(l => (
                        <MenuItem
                          key={l.code}
                          selected={currentLang === l.code}
                          onClick={() => {
                            setCurrentLang(l.code);
                            setLangAnchor(null);
                          }}
                        >
                          {l.name}
                        </MenuItem>
                      ))}
                    </MenuList>
                  </ClickAwayListener>
                </Paper>
              </Grow>
            )}
          </Popper>

          {/* Mode Dropdown */}
          <Tooltip title={`${settings.mode === 'light' ? 'Light' : 'Dark'} Mode`}>
            <IconButton
              onClick={e => setModeAnchor(prev => (prev ? null : e.currentTarget))}
              sx={{ color: 'var(--mui-palette-text-primary)' }}
              aria-label="Theme mode"
            >
              <i className={settings.mode === 'dark' ? 'ri-moon-clear-line' : 'ri-sun-line'} />
            </IconButton>
          </Tooltip>
          <Popper
            open={Boolean(modeAnchor)}
            anchorEl={modeAnchor}
            placement="bottom-end"
            transition
            disablePortal
            sx={{ zIndex: 1300 }}
          >
            {({ TransitionProps }) => (
              <Grow {...TransitionProps} style={{ transformOrigin: 'right top' }}>
                <Paper
                  sx={{
                    minWidth: 150,
                    mt: '14px',
                    boxShadow:
                      settings.skin === 'bordered' ? 'none' : 'var(--mui-customShadows-lg)',
                    ...(settings.skin === 'bordered' && {
                      border: '1px solid var(--mui-palette-divider)',
                    }),
                  }}
                >
                  <ClickAwayListener onClickAway={() => setModeAnchor(null)}>
                    <MenuList>
                      <MenuItem
                        selected={settings.mode === 'light'}
                        onClick={() => {
                          updateSettings({ mode: 'light' });
                          setModeAnchor(null);
                        }}
                        sx={{ gap: 2.5 }}
                      >
                        <i className="ri-sun-line" />
                        Light
                      </MenuItem>
                      <MenuItem
                        selected={settings.mode === 'dark'}
                        onClick={() => {
                          updateSettings({ mode: 'dark' });
                          setModeAnchor(null);
                        }}
                        sx={{ gap: 2.5 }}
                      >
                        <i className="ri-moon-clear-line" />
                        Dark
                      </MenuItem>
                    </MenuList>
                  </ClickAwayListener>
                </Paper>
              </Grow>
            )}
          </Popper>

          {/* Shortcuts Dropdown */}
          <IconButton
            onClick={e => setShortcutsAnchor(prev => (prev ? null : e.currentTarget))}
            sx={{ color: 'var(--mui-palette-text-primary)' }}
            aria-label="Shortcuts"
          >
            <i className="ri-star-smile-line" />
          </IconButton>
          <Popper
            open={Boolean(shortcutsAnchor)}
            anchorEl={shortcutsAnchor}
            placement="bottom-end"
            transition
            disablePortal
            sx={{ zIndex: 1300 }}
          >
            {({ TransitionProps }) => (
              <Grow {...TransitionProps} style={{ transformOrigin: 'right top' }}>
                <Paper
                  sx={{
                    width: { xs: 'calc(100vw - 32px)', sm: 380 },
                    maxHeight: 509,
                    mt: '14px',
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden',
                    boxShadow:
                      settings.skin === 'bordered' ? 'none' : 'var(--mui-customShadows-lg)',
                    ...(settings.skin === 'bordered' && {
                      border: '1px solid var(--mui-palette-divider)',
                    }),
                  }}
                >
                  <ClickAwayListener onClickAway={() => setShortcutsAnchor(null)}>
                    <Box sx={{ display: 'flex', flexDirection: 'column', maxHeight: 509 }}>
                      <Box
                        sx={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          paddingBlock: '10px',
                          paddingInline: '16px',
                        }}
                      >
                        <Typography variant="h5">Shortcuts</Typography>
                        <Tooltip title="Add Shortcut">
                          <IconButton size="small" sx={{ color: 'var(--mui-palette-text-primary)' }}>
                            <i className="ri-add-line" />
                          </IconButton>
                        </Tooltip>
                      </Box>
                      <Divider />
                      <Box sx={{ overflowY: 'auto' }}>
                        <Grid container>
                          {SHORTCUTS_DATA.map((sc, idx) => (
                            <Grid
                              size={{ xs: 6 }}
                              key={sc.title}
                              sx={{
                                borderBottom:
                                  idx < SHORTCUTS_DATA.length - 2
                                    ? '1px solid var(--mui-palette-divider)'
                                    : 'none',
                                borderRight:
                                  idx % 2 === 0
                                    ? '1px solid var(--mui-palette-divider)'
                                    : 'none',
                              }}
                            >
                              <Link
                                href={sc.url}
                                onClick={() => setShortcutsAnchor(null)}
                                style={{ display: 'block', height: '100%' }}
                              >
                                <Box
                                  sx={{
                                    display: 'flex',
                                    flexDirection: 'column',
                                    alignItems: 'center',
                                    padding: '24px',
                                    gap: '12px',
                                    height: '100%',
                                    '&:hover': {
                                      backgroundColor: 'var(--mui-palette-action-hover)',
                                    },
                                  }}
                                >
                                  <Avatar
                                    sx={{
                                      width: 50,
                                      height: 50,
                                      bgcolor: 'var(--mui-palette-action-selected)',
                                      color: 'var(--mui-palette-text-primary)',
                                    }}
                                  >
                                    <i className={sc.icon} style={{ fontSize: '1.625rem' }} />
                                  </Avatar>
                                  <Box sx={{ textAlign: 'center' }}>
                                    <Typography fontWeight={500} color="text.primary">
                                      {sc.title}
                                    </Typography>
                                    <Typography variant="body2" color="text.secondary">
                                      {sc.subtitle}
                                    </Typography>
                                  </Box>
                                </Box>
                              </Link>
                            </Grid>
                          ))}
                        </Grid>
                      </Box>
                    </Box>
                  </ClickAwayListener>
                </Paper>
              </Grow>
            )}
          </Popper>

          {/* Notifications Dropdown */}
          <IconButton
            onClick={e => setNotifAnchor(prev => (prev ? null : e.currentTarget))}
            sx={{ color: 'var(--mui-palette-text-primary)' }}
            aria-label="Notifications"
          >
            <Badge
              color="error"
              variant="dot"
              overlap="circular"
              invisible={unreadCount === 0}
              anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
            >
              <i className="ri-notification-2-line" />
            </Badge>
          </IconButton>
          <Popper
            open={Boolean(notifAnchor)}
            anchorEl={notifAnchor}
            placement="bottom-end"
            transition
            disablePortal
            sx={{ zIndex: 1300 }}
          >
            {({ TransitionProps }) => (
              <Grow {...TransitionProps} style={{ transformOrigin: 'right top' }}>
                <Paper
                  sx={{
                    width: { xs: 'calc(100vw - 32px)', sm: 384 },
                    maxHeight: 550,
                    mt: '14px',
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden',
                    boxShadow:
                      settings.skin === 'bordered' ? 'none' : 'var(--mui-customShadows-lg)',
                    ...(settings.skin === 'bordered' && {
                      border: '1px solid var(--mui-palette-divider)',
                    }),
                  }}
                >
                  <ClickAwayListener onClickAway={() => setNotifAnchor(null)}>
                    <Box sx={{ display: 'flex', flexDirection: 'column', maxHeight: 550 }}>
                      <Box
                        sx={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          paddingBlock: '10px',
                          paddingInline: '16px',
                          gap: '12px',
                        }}
                      >
                        <Typography variant="h5" sx={{ flexGrow: 1 }}>
                          Notifications
                        </Typography>
                        {unreadCount > 0 && (
                          <Chip
                            size="small"
                            variant="tonal"
                            color="primary"
                            label={`${unreadCount} New`}
                          />
                        )}
                        {notifications.length > 0 && (
                          <Tooltip title={allRead ? 'Mark all as unread' : 'Mark all as read'}>
                            <IconButton
                              size="small"
                              onClick={toggleAllRead}
                              sx={{ color: 'var(--mui-palette-text-primary)' }}
                            >
                              <i className={allRead ? 'ri-mail-line' : 'ri-mail-open-line'} />
                            </IconButton>
                          </Tooltip>
                        )}
                      </Box>
                      <Divider />

                      <Box sx={{ overflowY: 'auto', flex: 1 }}>
                        {notifications.length === 0 ? (
                          <Box sx={{ py: 8, textAlign: 'center' }}>
                            <Typography variant="body2" color="text.secondary">
                              All caught up! No notifications.
                            </Typography>
                          </Box>
                        ) : (
                          notifications.map((n, index) => (
                            <Box
                              key={n.id}
                              onClick={e => {
                                if (!n.read) toggleOneRead(e, n.id);
                              }}
                              sx={{
                                display: 'flex',
                                paddingBlock: '12px',
                                paddingInline: '16px',
                                gap: '12px',
                                cursor: 'pointer',
                                borderBottom:
                                  index !== notifications.length - 1
                                    ? '1px solid var(--mui-palette-divider)'
                                    : 'none',
                                '&:hover': {
                                  backgroundColor: 'var(--mui-palette-action-hover)',
                                  '& .notif-hover-action': { visibility: 'visible' },
                                },
                              }}
                            >
                              <Avatar
                                sx={{
                                  width: 38,
                                  height: 38,
                                  fontSize: '0.875rem',
                                  fontWeight: 500,
                                  bgcolor: `var(--mui-palette-${n.avatarColor || 'primary'}-lightOpacity)`,
                                  color: `var(--mui-palette-${n.avatarColor || 'primary'}-main)`,
                                }}
                              >
                                {n.avatarIcon ? (
                                  <i className={n.avatarIcon} style={{ fontSize: '1.25rem' }} />
                                ) : (
                                  n.avatarText || getInitialsAvatar(n.title)
                                )}
                              </Avatar>

                              <Box sx={{ flex: 1, minWidth: 0 }}>
                                <Typography
                                  fontWeight={500}
                                  color="text.primary"
                                  sx={{ mb: '2px', fontSize: '0.875rem' }}
                                >
                                  {n.title}
                                </Typography>
                                <Typography
                                  variant="caption"
                                  color="text.secondary"
                                  sx={{ display: 'block', mb: '4px' }}
                                >
                                  {n.subtitle}
                                </Typography>
                                <Typography variant="caption" color="text.disabled">
                                  {n.time}
                                </Typography>
                              </Box>

                              <Box
                                sx={{
                                  display: 'flex',
                                  flexDirection: 'column',
                                  alignItems: 'flex-end',
                                  gap: '10px',
                                }}
                              >
                                <Badge
                                  variant="dot"
                                  color={n.read ? 'secondary' : 'primary'}
                                  onClick={e => toggleOneRead(e, n.id)}
                                  className={n.read ? 'notif-hover-action' : ''}
                                  sx={{
                                    mt: '6px',
                                    mr: '4px',
                                    visibility: n.read ? 'hidden' : 'visible',
                                  }}
                                />
                                <Box
                                  component="i"
                                  className="ri-close-line notif-hover-action"
                                  onClick={e => removeNotification(e, n.id)}
                                  sx={{
                                    fontSize: '1.15rem',
                                    visibility: 'hidden',
                                    color: 'var(--mui-palette-text-secondary)',
                                  }}
                                />
                              </Box>
                            </Box>
                          ))
                        )}
                      </Box>

                      <Divider />
                      <Box sx={{ p: '16px' }}>
                        <Button
                          fullWidth
                          variant="contained"
                          size="small"
                          onClick={() => setNotifAnchor(null)}
                        >
                          View All Notifications
                        </Button>
                      </Box>
                    </Box>
                  </ClickAwayListener>
                </Paper>
              </Grow>
            )}
          </Popper>

          {/* User Avatar Dropdown */}
          <Box sx={{ marginInlineStart: '8px' }}>
            <Badge
              overlap="circular"
              badgeContent={
                <OnlineDot
                  onClick={e => setUserAnchor(prev => (prev ? null : e.currentTarget))}
                />
              }
              anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            >
              <Avatar
                alt="John Doe"
                onClick={e => setUserAnchor(prev => (prev ? null : e.currentTarget))}
                sx={{
                  width: 38,
                  height: 38,
                  cursor: 'pointer',
                  bgcolor: 'var(--mui-palette-primary-lightOpacity)',
                  color: 'var(--mui-palette-primary-main)',
                  fontWeight: 600,
                  fontSize: '0.875rem',
                }}
              >
                JD
              </Avatar>
            </Badge>
          </Box>

          <Popper
            open={Boolean(userAnchor)}
            anchorEl={userAnchor}
            placement="bottom-end"
            transition
            disablePortal
            sx={{ zIndex: 1300 }}
          >
            {({ TransitionProps }) => (
              <Grow {...TransitionProps} style={{ transformOrigin: 'right top' }}>
                <Paper
                  sx={{
                    minWidth: 240,
                    mt: '14px',
                    boxShadow:
                      settings.skin === 'bordered' ? 'none' : 'var(--mui-customShadows-lg)',
                    ...(settings.skin === 'bordered' && {
                      border: '1px solid var(--mui-palette-divider)',
                    }),
                  }}
                >
                  <ClickAwayListener onClickAway={() => setUserAnchor(null)}>
                    <MenuList>
                      <Box
                        sx={{
                          display: 'flex',
                          alignItems: 'center',
                          paddingBlock: '8px',
                          paddingInline: '16px',
                          gap: '10px',
                        }}
                      >
                        <Avatar
                          alt="John Doe"
                          sx={{
                            width: 38,
                            height: 38,
                            bgcolor: 'var(--mui-palette-primary-lightOpacity)',
                            color: 'var(--mui-palette-primary-main)',
                            fontWeight: 600,
                            fontSize: '0.875rem',
                          }}
                        >
                          JD
                        </Avatar>
                        <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                          <Typography fontWeight={500} color="text.primary">
                            John Doe
                          </Typography>
                          <Typography variant="caption" color="text.disabled">
                            admin@materio.com
                          </Typography>
                        </Box>
                      </Box>

                      <Divider sx={{ my: '4px' }} />

                      <MenuItem
                        onClick={() => {
                          setUserAnchor(null);
                          router.push('/pages/user-profile');
                        }}
                      >
                        <ListItemIcon>
                          <i className="ri-user-3-line" />
                        </ListItemIcon>
                        <ListItemText>My Profile</ListItemText>
                      </MenuItem>

                      <MenuItem
                        onClick={() => {
                          setUserAnchor(null);
                          router.push('/pages/account-settings');
                        }}
                      >
                        <ListItemIcon>
                          <i className="ri-settings-4-line" />
                        </ListItemIcon>
                        <ListItemText>Settings</ListItemText>
                      </MenuItem>

                      <MenuItem
                        onClick={() => {
                          setUserAnchor(null);
                          router.push('/pages/pricing');
                        }}
                      >
                        <ListItemIcon>
                          <i className="ri-money-dollar-circle-line" />
                        </ListItemIcon>
                        <ListItemText>Pricing</ListItemText>
                      </MenuItem>

                      <MenuItem
                        onClick={() => {
                          setUserAnchor(null);
                          router.push('/pages/faq');
                        }}
                      >
                        <ListItemIcon>
                          <i className="ri-question-line" />
                        </ListItemIcon>
                        <ListItemText>FAQ</ListItemText>
                      </MenuItem>

                      <Box sx={{ paddingBlock: '8px', paddingInline: '16px' }}>
                        <Button
                          fullWidth
                          variant="contained"
                          color="error"
                          size="small"
                          endIcon={<i className="ri-logout-box-r-line" />}
                          onClick={() => {
                            setUserAnchor(null);
                            handleLogout();
                          }}
                        >
                          Logout
                        </Button>
                      </Box>
                    </MenuList>
                  </ClickAwayListener>
                </Paper>
              </Grow>
            )}
          </Popper>
        </Box>
      </Box>

      {/* Command Search Dialog */}
      <Dialog
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        maxWidth="sm"
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: '8px',
            overflow: 'hidden',
          },
        }}
      >
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '1px solid var(--mui-palette-divider)',
            paddingInline: '16px',
            paddingBlock: '12px',
            gap: '10px',
          }}
        >
          <i className="ri-search-line" style={{ fontSize: '1.25rem' }} />
          <InputBase
            autoFocus
            fullWidth
            placeholder="Search pages, apps, tables..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            sx={{ fontSize: '0.9375rem' }}
          />
          <Typography
            component="span"
            sx={{ color: 'var(--mui-palette-text-disabled)', fontSize: '0.8125rem' }}
          >
            [esc]
          </Typography>
          <IconButton size="small" onClick={() => setSearchOpen(false)}>
            <i className="ri-close-line" />
          </IconButton>
        </Box>

        <Box sx={{ maxHeight: 420, overflowY: 'auto', padding: '24px 32px' }}>
          {!searchQuery.trim() ? (
            <Grid container spacing={4}>
              {POPULAR_SEARCH_SECTIONS.map(sec => (
                <Grid size={{ xs: 12, sm: 6 }} key={sec.sectionLabel}>
                  <Typography
                    variant="overline"
                    sx={{
                      color: 'var(--mui-palette-text-disabled)',
                      display: 'block',
                      mb: '12px',
                    }}
                  >
                    {sec.sectionLabel}
                  </Typography>
                  <Box
                    component="ul"
                    sx={{
                      m: 0,
                      p: 0,
                      listStyle: 'none',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    {sec.items.map(item => (
                      <Box component="li" key={item.label}>
                        <Link
                          href={item.href}
                          onClick={() => setSearchOpen(false)}
                          style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
                        >
                          <Box
                            sx={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '8px',
                              color:
                                pathname === item.href
                                  ? 'var(--mui-palette-primary-main)'
                                  : 'var(--mui-palette-text-primary)',
                              '&:hover': { color: 'var(--mui-palette-primary-main)' },
                            }}
                          >
                            <i className={item.icon} style={{ fontSize: '1.25rem' }} />
                            <Typography fontSize="0.9375rem">{item.label}</Typography>
                          </Box>
                        </Link>
                      </Box>
                    ))}
                  </Box>
                </Grid>
              ))}
            </Grid>
          ) : filteredSearchSections.length > 0 ? (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {filteredSearchSections.map(sec => (
                <Box key={sec.title}>
                  <Typography
                    variant="overline"
                    sx={{ color: 'var(--mui-palette-text-disabled)', mb: '8px', display: 'block' }}
                  >
                    {sec.title}
                  </Typography>
                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    {sec.items.map(item => (
                      <Box
                        key={item.id}
                        onClick={() => {
                          router.push(item.url);
                          setSearchOpen(false);
                        }}
                        sx={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          padding: '8px 10px',
                          borderRadius: '6px',
                          cursor: 'pointer',
                          backgroundColor:
                            pathname === item.url
                              ? 'var(--mui-palette-primary-lightOpacity)'
                              : 'transparent',
                          color:
                            pathname === item.url
                              ? 'var(--mui-palette-primary-main)'
                              : 'var(--mui-palette-text-primary)',
                          '&:hover': {
                            backgroundColor: 'var(--mui-palette-action-hover)',
                            color: 'var(--mui-palette-primary-main)',
                          },
                        }}
                      >
                        <i className={item.icon} style={{ fontSize: '1.25rem' }} />
                        <Typography fontSize="0.9375rem">{item.name}</Typography>
                      </Box>
                    ))}
                  </Box>
                </Box>
              ))}
            </Box>
          ) : (
            <Box sx={{ py: 6, textAlign: 'center' }}>
              <i
                className="ri-file-forbid-line"
                style={{ fontSize: '4rem', color: 'var(--mui-palette-text-disabled)' }}
              />
              <Typography variant="h5" sx={{ mt: 2, mb: 1 }}>
                No result for &quot;{searchQuery}&quot;
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Try searching for Analytics, CRM, User List, or Payment Details
              </Typography>
            </Box>
          )}
        </Box>
      </Dialog>
    </Box>
  );
}
