export const Palette = {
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
} as const;

export const Colors = {
  light: {
    text: Palette.onSurface,
    background: Palette.surface,
    backgroundElement: Palette.surfaceMuted,
    backgroundSelected: Palette.primaryContainer,
    textSecondary: Palette.onSurfaceVariant,
  },
  dark: {
    text: '#FFFFFF',
    background: '#0B1316',
    backgroundElement: '#162226',
    backgroundSelected: '#004A44',
    textSecondary: '#B2C4C0',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const FontFamily = {
  regular: 'PlusJakartaSans_400Regular',
  semiBold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  monoSemiBold: 'FiraCode_600SemiBold',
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
