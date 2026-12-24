export const colors = {
  light: {
    bg: '#F5F3EB',
    surface: '#FFFEFA',
    surface2: '#ECEFE5',
    text: '#202820',
    textSecondary: '#5F685F',
    border: '#DFE2D7',
    borderStrong: '#788277',
    primary: '#164534',
    primaryButton: '#164534',
    primaryButtonForeground: '#FFFEFA',
    secondary: '#245B46',
    sage: '#A9BBA6',
    gold: '#D2AD72',
    copper: '#B97849',
    copperText: '#8C5229',
    success: '#287653',
    warning: '#8F5722',
    danger: '#A9453C',
  },
  dark: {
    bg: '#101A16',
    surface: '#17241E',
    surface2: '#1D2D25',
    text: '#F1F0E8',
    textSecondary: '#B0B9AF',
    border: '#304137',
    borderStrong: '#5E7466',
    primary: '#A9C7A9',
    primaryButton: '#D8B979',
    primaryButtonForeground: '#101A16',
    secondary: '#245B46',
    gold: '#D8B979',
    success: '#79B994',
    warning: '#D6A16C',
    danger: '#DC8277',
  },
} as const;

export const radius = {
  sm: '8px',
  md: '12px',
  lg: '16px',
  xl: '22px',
  full: '9999px',
} as const;

export const spacing = {
  1: '0.25rem',
  2: '0.5rem',
  3: '0.75rem',
  4: '1rem',
  5: '1.25rem',
  6: '1.5rem',
  8: '2rem',
  10: '2.5rem',
  12: '3rem',
  16: '4rem',
  20: '5rem',
} as const;

export const motion = {
  duration: {
    fast: 150,
    base: 200,
    slow: 250,
  },
  easing: {
    standard: 'cubic-bezier(0.2, 0, 0, 1)',
    out: 'cubic-bezier(0, 0, 0.2, 1)',
  },
} as const;

export const typography = {
  fontFamily: {
    sans: "'Inter', ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    mono: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  },
  scale: {
    xs: '0.75rem',
    sm: '0.875rem',
    base: '1rem',
    lg: '1.125rem',
    xl: '1.25rem',
    '2xl': '1.5rem',
    '3xl': '1.875rem',
    '4xl': '2.375rem',
    '5xl': '3.25rem',
  },
} as const;

export const shadows = {
  light: {
    xs: '0 1px 2px rgba(22, 40, 32, 0.05)',
    sm: '0 2px 8px rgba(22, 40, 32, 0.06)',
    md: '0 8px 24px rgba(22, 40, 32, 0.08)',
    lg: '0 18px 40px rgba(22, 40, 32, 0.12)',
  },
  dark: {
    xs: '0 1px 2px rgba(0, 0, 0, 0.25)',
    sm: '0 4px 12px rgba(0, 0, 0, 0.3)',
    md: '0 10px 28px rgba(0, 0, 0, 0.38)',
    lg: '0 22px 48px rgba(0, 0, 0, 0.48)',
  },
} as const;

export type ThemeMode = 'light' | 'dark';
