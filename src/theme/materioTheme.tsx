'use client';

import { createTheme, lighten, darken, type ThemeOptions } from '@mui/material/styles';

declare module '@mui/material/styles' {
  interface Palette {
    customColors: {
      bodyBg: string;
      chatBg: string;
      greyLightBg: string;
      inputBorder: string;
      tableHeaderBg: string;
      tooltipText: string;
      trackBg: string;
    };
  }
  interface PaletteOptions {
    customColors?: {
      bodyBg: string;
      chatBg: string;
      greyLightBg: string;
      inputBorder: string;
      tableHeaderBg: string;
      tooltipText: string;
      trackBg: string;
    };
  }
  interface PaletteColor {
    lighterOpacity?: string;
    lightOpacity?: string;
    mainOpacity?: string;
    darkOpacity?: string;
    darkerOpacity?: string;
  }
  interface SimplePaletteColorOptions {
    lighterOpacity?: string;
    lightOpacity?: string;
    mainOpacity?: string;
    darkOpacity?: string;
    darkerOpacity?: string;
  }
  interface Theme {
    customShadows: {
      xs: string;
      sm: string;
      md: string;
      lg: string;
      xl: string;
    };
    mainColorChannels: {
      light: string;
      dark: string;
      lightShadow: string;
      darkShadow: string;
    };
  }
  interface ThemeOptions {
    customShadows?: {
      xs: string;
      sm: string;
      md: string;
      lg: string;
      xl: string;
    };
    mainColorChannels?: {
      light: string;
      dark: string;
      lightShadow: string;
      darkShadow: string;
    };
  }
}

declare module '@mui/material/Chip' {
  interface ChipPropsVariantOverrides {
    tonal: true;
  }
}

const buildShadows = (mode: 'light' | 'dark'): ThemeOptions['shadows'] => {
  const ch = `var(--mui-mainColorChannels-${mode}Shadow)`;
  return [
    'none',
    `0px 2px 1px -1px rgb(${ch} / 0.2),0px 1px 1px 0px rgb(${ch} / 0.14),0px 1px 3px 0px rgb(${ch} / 0.12)`,
    `0px 3px 1px -2px rgb(${ch} / 0.2),0px 2px 2px 0px rgb(${ch} / 0.14),0px 1px 5px 0px rgb(${ch} / 0.12)`,
    `0px 3px 3px -2px rgb(${ch} / 0.2),0px 3px 4px 0px rgb(${ch} / 0.14),0px 1px 8px 0px rgb(${ch} / 0.12)`,
    `0px 2px 4px -1px rgb(${ch} / 0.2),0px 4px 5px 0px rgb(${ch} / 0.14),0px 1px 10px 0px rgb(${ch} / 0.12)`,
    `0px 3px 5px -1px rgb(${ch} / 0.2),0px 5px 8px 0px rgb(${ch} / 0.14),0px 1px 14px 0px rgb(${ch} / 0.12)`,
    `0px 3px 5px -1px rgb(${ch} / 0.2),0px 6px 10px 0px rgb(${ch} / 0.14),0px 1px 18px 0px rgb(${ch} / 0.12)`,
    `0px 4px 5px -2px rgb(${ch} / 0.2),0px 7px 10px 1px rgb(${ch} / 0.14),0px 2px 16px 1px rgb(${ch} / 0.12)`,
    `0px 5px 5px -3px rgb(${ch} / 0.2),0px 8px 10px 1px rgb(${ch} / 0.14),0px 3px 14px 2px rgb(${ch} / 0.12)`,
    `0px 5px 6px -3px rgb(${ch} / 0.2),0px 9px 12px 1px rgb(${ch} / 0.14),0px 3px 16px 2px rgb(${ch} / 0.12)`,
    `0px 6px 6px -3px rgb(${ch} / 0.2),0px 10px 14px 1px rgb(${ch} / 0.14),0px 4px 18px 3px rgb(${ch} / 0.12)`,
    `0px 6px 7px -4px rgb(${ch} / 0.2),0px 11px 15px 1px rgb(${ch} / 0.14),0px 4px 20px 3px rgb(${ch} / 0.12)`,
    `0px 7px 8px -4px rgb(${ch} / 0.2),0px 12px 17px 2px rgb(${ch} / 0.14),0px 5px 22px 4px rgb(${ch} / 0.12)`,
    `0px 7px 8px -4px rgb(${ch} / 0.2),0px 13px 19px 2px rgb(${ch} / 0.14),0px 5px 24px 4px rgb(${ch} / 0.12)`,
    `0px 7px 9px -4px rgb(${ch} / 0.2),0px 14px 21px 2px rgb(${ch} / 0.14),0px 5px 26px 4px rgb(${ch} / 0.12)`,
    `0px 8px 9px -5px rgb(${ch} / 0.2),0px 15px 22px 2px rgb(${ch} / 0.14),0px 6px 28px 5px rgb(${ch} / 0.12)`,
    `0px 8px 10px -5px rgb(${ch} / 0.2),0px 16px 24px 2px rgb(${ch} / 0.14),0px 6px 30px 5px rgb(${ch} / 0.12)`,
    `0px 8px 11px -5px rgb(${ch} / 0.2),0px 17px 26px 2px rgb(${ch} / 0.14),0px 6px 32px 5px rgb(${ch} / 0.12)`,
    `0px 9px 11px -5px rgb(${ch} / 0.2),0px 18px 28px 2px rgb(${ch} / 0.14),0px 7px 34px 6px rgb(${ch} / 0.12)`,
    `0px 9px 12px -6px rgb(${ch} / 0.2),0px 19px 29px 2px rgb(${ch} / 0.14),0px 7px 36px 6px rgb(${ch} / 0.12)`,
    `0px 10px 13px -6px rgb(${ch} / 0.2),0px 20px 31px 3px rgb(${ch} / 0.14),0px 8px 38px 7px rgb(${ch} / 0.12)`,
    `0px 10px 13px -6px rgb(${ch} / 0.2),0px 21px 33px 3px rgb(${ch} / 0.14),0px 8px 40px 7px rgb(${ch} / 0.12)`,
    `0px 10px 14px -6px rgb(${ch} / 0.2),0px 22px 35px 3px rgb(${ch} / 0.14),0px 8px 42px 7px rgb(${ch} / 0.12)`,
    `0px 11px 14px -7px rgb(${ch} / 0.2),0px 23px 36px 3px rgb(${ch} / 0.14),0px 9px 44px 8px rgb(${ch} / 0.12)`,
    `0px 11px 15px -7px rgb(${ch} / 0.2),0px 24px 38px 3px rgb(${ch} / 0.14),0px 9px 46px 8px rgb(${ch} / 0.12)`,
  ];
};

const buildCustomShadows = (mode: 'light' | 'dark') => {
  const ch = `var(--mui-mainColorChannels-${mode}Shadow)`;
  return {
    xs: `0px 2px 4px rgb(${ch} / ${mode === 'light' ? 0.16 : 0.2})`,
    sm: `0px 3px 6px rgb(${ch} / ${mode === 'light' ? 0.18 : 0.22})`,
    md: `0px 4px 10px rgb(${ch} / ${mode === 'light' ? 0.2 : 0.24})`,
    lg: `0px 6px 16px rgb(${ch} / ${mode === 'light' ? 0.22 : 0.26})`,
    xl: `0px 8px 28px rgb(${ch} / ${mode === 'light' ? 0.24 : 0.28})`,
  };
};

const buildColorSchemes = (skin: 'default' | 'bordered', primaryColor: string) => ({
  light: {
    palette: {
      primary: {
        main: primaryColor,
        light: lighten(primaryColor, 0.2),
        dark: darken(primaryColor, 0.1),
        contrastText: '#fff',
        lighterOpacity: 'rgb(var(--mui-palette-primary-mainChannel) / 0.08)',
        lightOpacity: 'rgb(var(--mui-palette-primary-mainChannel) / 0.16)',
        mainOpacity: 'rgb(var(--mui-palette-primary-mainChannel) / 0.24)',
        darkOpacity: 'rgb(var(--mui-palette-primary-mainChannel) / 0.32)',
        darkerOpacity: 'rgb(var(--mui-palette-primary-mainChannel) / 0.38)',
      },
      secondary: {
        main: '#8A8D93',
        light: '#A1A4A9',
        dark: '#7C7F84',
        contrastText: '#fff',
        lighterOpacity: 'rgb(var(--mui-palette-secondary-mainChannel) / 0.08)',
        lightOpacity: 'rgb(var(--mui-palette-secondary-mainChannel) / 0.16)',
        mainOpacity: 'rgb(var(--mui-palette-secondary-mainChannel) / 0.24)',
        darkOpacity: 'rgb(var(--mui-palette-secondary-mainChannel) / 0.32)',
        darkerOpacity: 'rgb(var(--mui-palette-secondary-mainChannel) / 0.38)',
      },
      error: {
        main: '#FF4C51',
        light: '#FF7074',
        dark: '#E64449',
        contrastText: '#fff',
        lighterOpacity: 'rgb(var(--mui-palette-error-mainChannel) / 0.08)',
        lightOpacity: 'rgb(var(--mui-palette-error-mainChannel) / 0.16)',
        mainOpacity: 'rgb(var(--mui-palette-error-mainChannel) / 0.24)',
        darkOpacity: 'rgb(var(--mui-palette-error-mainChannel) / 0.32)',
        darkerOpacity: 'rgb(var(--mui-palette-error-mainChannel) / 0.38)',
      },
      warning: {
        main: '#FFB400',
        light: '#FFC333',
        dark: '#E6A200',
        contrastText: '#fff',
        lighterOpacity: 'rgb(var(--mui-palette-warning-mainChannel) / 0.08)',
        lightOpacity: 'rgb(var(--mui-palette-warning-mainChannel) / 0.16)',
        mainOpacity: 'rgb(var(--mui-palette-warning-mainChannel) / 0.24)',
        darkOpacity: 'rgb(var(--mui-palette-warning-mainChannel) / 0.32)',
        darkerOpacity: 'rgb(var(--mui-palette-warning-mainChannel) / 0.38)',
      },
      info: {
        main: '#16B1FF',
        light: '#45C1FF',
        dark: '#149FE6',
        contrastText: '#fff',
        lighterOpacity: 'rgb(var(--mui-palette-info-mainChannel) / 0.08)',
        lightOpacity: 'rgb(var(--mui-palette-info-mainChannel) / 0.16)',
        mainOpacity: 'rgb(var(--mui-palette-info-mainChannel) / 0.24)',
        darkOpacity: 'rgb(var(--mui-palette-info-mainChannel) / 0.32)',
        darkerOpacity: 'rgb(var(--mui-palette-info-mainChannel) / 0.38)',
      },
      success: {
        main: '#56CA00',
        light: '#78D533',
        dark: '#4DB600',
        contrastText: '#fff',
        lighterOpacity: 'rgb(var(--mui-palette-success-mainChannel) / 0.08)',
        lightOpacity: 'rgb(var(--mui-palette-success-mainChannel) / 0.16)',
        mainOpacity: 'rgb(var(--mui-palette-success-mainChannel) / 0.24)',
        darkOpacity: 'rgb(var(--mui-palette-success-mainChannel) / 0.32)',
        darkerOpacity: 'rgb(var(--mui-palette-success-mainChannel) / 0.38)',
      },
      text: {
        primary: 'rgb(var(--mui-mainColorChannels-light) / 0.9)',
        secondary: 'rgb(var(--mui-mainColorChannels-light) / 0.7)',
        disabled: 'rgb(var(--mui-mainColorChannels-light) / 0.4)',
      },
      divider: 'rgb(var(--mui-mainColorChannels-light) / 0.12)',
      background: {
        default: skin === 'bordered' ? '#FFFFFF' : '#F4F5FA',
        paper: '#FFFFFF',
      },
      action: {
        active: 'rgb(var(--mui-mainColorChannels-light) / 0.6)',
        hover: 'rgb(var(--mui-mainColorChannels-light) / 0.04)',
        selected: 'rgb(var(--mui-mainColorChannels-light) / 0.08)',
        disabled: 'rgb(var(--mui-mainColorChannels-light) / 0.3)',
        disabledBackground: 'rgb(var(--mui-mainColorChannels-light) / 0.12)',
        focus: 'rgb(var(--mui-mainColorChannels-light) / 0.1)',
        focusOpacity: 0.1,
      },
      customColors: {
        bodyBg: '#F4F5FA',
        chatBg: '#F7F6FA',
        greyLightBg: '#FAFAFA',
        inputBorder: 'rgb(var(--mui-mainColorChannels-light) / 0.22)',
        tableHeaderBg: '#F6F7FB',
        tooltipText: '#FFFFFF',
        trackBg: '#F0F2F8',
      },
    },
  },
  dark: {
    palette: {
      primary: {
        main: primaryColor,
        light: lighten(primaryColor, 0.2),
        dark: darken(primaryColor, 0.1),
        contrastText: '#fff',
        lighterOpacity: 'rgb(var(--mui-palette-primary-mainChannel) / 0.08)',
        lightOpacity: 'rgb(var(--mui-palette-primary-mainChannel) / 0.16)',
        mainOpacity: 'rgb(var(--mui-palette-primary-mainChannel) / 0.24)',
        darkOpacity: 'rgb(var(--mui-palette-primary-mainChannel) / 0.32)',
        darkerOpacity: 'rgb(var(--mui-palette-primary-mainChannel) / 0.38)',
      },
      secondary: {
        main: '#8A8D93',
        light: '#A1A4A9',
        dark: '#7C7F84',
        contrastText: '#fff',
        lighterOpacity: 'rgb(var(--mui-palette-secondary-mainChannel) / 0.08)',
        lightOpacity: 'rgb(var(--mui-palette-secondary-mainChannel) / 0.16)',
        mainOpacity: 'rgb(var(--mui-palette-secondary-mainChannel) / 0.24)',
        darkOpacity: 'rgb(var(--mui-palette-secondary-mainChannel) / 0.32)',
        darkerOpacity: 'rgb(var(--mui-palette-secondary-mainChannel) / 0.38)',
      },
      error: {
        main: '#FF4C51',
        light: '#FF7074',
        dark: '#E64449',
        contrastText: '#fff',
        lighterOpacity: 'rgb(var(--mui-palette-error-mainChannel) / 0.08)',
        lightOpacity: 'rgb(var(--mui-palette-error-mainChannel) / 0.16)',
        mainOpacity: 'rgb(var(--mui-palette-error-mainChannel) / 0.24)',
        darkOpacity: 'rgb(var(--mui-palette-error-mainChannel) / 0.32)',
        darkerOpacity: 'rgb(var(--mui-palette-error-mainChannel) / 0.38)',
      },
      warning: {
        main: '#FFB400',
        light: '#FFC333',
        dark: '#E6A200',
        contrastText: '#fff',
        lighterOpacity: 'rgb(var(--mui-palette-warning-mainChannel) / 0.08)',
        lightOpacity: 'rgb(var(--mui-palette-warning-mainChannel) / 0.16)',
        mainOpacity: 'rgb(var(--mui-palette-warning-mainChannel) / 0.24)',
        darkOpacity: 'rgb(var(--mui-palette-warning-mainChannel) / 0.32)',
        darkerOpacity: 'rgb(var(--mui-palette-warning-mainChannel) / 0.38)',
      },
      info: {
        main: '#16B1FF',
        light: '#45C1FF',
        dark: '#149FE6',
        contrastText: '#fff',
        lighterOpacity: 'rgb(var(--mui-palette-info-mainChannel) / 0.08)',
        lightOpacity: 'rgb(var(--mui-palette-info-mainChannel) / 0.16)',
        mainOpacity: 'rgb(var(--mui-palette-info-mainChannel) / 0.24)',
        darkOpacity: 'rgb(var(--mui-palette-info-mainChannel) / 0.32)',
        darkerOpacity: 'rgb(var(--mui-palette-info-mainChannel) / 0.38)',
      },
      success: {
        main: '#56CA00',
        light: '#78D533',
        dark: '#4DB600',
        contrastText: '#fff',
        lighterOpacity: 'rgb(var(--mui-palette-success-mainChannel) / 0.08)',
        lightOpacity: 'rgb(var(--mui-palette-success-mainChannel) / 0.16)',
        mainOpacity: 'rgb(var(--mui-palette-success-mainChannel) / 0.24)',
        darkOpacity: 'rgb(var(--mui-palette-success-mainChannel) / 0.32)',
        darkerOpacity: 'rgb(var(--mui-palette-success-mainChannel) / 0.38)',
      },
      text: {
        primary: 'rgb(var(--mui-mainColorChannels-dark) / 0.9)',
        secondary: 'rgb(var(--mui-mainColorChannels-dark) / 0.7)',
        disabled: 'rgb(var(--mui-mainColorChannels-dark) / 0.4)',
      },
      divider: 'rgb(var(--mui-mainColorChannels-dark) / 0.12)',
      background: {
        default: skin === 'bordered' ? '#312D4B' : '#28243D',
        paper: '#312D4B',
      },
      action: {
        active: 'rgb(var(--mui-mainColorChannels-dark) / 0.6)',
        hover: 'rgb(var(--mui-mainColorChannels-dark) / 0.04)',
        selected: 'rgb(var(--mui-mainColorChannels-dark) / 0.08)',
        disabled: 'rgb(var(--mui-mainColorChannels-dark) / 0.3)',
        disabledBackground: 'rgb(var(--mui-mainColorChannels-dark) / 0.12)',
        focus: 'rgb(var(--mui-mainColorChannels-dark) / 0.1)',
        focusOpacity: 0.1,
      },
      customColors: {
        bodyBg: '#28243D',
        chatBg: '#373452',
        greyLightBg: '#373350',
        inputBorder: 'rgb(var(--mui-mainColorChannels-dark) / 0.22)',
        tableHeaderBg: '#3D3759',
        tooltipText: '#312D4B',
        trackBg: '#474360',
      },
    },
  },
});

const tonalVariants = (color: 'primary' | 'secondary' | 'error' | 'warning' | 'info' | 'success') => ({
  props: { variant: 'tonal' as const, color },
  style: {
    backgroundColor: `var(--mui-palette-${color}-lightOpacity)`,
    color: `var(--mui-palette-${color}-main)`,
    '&.MuiChip-clickable:hover': {
      backgroundColor: `var(--mui-palette-${color}-main)`,
      color: 'var(--mui-palette-common-white)',
    },
  },
});

export function createMaterioTheme(mode: 'light' | 'dark', skin: 'default' | 'bordered', primaryColor: string) {
  return createTheme({
    cssVariables: {
      colorSchemeSelector: 'data',
    },
    colorSchemes: buildColorSchemes(skin, primaryColor),
    spacing: (factor: number) => `${0.25 * factor}rem`,
    shape: {
      borderRadius: 6,
    },
    shadows: buildShadows(mode),
    customShadows: buildCustomShadows(mode),
    mainColorChannels: {
      light: '46 38 61',
      dark: '231 227 252',
      lightShadow: '46 38 61',
      darkShadow: '19 17 32',
    },
    typography: {
      fontFamily:
        'Inter, sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
      fontSize: 13.125,
      h1: { fontSize: '2.875rem', fontWeight: 500, lineHeight: 1.478261 },
      h2: { fontSize: '2.375rem', fontWeight: 500, lineHeight: 1.47368421 },
      h3: { fontSize: '1.75rem', fontWeight: 500, lineHeight: 1.5 },
      h4: { fontSize: '1.5rem', fontWeight: 500, lineHeight: 1.58334 },
      h5: { fontSize: '1.125rem', fontWeight: 500, lineHeight: 1.5556 },
      h6: { fontSize: '0.9375rem', fontWeight: 500, lineHeight: 1.46667 },
      subtitle1: { fontSize: '0.9375rem', lineHeight: 1.46667 },
      subtitle2: { fontSize: '0.8125rem', fontWeight: 400, lineHeight: 1.53846154 },
      body1: { fontSize: '0.9375rem', lineHeight: 1.46667 },
      body2: { fontSize: '0.8125rem', lineHeight: 1.53846154 },
      button: { fontSize: '0.9375rem', lineHeight: 1.46667, textTransform: 'none' },
      caption: { fontSize: '0.8125rem', lineHeight: 1.38462, letterSpacing: '0.4px' },
      overline: { fontSize: '0.75rem', lineHeight: 1.16667, letterSpacing: '0.8px' },
    },
    components: {
      MuiCard: {
        defaultProps: skin === 'bordered' ? { variant: 'outlined' } : {},
        styleOverrides: {
          root: ({ ownerState }) => ({
            borderRadius: 'var(--mui-shape-borderRadius, 6px)',
            ...(ownerState.variant !== 'outlined' && {
              boxShadow: 'var(--mui-customShadows-md)',
            }),
          }),
        },
      },
      MuiCardHeader: {
        styleOverrides: {
          root: ({ theme }) => ({
            padding: theme.spacing(5),
            '& + .MuiCardContent-root, & + .MuiCardActions-root': {
              paddingBlockStart: 0,
            },
          }),
          title: {
            fontSize: '1.125rem',
            fontWeight: 500,
            lineHeight: 1.5556,
            color: 'var(--mui-palette-text-primary)',
          },
          subheader: ({ theme }) => ({
            ...theme.typography.subtitle1,
            color: 'rgb(var(--mui-palette-text-primaryChannel) / 0.55)',
          }),
        },
      },
      MuiCardContent: {
        styleOverrides: {
          root: ({ theme }) => ({
            padding: theme.spacing(5),
            color: 'var(--mui-palette-text-secondary)',
            '&:last-child': {
              paddingBlockEnd: theme.spacing(5),
            },
          }),
        },
      },
      MuiButton: {
        styleOverrides: {
          root: ({ theme, ownerState }) => ({
            borderRadius: '6px',
            ...(ownerState.variant === 'contained' && {
              boxShadow: 'var(--mui-customShadows-xs)',
            }),
            ...(ownerState.size === 'small' && {
              padding: theme.spacing(1.75, 3.5),
              fontSize: '0.8125rem',
              lineHeight: 1.38462,
            }),
          }),
        },
      },
      MuiChip: {
        styleOverrides: {
          root: ({ ownerState, theme }) => ({
            ...theme.typography.body2,
            fontWeight: 500,
            variants: [
              tonalVariants('primary'),
              tonalVariants('secondary'),
              tonalVariants('error'),
              tonalVariants('warning'),
              tonalVariants('info'),
              tonalVariants('success'),
            ],
          }),
          label: ({ ownerState, theme }) => ({
            paddingInline: ownerState.size === 'small' ? theme.spacing(3) : theme.spacing(4),
          }),
        },
      },
      MuiCheckbox: {
        defaultProps: {
          icon: (
            <svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path
                d="M8 4h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4Z"
                stroke="var(--mui-palette-text-secondary)"
                strokeWidth="2"
              />
            </svg>
          ),
          indeterminateIcon: (
            <svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M3 8a5 5 0 0 1 5-5h8a5 5 0 0 1 5 5v8a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5V8Z" fill="currentColor" />
              <path d="M8.5 11.5h7v1h-7v-1Z" fill="var(--mui-palette-common-white)" />
            </svg>
          ),
          checkedIcon: (
            <svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M3 8a5 5 0 0 1 5-5h8a5 5 0 0 1 5 5v8a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5V8Z" fill="currentColor" />
              <path
                d="m11 13.586 4.596-4.597.707.707L11 15l-3.182-3.182.707-.707L11 13.586Z"
                fill="var(--mui-palette-common-white)"
              />
            </svg>
          ),
        },
        styleOverrides: {
          root: ({ theme, ownerState }) => ({
            ...(ownerState.size === 'small'
              ? { padding: theme.spacing(1), '& svg': { fontSize: '1.25rem' } }
              : { padding: theme.spacing(1.5), '& svg': { fontSize: '1.5rem' } }),
          }),
        },
      },
      MuiIconButton: {
        styleOverrides: {
          root: {
            '& i, & svg': { fontSize: 'inherit' },
          },
          sizeSmall: ({ theme }) => ({ padding: theme.spacing(1.75), fontSize: '1.25rem' }),
          sizeMedium: ({ theme }) => ({ padding: theme.spacing(2), fontSize: '1.375rem' }),
          sizeLarge: ({ theme }) => ({ padding: theme.spacing(2.25), fontSize: '1.5rem' }),
        },
      },
      MuiMenu: {
        styleOverrides: {
          paper: ({ theme }) => ({
            marginBlockStart: theme.spacing(0.5),
            boxShadow: skin === 'bordered' ? 'none' : 'var(--mui-customShadows-lg)',
            ...(skin === 'bordered' && { border: '1px solid var(--mui-palette-divider)' }),
          }),
        },
      },
      MuiMenuItem: {
        styleOverrides: {
          root: ({ theme }) => ({
            paddingBlock: theme.spacing(2),
            color: 'var(--mui-palette-text-primary)',
            '& i, & svg': { fontSize: '1.375rem' },
            '&.Mui-selected': {
              backgroundColor: 'var(--mui-palette-primary-lightOpacity)',
              color: 'var(--mui-palette-primary-main)',
              '&:hover, &.Mui-focused': {
                backgroundColor: 'var(--mui-palette-primary-mainOpacity)',
              },
            },
          }),
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            '&:not(.Mui-focused):not(.Mui-error):not(.Mui-disabled):hover .MuiOutlinedInput-notchedOutline': {
              borderColor: 'var(--mui-palette-action-active)',
            },
            '& .MuiOutlinedInput-notchedOutline': {
              borderColor: 'var(--mui-palette-customColors-inputBorder)',
            },
          },
        },
      },
      MuiTablePagination: {
        styleOverrides: {
          toolbar: ({ theme }) => ({
            paddingInlineEnd: `${theme.spacing(3)} !important`,
          }),
          select: ({ theme }) => ({
            ...theme.typography.body1,
            paddingInlineStart: 0,
          }),
          selectLabel: ({ theme }) => ({
            ...theme.typography.body1,
            color: 'var(--mui-palette-text-secondary)',
          }),
          displayedRows: ({ theme }) => ({
            ...theme.typography.body1,
          }),
        },
      },
      MuiTypography: {
        styleOverrides: {
          root: {
            color: 'inherit',
          },
        },
      },
      MuiSkeleton: {
        styleOverrides: {
          root: {
            backgroundColor: `rgb(var(--mui-mainColorChannels-${mode}) / 0.11)`,
          },
        },
      },
    },
  });
}
