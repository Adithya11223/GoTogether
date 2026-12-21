export interface AppPalette {
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  mintHighlight: string;

  amberBike: string;
  onAmberBike: string;
  amberContainer: string;
  onAmberContainer: string;

  surface: string;
  onSurface: string;
  surfaceCard: string;
  onSurfaceCard: string;
  surfaceMuted: string;
  onSurfaceMuted: string;
  onSurfaceVariant: string;

  outline: string;
  outlineVariant: string;

  success: string;
  onSuccess: string;
  successContainer: string;
  onSuccessContainer: string;

  warning: string;
  onWarning: string;
  warningContainer: string;
  onWarningContainer: string;

  error: string;
  onError: string;
  errorContainer: string;
  onErrorContainer: string;
}

export const LightPalette: AppPalette = {
  primary: '#E03A3F',
  onPrimary: '#FFFFFF',
  primaryContainer: '#FDF0F0',
  onPrimaryContainer: '#7A181B',
  mintHighlight: '#16A34A',

  amberBike: '#C27803',
  onAmberBike: '#FFFFFF',
  amberContainer: '#FBF4E6',
  onAmberContainer: '#5C3800',

  surface: '#F6F6F7',
  onSurface: '#111113',
  surfaceCard: '#FFFFFF',
  onSurfaceCard: '#111113',
  surfaceMuted: '#EFEFF2',
  onSurfaceMuted: '#2C2C32',
  onSurfaceVariant: '#63636B',

  outline: '#D1D1D6',
  outlineVariant: '#E6E6EA',

  success: '#15803D',
  onSuccess: '#FFFFFF',
  successContainer: '#ECFDF3',
  onSuccessContainer: '#14532D',

  warning: '#B45309',
  onWarning: '#FFFFFF',
  warningContainer: '#FEF7EA',
  onWarningContainer: '#683504',

  error: '#C62828',
  onError: '#FFFFFF',
  errorContainer: '#FDECEC',
  onErrorContainer: '#6F1212',
};

export const DarkPalette: AppPalette = {
  primary: '#FA4E53',
  onPrimary: '#FFFFFF',
  primaryContainer: '#2C1415',
  onPrimaryContainer: '#FFD1D2',
  mintHighlight: '#22C55E',

  amberBike: '#E5A93C',
  onAmberBike: '#231500',
  amberContainer: '#2A2112',
  onAmberContainer: '#F5D99D',

  surface: '#09090B',
  onSurface: '#F4F4F5',
  surfaceCard: '#141417',
  onSurfaceCard: '#F4F4F5',
  surfaceMuted: '#1F1F24',
  onSurfaceMuted: '#E4E4E7',
  onSurfaceVariant: '#9CA3AF',

  outline: '#323238',
  outlineVariant: '#232329',

  success: '#22C55E',
  onSuccess: '#042412',
  successContainer: '#102618',
  onSuccessContainer: '#BBF7D0',

  warning: '#F59E0B',
  onWarning: '#231500',
  warningContainer: '#2A2112',
  onWarningContainer: '#FDE68A',

  error: '#F87171',
  onError: '#2B0808',
  errorContainer: '#2C1416',
  onErrorContainer: '#FECACA',
};

/** Default light palette export (backwards compatible across screens). */
export const Palette = LightPalette;

export const Colors = {
  light: {
    text: LightPalette.onSurface,
    background: LightPalette.surface,
    backgroundElement: LightPalette.surfaceMuted,
    backgroundSelected: LightPalette.primaryContainer,
    textSecondary: LightPalette.onSurfaceVariant,
  },
  dark: {
    text: DarkPalette.onSurface,
    background: DarkPalette.surface,
    backgroundElement: DarkPalette.surfaceMuted,
    backgroundSelected: DarkPalette.primaryContainer,
    textSecondary: DarkPalette.onSurfaceVariant,
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const FontFamily = {
  regular: 'PlusJakartaSans_400Regular',
  semiBold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  monoSemiBold: 'FiraCode_600SemiBold',
} as const;

/** Exact brand identity colors sampled directly from assets/images/gotogether-icon.png */
export const BrandIdentity = {
  red: '#FA4E53',
  white: '#FFFFFF',
  darkInk: '#0F172A',
  iconBackground: '#000000',
} as const;

/** Backwards-compatible font mapping used by starter template helpers */
export const Fonts = {
  sans: FontFamily.regular,
  serif: FontFamily.regular,
  rounded: FontFamily.semiBold,
  mono: FontFamily.monoSemiBold,
} as const;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  pageX: 16,
  navClearance: 108,
  // Backwards-compatible aliases used by template helpers
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const Radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  full: 9999,
} as const;

export const Shadow = {
  card: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
  },
  cta: {
    shadowColor: '#E03A3F',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 14,
    elevation: 5,
  },
  nav: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.09,
    shadowRadius: 20,
    elevation: 10,
  },
} as const;

export const BottomTabInset = 92;
export const MaxContentWidth = 480;
