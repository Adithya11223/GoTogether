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
  primary: '#006A62',
  onPrimary: '#FFFFFF',
  primaryContainer: '#D8F6EF',
  onPrimaryContainer: '#00201D',
  mintHighlight: '#10B981',

  amberBike: '#F59E0B',
  onAmberBike: '#2A1700',
  amberContainer: '#FFEEDE',
  onAmberContainer: '#472A00',

  surface: '#F4F8FB',
  onSurface: '#0F172A',
  surfaceCard: '#FFFFFF',
  onSurfaceCard: '#0F172A',
  surfaceMuted: '#E9F0F4',
  onSurfaceMuted: '#283331',
  onSurfaceVariant: '#3E4947',

  outline: '#BDC9C6',
  outlineVariant: '#D9E5E2',

  success: '#047857',
  onSuccess: '#FFFFFF',
  successContainer: '#BEFFDB',
  onSuccessContainer: '#003824',

  warning: '#B45309',
  onWarning: '#FFFFFF',
  warningContainer: '#FFEEDE',
  onWarningContainer: '#472A00',

  error: '#BA1A1A',
  onError: '#FFFFFF',
  errorContainer: '#FFEDEA',
  onErrorContainer: '#690005',
};

export const DarkPalette: AppPalette = {
  primary: '#14B8A6',
  onPrimary: '#042622',
  primaryContainer: '#0E3B37',
  onPrimaryContainer: '#B7F4E8',
  mintHighlight: '#34D399',

  amberBike: '#FBBF24',
  onAmberBike: '#291700',
  amberContainer: '#3B2A0C',
  onAmberContainer: '#FDE68A',

  surface: '#0B1316',
  onSurface: '#F1F5F9',
  surfaceCard: '#141F24',
  onSurfaceCard: '#F1F5F9',
  surfaceMuted: '#1E2C33',
  onSurfaceMuted: '#DCE6E4',
  onSurfaceVariant: '#9BB0AC',

  outline: '#3A4D4A',
  outlineVariant: '#26363B',

  success: '#10B981',
  onSuccess: '#04261A',
  successContainer: '#0B3A29',
  onSuccessContainer: '#A7F3D0',

  warning: '#F59E0B',
  onWarning: '#291700',
  warningContainer: '#3B2A0C',
  onWarningContainer: '#FDE68A',

  error: '#F87171',
  onError: '#2A0808',
  errorContainer: '#3F1417',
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
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 16,
    elevation: 2,
  },
  cta: {
    shadowColor: '#006A62',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.24,
    shadowRadius: 18,
    elevation: 6,
  },
  nav: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.1,
    shadowRadius: 24,
    elevation: 10,
  },
} as const;

export const BottomTabInset = 92;
export const MaxContentWidth = 480;
