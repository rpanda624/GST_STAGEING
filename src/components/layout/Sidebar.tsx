'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Avatar,
  Badge,
  Box,
  Button,
  Chip,
  ClickAwayListener,
  Collapse,
  Divider,
  Drawer,
  Grow,
  IconButton,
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
import { alpha, styled } from '@mui/material/styles';
import { MaterioLogo } from './MaterioLogo';
import { PayPalIcon, StripeIcon } from '@/components/icons/PaymentAndFlagIcons';
import { VERTICAL_NAV_DATA, type NavItem } from '@/data/navigation';
import { useSettings } from '@/context/SettingsContext';
import { useLeads } from '@/context/LeadsContext';
import { useAuth } from '@/context/AuthContext';

interface SidebarProps {
  mobileOpen: boolean;
  onMobileClose: () => void;
}

const OnlineDot = styled('span')({
  width: 8,
  height: 8,
  borderRadius: '50%',
  backgroundColor: 'var(--mui-palette-success-main)',
  boxShadow: '0 0 0 2px var(--mui-palette-background-paper)',
});

function isItemActive(item: NavItem, pathname: string): boolean {
  if (item.href && !item.external) {
    if (item.exactMatch === false && item.activeUrl) {
      return pathname.includes(item.activeUrl);
    }
    return pathname === item.href;
  }
  if (item.children) {
    return item.children.some(child => isItemActive(child, pathname));
  }
  return false;
}

function collectActiveParentIds(items: NavItem[], pathname: string, acc: Set<string>): boolean {
  let found = false;
  for (const item of items) {
    if (item.children) {
      const childMatch = collectActiveParentIds(item.children, pathname, acc);
      if (childMatch) {
        acc.add(item.id);
        found = true;
      }
    } else if (isItemActive(item, pathname)) {
      found = true;
    }
  }
  return found;
}

export function Sidebar({ mobileOpen, onMobileClose }: SidebarProps) {
  const pathname = usePathname() || '/payment-details';
  const router = useRouter();
  const theme = useTheme();
  const isLgDown = useMediaQuery(theme.breakpoints.down('lg'));
  const { settings, updateSettings } = useSettings();
  const {
    leads,
    searchOpen,
    setSearchOpen,
    startNavigation,
    paymentMethodFilter,
    setPaymentMethodFilter,
  } = useLeads();
  const { paypalCount, stripeCount } = useMemo(() => {
    let paypal = 0;
    let stripe = 0;
    for (const lead of leads) {
      if (lead.paymentMethod === 'PayPal') paypal++;
      else if (lead.paymentMethod === 'Stripe') stripe++;
    }
    return { paypalCount: paypal, stripeCount: stripe };
  }, [leads]);
  const { user, logout } = useAuth();
  const navSections = VERTICAL_NAV_DATA;
  const displayName = user?.name || 'Account';
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part.charAt(0))
    .join('')
    .toUpperCase();

  const isCollapsedSetting = settings.layout === 'collapsed';
  const [isScrolled, setIsScrolled] = useState(false);
  const [userAnchor, setUserAnchor] = useState<HTMLElement | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const handleLogout = () => {
    void logout().catch(error => console.error('Could not complete the logout request.', error));
    router.replace('/login');
  };

  const isCollapsed = !isLgDown && isCollapsedSetting;
  const isMini = isCollapsed;

  const [openIds, setOpenIds] = useState<Record<string, boolean>>(() => {
    const activeSet = new Set<string>();
    VERTICAL_NAV_DATA.forEach(sec => collectActiveParentIds(sec.items, pathname, activeSet));
    const initial: Record<string, boolean> = {};
    activeSet.forEach(id => {
      initial[id] = true;
    });
    return initial;
  });

  useEffect(() => {
    router.prefetch('/dashboard');
    router.prefetch('/payment-details');
    router.prefetch('/payouts');
    router.prefetch('/new-subscription');
    router.prefetch('/settings');
    if (user?.role === 'admin') router.prefetch('/admin-settings');
  }, [router, user?.role]);

  useEffect(() => {
    const activeSet = new Set<string>();
    VERTICAL_NAV_DATA.forEach(sec => collectActiveParentIds(sec.items, pathname, activeSet));
    if (activeSet.size > 0) {
      setOpenIds(prev => {
        const next = { ...prev };
        activeSet.forEach(id => {
          next[id] = true;
        });
        return next;
      });
    }
  }, [pathname]);

  const toggleSubmenu = (id: string, level: number, siblingIds: string[]) => {
    setOpenIds(prev => {
      const willOpen = !prev[id];
      const next = { ...prev };
      if (level === 0 && willOpen) {
        siblingIds.forEach(sibId => {
          if (sibId !== id) next[sibId] = false;
        });
      }
      next[id] = willOpen;
      return next;
    });
  };

  const activeLeafGradient = `linear-gradient(270deg, ${theme.palette.primary.main}, ${alpha(
    theme.palette.primary.main,
    0.55
  )} 100%)`;

  const renderNavItem = (item: NavItem, level: number, siblingIds: string[]) => {
    const hasChildren = Boolean(item.children && item.children.length > 0);
    const active =
      item.id === 'payment-details'
        ? pathname === '/payment-details' && !searchOpen && paymentMethodFilter === 'all'
        : isItemActive(item, pathname);
    const open = Boolean(openIds[item.id]);

    const paddingInlineStart = isMini ? '18px' : level === 0 ? '18px' : `${18 + level * 14}px`;
    const paddingInlineEnd = isMini ? '10px' : '12px';

    if (hasChildren) {
      const childIds = item.children!.map(c => c.id);
      return (
        <Box component="li" key={item.id} sx={{ listStyle: 'none', marginBlockStart: '6px' }}>
          <Box
            role="button"
            tabIndex={0}
            aria-expanded={open}
            onClick={() => toggleSubmenu(item.id, level, siblingIds)}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                toggleSubmenu(item.id, level, siblingIds);
              }
            }}
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: isMini ? 'center' : 'flex-start',
              cursor: 'pointer',
              userSelect: 'none',
              paddingBlock: '8px',
              paddingInlineStart: isMini ? '8px' : paddingInlineStart,
              paddingInlineEnd: isMini ? '8px' : paddingInlineEnd,
              borderStartEndRadius: '50px',
              borderEndEndRadius: '50px',
              minBlockSize: '38px',
              color: 'var(--mui-palette-text-primary)',
              backgroundColor:
                open || active ? 'var(--mui-palette-action-selected)' : 'transparent',
              transition: 'background-color 150ms ease, padding 300ms ease-in-out',
              '&:hover': {
                backgroundColor:
                  open || active
                    ? 'var(--mui-palette-action-selected)'
                    : 'var(--mui-palette-action-hover)',
              },
            }}
          >
            {level === 0 && item.icon ? (
              <Box
                component="span"
                sx={{
                  display: 'inline-flex',
                  fontSize: '1.375rem',
                  marginInlineEnd: isMini ? 0 : '8px',
                  flexShrink: 0,
                }}
              >
                <i className={item.icon} />
              </Box>
            ) : (
              <Box
                component="span"
                sx={{
                  display: 'inline-flex',
                  fontSize: '0.75rem',
                  marginInlineStart: level === 1 ? '6px' : `${6 + 10 * (level - 1)}px`,
                  marginInlineEnd: '14px',
                  color: 'var(--mui-palette-text-secondary)',
                  flexShrink: 0,
                }}
              >
                <i className="ri-circle-line" />
              </Box>
            )}

            {!isMini && (
              <>
                <Box
                  component="span"
                  sx={{
                    flexGrow: 1,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    fontSize: '0.9375rem',
                    lineHeight: 1.4667,
                  }}
                >
                  {item.label}
                </Box>
                {item.badge && (
                  <Chip
                    label={item.badge.label}
                    color={item.badge.color}
                    size="small"
                    sx={{
                      marginInlineStart: '8px',
                      height: '20px',
                      fontSize: '0.75rem',
                      fontWeight: 500,
                      '& .MuiChip-label': { paddingInline: '7px' },
                    }}
                  />
                )}
                <Box
                  component="span"
                  sx={{
                    display: 'inline-flex',
                    fontSize: '1.375rem',
                    marginInlineStart: '8px',
                    transform: open ? 'rotate(90deg)' : 'rotate(0deg)',
                    transition: 'transform 200ms ease-in-out',
                  }}
                >
                  <i className="ri-arrow-right-s-line" />
                </Box>
              </>
            )}
          </Box>

          {!isMini && (
            <Collapse in={open} timeout={250} unmountOnExit>
              <Box component="ul" sx={{ margin: 0, padding: 0, listStyle: 'none' }}>
                {item.children!.map(child => renderNavItem(child, level + 1, childIds))}
              </Box>
            </Collapse>
          )}
        </Box>
      );
    }

    const linkContent = (
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: isMini ? 'center' : 'flex-start',
          cursor: item.disabled ? 'default' : 'pointer',
          pointerEvents: item.disabled ? 'none' : 'auto',
          userSelect: 'none',
          paddingBlock: item.badge ? '7px' : '8px',
          paddingInlineStart: isMini ? '8px' : paddingInlineStart,
          paddingInlineEnd: isMini ? '8px' : paddingInlineEnd,
          borderStartEndRadius: '50px',
          borderEndEndRadius: '50px',
          minBlockSize: '38px',
          color: item.disabled
            ? 'var(--mui-palette-text-disabled)'
            : active
              ? 'var(--mui-palette-primary-contrastText)'
              : 'var(--mui-palette-text-primary)',
          background: active ? activeLeafGradient : 'transparent',
          boxShadow: active ? 'var(--mui-customShadows-xs)' : 'none',
          transition: 'background-color 150ms ease, padding 300ms ease-in-out',
          '&:hover': !active && !item.disabled
            ? { backgroundColor: 'var(--mui-palette-action-hover)' }
            : undefined,
        }}
      >
        {level === 0 && item.icon ? (
          <Box
            component="span"
            sx={{
              display: 'inline-flex',
              fontSize: '1.375rem',
              marginInlineEnd: isMini ? 0 : '8px',
              color: 'inherit',
              flexShrink: 0,
            }}
          >
            <i className={item.icon} />
          </Box>
        ) : (
          <Box
            component="span"
            sx={{
              display: 'inline-flex',
              fontSize: '0.75rem',
              marginInlineStart: level === 1 ? '6px' : `${6 + 10 * (level - 1)}px`,
              marginInlineEnd: '14px',
              color: active ? 'inherit' : 'var(--mui-palette-text-secondary)',
              flexShrink: 0,
            }}
          >
            <i className="ri-circle-line" />
          </Box>
        )}

        {!isMini && (
          <>
            <Box
              component="span"
              sx={{
                flexGrow: 1,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                fontSize: '0.9375rem',
                lineHeight: 1.4667,
              }}
            >
              {item.label}
            </Box>
            {item.badge && (
              <Chip
                label={item.badge.label}
                color={item.badge.color}
                size="small"
                sx={{
                  marginInlineStart: '8px',
                  height: '20px',
                  fontSize: '0.75rem',
                  fontWeight: 500,
                  '& .MuiChip-label': { paddingInline: '7px' },
                }}
              />
            )}
            {item.external && (
              <Box
                component="span"
                sx={{
                  display: 'inline-flex',
                  fontSize: '1.15rem',
                  marginInlineStart: '8px',
                  color: 'var(--mui-palette-text-secondary)',
                }}
              >
                <i className="ri-external-link-line" />
              </Box>
            )}
          </>
        )}
      </Box>
    );

    const wrappedContent = isMini ? (
      <Tooltip title={item.label} placement="right" arrow>
        {linkContent}
      </Tooltip>
    ) : (
      linkContent
    );

    return (
      <Box component="li" key={item.id} sx={{ listStyle: 'none', marginBlockStart: '6px' }}>
        {item.disabled || !item.href ? (
          wrappedContent
        ) : item.external ? (
          <a href={item.href} target="_blank" rel="noopener noreferrer">
            {wrappedContent}
          </a>
        ) : (
          <Link
            href={item.href}
            onClick={() => {
              if (item.id === 'payment-details') {
                setPaymentMethodFilter('all');
              }
              setSearchOpen(false);
              startNavigation(item.href!);
              if (isLgDown) onMobileClose();
            }}
          >
            {wrappedContent}
          </Link>
        )}
      </Box>
    );
  };

  const navigateAndClose = (href: string) => {
    setUserAnchor(null);
    startNavigation(href);
    if (isLgDown) onMobileClose();
    router.push(href);
  };

  const isSearchActive = searchOpen && pathname === '/payment-details';
  const isAddLeadActive = pathname === '/new-subscription' || pathname === '/forms/form-layouts';
  const isAdminSettingsActive = pathname === '/admin-settings';
  const isSettingsActive = pathname === '/settings';

  const renderBottomAction = ({
    label,
    icon,
    active,
    href,
    onClick,
  }: {
    label: string;
    icon: string;
    active: boolean;
    href?: string;
    onClick?: () => void;
  }) => {
    const row = (
      <Box
        role={href ? undefined : 'button'}
        tabIndex={href ? undefined : 0}
        onClick={onClick}
        onKeyDown={
          href
            ? undefined
            : e => {
                if (onClick && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  onClick();
                }
              }
        }
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: isMini ? 'center' : 'flex-start',
          cursor: 'pointer',
          userSelect: 'none',
          paddingBlock: '8px',
          paddingInlineStart: isMini ? '8px' : '18px',
          paddingInlineEnd: isMini ? '8px' : '12px',
          borderStartEndRadius: '50px',
          borderEndEndRadius: '50px',
          minBlockSize: '38px',
          color: active
            ? 'var(--mui-palette-primary-contrastText)'
            : 'var(--mui-palette-text-primary)',
          background: active ? activeLeafGradient : 'transparent',
          boxShadow: active ? 'var(--mui-customShadows-xs)' : 'none',
          transition: 'background-color 150ms ease, padding 300ms ease-in-out',
          '&:hover': !active
            ? { backgroundColor: 'var(--mui-palette-action-hover)' }
            : undefined,
        }}
      >
        <Box
          component="span"
          sx={{
            display: 'inline-flex',
            fontSize: '1.375rem',
            marginInlineEnd: isMini ? 0 : '8px',
            color: 'inherit',
            flexShrink: 0,
          }}
        >
          <i className={icon} />
        </Box>
        {!isMini && (
          <Box
            component="span"
            sx={{
              flexGrow: 1,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              fontSize: '0.9375rem',
              lineHeight: 1.4667,
            }}
          >
            {label}
          </Box>
        )}
      </Box>
    );

    const content = href ? <Link href={href} prefetch>{row}</Link> : row;

    return isMini ? (
      <Tooltip title={label} placement="right" arrow>
        {content}
      </Tooltip>
    ) : (
      content
    );
  };

  const sidebarContent = (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        width: isMini ? 68 : 216,
        backgroundColor:
          settings.skin === 'bordered'
            ? 'var(--mui-palette-background-paper)'
            : 'var(--mui-palette-background-default)',
        borderInlineEnd: '1px solid var(--mui-palette-divider)',
        transition: 'width 300ms ease-in-out',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {/* Vertical Nav Header */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: isMini ? 'space-between' : 'space-between',
          paddingBlock: '18px',
          paddingInlineStart: isMini ? '2px' : '18px',
          paddingInlineEnd: isMini ? '2px' : '12px',
          minBlockSize: '64px',
          flexShrink: 0,
        }}
      >
        <Link href="/payment-details">
          <MaterioLogo collapsed={isMini} />
        </Link>

        <IconButton
          size="small"
          onClick={() => {
            if (isLgDown) onMobileClose();
            else updateSettings({ layout: isCollapsedSetting ? 'vertical' : 'collapsed' });
          }}
          sx={{
            color: 'var(--mui-palette-text-secondary)',
            flexShrink: 0,
            ...(isMini && { width: 28, height: 28, padding: 0 }),
          }}
          aria-label={
            isLgDown
              ? 'Close navigation'
              : isCollapsedSetting
                ? 'Expand sidebar'
                : 'Collapse sidebar'
          }
        >
          {isLgDown ? (
            <i className="ri-close-line text-xl" />
          ) : isCollapsedSetting ? (
            <i className="ri-arrow-right-double-line text-xl" />
          ) : (
            <i className="ri-arrow-left-double-line text-xl" />
          )}
        </IconButton>
      </Box>

      {/* Scroll Shadow */}
      <Box
        sx={{
          position: 'absolute',
          top: '60px',
          left: 0,
          right: 0,
          height: '32px',
          zIndex: 2,
          pointerEvents: 'none',
          opacity: isScrolled ? 1 : 0,
          transition: 'opacity 0.15s ease-in-out',
          background:
            'linear-gradient(var(--mui-palette-background-default) 5%, rgb(var(--mui-palette-background-defaultChannel) / 0.85) 30%, rgb(var(--mui-palette-background-defaultChannel) / 0.5) 65%, rgb(var(--mui-palette-background-defaultChannel) / 0.3) 75%, transparent)',
        }}
      />

      {/* Scrollable Navigation */}
      <Box
        ref={scrollRef}
        onScroll={e => {
          setIsScrolled((e.currentTarget as HTMLDivElement).scrollTop > 0);
        }}
        sx={{
          flex: 1,
          overflowY: 'auto',
          overflowX: 'hidden',
          paddingBlockEnd: '12px',
          paddingInlineEnd: isMini ? '6px' : '12px',
        }}
      >
        <Box component="ul" sx={{ margin: 0, padding: 0, listStyle: 'none' }}>
          {navSections.map((section, idx) => {
            const topIds = section.items.map(i => i.id);
            return (
              <React.Fragment key={section.sectionTitle || `sec-${idx}`}>
                {section.sectionTitle && (
                  <Box
                    component="li"
                    sx={{
                      listStyle: 'none',
                      marginBlockStart: '24px',
                      marginBlockEnd: '4px',
                    }}
                  >
                    <Box
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        color: 'var(--mui-palette-text-disabled)',
                        paddingBlock: isMini ? '12px' : '7px',
                        paddingInlineStart: isMini ? '20px' : 0,
                        gap: '10px',
                        '&::before': {
                          content: '""',
                          height: '1px',
                          width: isMini ? '21px' : '14px',
                          backgroundColor: 'var(--mui-palette-divider)',
                          flexShrink: 0,
                        },
                        ...(!isMini && {
                          '&::after': {
                            content: '""',
                            height: '1px',
                            flexGrow: 1,
                            backgroundColor: 'var(--mui-palette-divider)',
                          },
                        }),
                      }}
                    >
                      {!isMini && (
                        <Box
                          component="span"
                          sx={{
                            fontSize: '13px',
                            lineHeight: 1.38462,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {section.sectionTitle}
                        </Box>
                      )}
                    </Box>
                  </Box>
                )}
                {section.items.map(item => renderNavItem(item, 0, topIds))}
                {section.sectionTitle === 'Payments' &&
                  ([
                    {
                      gateway: 'PayPal' as const,
                      count: paypalCount,
                      icon: <PayPalIcon size={18} />,
                    },
                    {
                      gateway: 'Stripe' as const,
                      count: stripeCount,
                      icon: <StripeIcon size={18} />,
                    },
                  ]).map(({ gateway, count, icon }) => {
                    const isGatewayActive =
                      pathname === '/payment-details' && !searchOpen && paymentMethodFilter === gateway;
                    const gatewayRow = (
                      <Box
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          setPaymentMethodFilter(gateway);
                          setSearchOpen(false);
                          if (pathname !== '/payment-details') {
                            startNavigation('/payment-details');
                            router.push('/payment-details');
                          }
                          if (isLgDown) onMobileClose();
                        }}
                        onKeyDown={e => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setPaymentMethodFilter(gateway);
                            setSearchOpen(false);
                            if (pathname !== '/payment-details') {
                              startNavigation('/payment-details');
                              router.push('/payment-details');
                            }
                            if (isLgDown) onMobileClose();
                          }
                        }}
                        sx={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: isMini ? 'center' : 'flex-start',
                          cursor: 'pointer',
                          userSelect: 'none',
                          paddingBlock: '7px',
                          paddingInlineStart: isMini ? '8px' : '28px',
                          paddingInlineEnd: isMini ? '8px' : '12px',
                          borderStartEndRadius: '50px',
                          borderEndEndRadius: '50px',
                          minBlockSize: '36px',
                          color: isGatewayActive
                            ? 'var(--mui-palette-primary-contrastText)'
                            : 'var(--mui-palette-text-primary)',
                          background: isGatewayActive ? activeLeafGradient : 'transparent',
                          boxShadow: isGatewayActive ? 'var(--mui-customShadows-xs)' : 'none',
                          transition: 'background-color 150ms ease, padding 300ms ease-in-out',
                          '&:hover': !isGatewayActive
                            ? { backgroundColor: 'var(--mui-palette-action-hover)' }
                            : undefined,
                        }}
                      >
                        <Box
                          component="span"
                          sx={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            marginInlineEnd: isMini ? 0 : '10px',
                            flexShrink: 0,
                          }}
                        >
                          {icon}
                        </Box>
                        {!isMini && (
                          <>
                            <Box
                              component="span"
                              sx={{
                                flexGrow: 1,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                                fontSize: '0.875rem',
                                lineHeight: 1.4,
                              }}
                            >
                              {gateway}
                            </Box>
                            <Chip
                              label={count}
                              size="small"
                              sx={{
                                marginInlineStart: '8px',
                                height: '20px',
                                fontSize: '0.72rem',
                                fontWeight: 600,
                                color: isGatewayActive
                                  ? 'var(--mui-palette-primary-contrastText)'
                                  : 'var(--mui-palette-text-secondary)',
                                backgroundColor: isGatewayActive
                                  ? 'rgba(255, 255, 255, 0.22)'
                                  : 'var(--mui-palette-action-selected)',
                                '& .MuiChip-label': { paddingInline: '7px' },
                              }}
                            />
                          </>
                        )}
                      </Box>
                    );

                    return (
                      <Box component="li" key={`gateway-${gateway}`} sx={{ listStyle: 'none', marginBlockStart: '4px' }}>
                        {isMini ? (
                          <Tooltip title={`${gateway} (${count})`} placement="right" arrow>
                            {gatewayRow}
                          </Tooltip>
                        ) : (
                          gatewayRow
                        )}
                      </Box>
                    );
                  })}
              </React.Fragment>
            );
          })}
        </Box>
      </Box>

      {/* Bottom Actions (Search Lead & ADD Lead) right before JD User Dropdown */}
      <Box
        sx={{
          paddingBlock: '8px',
          paddingInlineEnd: isMini ? '6px' : '12px',
          borderTop: '1px solid var(--mui-palette-divider)',
          display: 'flex',
          flexDirection: 'column',
          gap: '4px',
          flexShrink: 0,
        }}
      >
        {renderBottomAction({
          label: 'Search Payment',
          icon: 'ri-search-line',
          active: isSearchActive,
          onClick: () => {
            setSearchOpen(true);
            if (pathname !== '/payment-details') {
              startNavigation('/payment-details');
              router.push('/payment-details');
            }
            if (isLgDown) onMobileClose();
          },
        })}

        {user?.role === 'admin' && (
          <>
            {renderBottomAction({
              label: 'New Subscription',
              icon: 'ri-add-circle-line',
              active: isAddLeadActive,
              href: '/new-subscription',
              onClick: () => {
                setSearchOpen(false);
                if (!isAddLeadActive) {
                  startNavigation('/new-subscription');
                }
                if (isLgDown) onMobileClose();
              },
            })}

            {renderBottomAction({
              label: 'Admin Settings',
              icon: 'ri-admin-line',
              active: isAdminSettingsActive,
              href: '/admin-settings',
              onClick: () => {
                setSearchOpen(false);
                if (!isAdminSettingsActive) {
                  startNavigation('/admin-settings');
                }
                if (isLgDown) onMobileClose();
              },
            })}

            {renderBottomAction({
              label: 'Settings',
              icon: 'ri-settings-4-line',
              active: isSettingsActive,
              href: '/settings',
              onClick: () => {
                setSearchOpen(false);
                if (!isSettingsActive) {
                  startNavigation('/settings');
                }
                if (isLgDown) onMobileClose();
              },
            })}
          </>
        )}
      </Box>

      {/* Bottom JD User / Logout Section (no setting icon, aligned with table pagination border) */}
      <Box
        sx={{
          borderTop: '1px solid var(--mui-palette-divider)',
          height: '39px',
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          paddingInline: isMini ? '10px' : '10px',
          flexShrink: 0,
          backgroundColor: 'inherit',
        }}
      >
        <Box
          onClick={e => setUserAnchor(prev => (prev ? null : e.currentTarget))}
          role="button"
          tabIndex={0}
          aria-label="User profile and logout"
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setUserAnchor(prev => (prev ? null : e.currentTarget));
            }
          }}
          sx={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: isMini ? 'center' : 'space-between',
            gap: '6px',
            padding: isMini ? '2px' : '2px 6px',
            borderRadius: '8px',
            cursor: 'pointer',
            transition: 'background-color 150ms ease',
            '&:hover': {
              backgroundColor: 'var(--mui-palette-action-hover)',
            },
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
            <Badge
              overlap="circular"
              badgeContent={<OnlineDot />}
              anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            >
              <Avatar
                alt={displayName}
                sx={{
                  width: 28,
                  height: 28,
                  bgcolor: 'var(--mui-palette-primary-lightOpacity)',
                  color: 'var(--mui-palette-primary-main)',
                  fontWeight: 600,
                  fontSize: '0.75rem',
                }}
              >
                {initials}
              </Avatar>
            </Badge>

            {!isMini && (
              <Typography
                fontWeight={500}
                color="text.primary"
                noWrap
                sx={{ fontSize: '0.875rem', lineHeight: 1.2 }}
              >
                {displayName}
              </Typography>
            )}
          </Box>

          {!isMini && (
            <Tooltip title="Logout">
              <IconButton
                size="small"
                color="error"
                onClick={e => {
                  e.stopPropagation();
                  handleLogout();
                }}
                sx={{ padding: '4px', flexShrink: 0 }}
                aria-label="Logout"
              >
                <i className="ri-logout-box-r-line" style={{ fontSize: '1.125rem' }} />
              </IconButton>
            </Tooltip>
          )}
        </Box>

        <Popper
          open={Boolean(userAnchor)}
          anchorEl={userAnchor}
          placement="top-start"
          transition
          disablePortal={false}
          sx={{ zIndex: 1400 }}
        >
          {({ TransitionProps }) => (
            <Grow {...TransitionProps} style={{ transformOrigin: 'left bottom' }}>
              <Paper
                sx={{
                  minWidth: 200,
                  mb: '8px',
                  boxShadow:
                    settings.skin === 'bordered' ? 'none' : 'var(--mui-customShadows-lg)',
                  ...(settings.skin === 'bordered' && {
                    border: '1px solid var(--mui-palette-divider)',
                  }),
                }}
              >
                <ClickAwayListener onClickAway={() => setUserAnchor(null)}>
                  <MenuList>
                    <MenuItem onClick={() => setUserAnchor(null)}>
                      <ListItemIcon>
                        <i className="ri-user-3-line" />
                      </ListItemIcon>
                      <ListItemText>My Profile</ListItemText>
                    </MenuItem>

                    <MenuItem
                      onClick={() => {
                        updateSettings({ mode: settings.mode === 'light' ? 'dark' : 'light' });
                        setUserAnchor(null);
                      }}
                    >
                      <ListItemIcon>
                        <i className={settings.mode === 'dark' ? 'ri-sun-line' : 'ri-moon-clear-line'} />
                      </ListItemIcon>
                      <ListItemText>
                        {settings.mode === 'dark' ? 'Light Mode' : 'Dark Mode'}
                      </ListItemText>
                    </MenuItem>

                    <Divider sx={{ my: '4px' }} />

                    <Box sx={{ paddingBlock: '6px', paddingInline: '12px' }}>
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
  );

  if (isLgDown) {
    return (
      <Drawer
        open={mobileOpen}
        onClose={onMobileClose}
        ModalProps={{ keepMounted: true }}
        PaperProps={{
          sx: {
            width: 216,
            border: 'none',
            backgroundColor: 'var(--mui-palette-background-default)',
          },
        }}
      >
        {sidebarContent}
      </Drawer>
    );
  }

  return (
    <Box
      component="aside"
      sx={{
        width: isCollapsed ? 68 : 216,
        flexShrink: 0,
        transition: 'width 300ms ease-in-out',
        position: 'relative',
        zIndex: 'var(--drawer-z-index)',
      }}
    >
      <Box
        sx={{
          position: 'fixed',
          top: 0,
          bottom: 0,
          insetInlineStart: 0,
          zIndex: 'var(--drawer-z-index)',
        }}
      >
        {sidebarContent}
      </Box>
    </Box>
  );
}
