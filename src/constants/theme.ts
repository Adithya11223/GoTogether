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
  primary: '#0F766E',
  onPrimary: '#FFFFFF',
  primaryContainer: '#ECF5F3',
  onPrimaryContainer: '#0A3B36',
  mintHighlight: '#15803D',

  amberBike: '#B45309',
  onAmberBike: '#FFFFFF',
  amberContainer: '#FAF3E7',
  onAmberContainer: '#5A3408',

  surface: '#F7F7F8',
  onSurface: '#111113',
  surfaceCard: '#FFFFFF',
  onSurfaceCard: '#111113',
  surfaceMuted: '#EFEFF1',
  onSurfaceMuted: '#2C2C30',
  onSurfaceVariant: '#5E5E66',

  outline: '#D1D1D6',
  outlineVariant: '#E5E5EA',

  success: '#15803D',
  onSuccess: '#FFFFFF',
  successContainer: '#ECFDF3',
  onSuccessContainer: '#14532D',

  warning: '#B45309',
  onWarning: '#FFFFFF',
  warningContainer: '#FAF3E7',
  onWarningContainer: '#5A3408',

  error: '#C62828',
  onError: '#FFFFFF',
  errorContainer: '#FDECEC',
  onErrorContainer: '#6F1212',
};

export const DarkPalette: AppPalette = {
  primary: '#2FB89C',
  onPrimary: '#06241E',
  primaryContainer: '#122623',
  onPrimaryContainer: '#C8EFE6',
  mintHighlight: '#22C55E',

  amberBike: '#E0A83E',
  onAmberBike: '#231500',
  amberContainer: '#262014',
  onAmberContainer: '#F2D8A2',

  surface: '#0B0B0D',
  onSurface: '#F5F5F7',
  surfaceCard: '#151518',
  onSurfaceCard: '#F5F5F7',
  surfaceMuted: '#202024',
  onSurfaceMuted: '#E5E5EA',
  onSurfaceVariant: '#9A9AA3',

  outline: '#34343A',
  outlineVariant: '#25252A',

  success: '#22C55E',
  onSuccess: '#042412',
  successContainer: '#11241A',
  onSuccessContainer: '#BBF7D0',

  warning: '#E0A83E',
  onWarning: '#231500',
  warningContainer: '#262014',
  onWarningContainer: '#F2D8A2',

  error: '#F87171',
  onError: '#2B0808',
  errorContainer: '#2A1617',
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
    shadowColor: '#0F766E',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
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
