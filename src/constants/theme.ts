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
  primary: '#2874F0',
  onPrimary: '#FFFFFF',
  primaryContainer: '#E0ECFF',
  onPrimaryContainer: '#0B2E6B',
  mintHighlight: '#16A34A',

  amberBike: '#FF9F00',
  onAmberBike: '#2B1800',
  amberContainer: '#FFF3D1',
  onAmberContainer: '#4D2A00',

  surface: '#F1F5FF',
  onSurface: '#0F172A',
  surfaceCard: '#FFFFFF',
  onSurfaceCard: '#0F172A',
  surfaceMuted: '#E6ECF7',
  onSurfaceMuted: '#26324A',
  onSurfaceVariant: '#44536E',

  outline: '#B8C6DF',
  outlineVariant: '#D6E0F0',

  success: '#059669',
  onSuccess: '#FFFFFF',
  successContainer: '#D1FAE5',
  onSuccessContainer: '#064E3B',

  warning: '#D97706',
  onWarning: '#FFFFFF',
  warningContainer: '#FFF3D1',
  onWarningContainer: '#4D2A00',

  error: '#DC2626',
  onError: '#FFFFFF',
  errorContainer: '#FEE2E2',
  onErrorContainer: '#7F1D1D',
};

export const DarkPalette: AppPalette = {
  primary: '#4D94FF',
  onPrimary: '#05193B',
  primaryContainer: '#102C5C',
  onPrimaryContainer: '#CFE2FF',
  mintHighlight: '#22C55E',

  amberBike: '#FFB020',
  onAmberBike: '#2B1800',
  amberContainer: '#3E2B07',
  onAmberContainer: '#FFE49E',

  surface: '#0A0F1D',
  onSurface: '#F1F5FF',
  surfaceCard: '#121A2E',
  onSurfaceCard: '#F1F5FF',
  surfaceMuted: '#1B2742',
  onSurfaceMuted: '#DCE6F8',
  onSurfaceVariant: '#98AACB',

  outline: '#334466',
  outlineVariant: '#22304D',

  success: '#22C55E',
  onSuccess: '#042412',
  successContainer: '#0A3622',
  onSuccessContainer: '#BBF7D0',

  warning: '#F59E0B',
  onWarning: '#291700',
  warningContainer: '#3E2B07',
  onWarningContainer: '#FFE49E',

  error: '#F87171',
  onError: '#2B0808',
  errorContainer: '#42151B',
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
    shadowColor: '#2874F0',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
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
