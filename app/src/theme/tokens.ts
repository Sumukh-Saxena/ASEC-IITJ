/**
 * Shared design tokens for the ASEC app.
 *
 * Every value here already existed in the screens before this module was
 * introduced. Batch 1 only centralises those values so shared controls can use
 * them; non-button styling is left untouched until later batches.
 */
export const colors = {
  // Surfaces
  surface: '#ffffff',
  surfaceMuted: '#f9fafb',
  surfaceSubtle: '#f3f4f6',

  // Text
  textPrimary: '#111827',
  textSecondary: '#374151',
  textMuted: '#4b5563',
  textSubtle: '#6b7280',
  textInverse: '#ffffff',

  // Borders
  border: '#d1d5db',
  borderLight: '#e5e7eb',
  borderStrong: '#9ca3af',

  // Primary blue and its light tint
  primary: '#1d4ed8',
  primaryLight: '#eff6ff',

  // Neutral action surfaces from existing buttons and selected chips
  secondary: '#e5e7eb',
  neutral: '#1f2937',

  // Success
  success: '#166534',
  successLight: '#dcfce7',

  // Destructive
  destructive: '#b91c1c',
  destructiveDark: '#991b1b',
  destructiveDeep: '#7f1d1d',
  destructiveLight: '#fef2f2',
  destructiveLightStrong: '#fee2e2',

  // Warning
  warning: '#92400e',
  warningAccent: '#b45309',
  warningLight: '#fef3c7',
} as const;

export const radii = {
  md: 8,
  lg: 16,
} as const;

export const fontSizes = {
  xs: 12,
  sm: 13,
  md: 14,
  base: 15,
  lg: 16,
  xl: 17,
  '2xl': 18,
  '3xl': 20,
  '4xl': 22,
  '5xl': 24,
  '6xl': 26,
} as const;

export const fontWeights = {
  semibold: '600',
  bold: '700',
} as const;

export const spacing = {
  xs: 4,
  sm: 7,
  md: 8,
  lg: 10,
  xl: 12,
  '2xl': 14,
  '3xl': 16,
  '4xl': 20,
  '5xl': 24,
  '6xl': 32,
  '7xl': 40,
} as const;

export const opacity = {
  pressed: 0.85,
  disabled: 0.5,
} as const;

export const minTouchTarget = 48;

type ColorTokens = { [Key in keyof typeof colors]: string } & {
  raised: string;
  onPrimary: string;
  onDanger: string;
  information: string;
  focus: string;
  overlay: string;
};

type NumericTokens<Shape> = { [Key in keyof Shape]: number };
type Font = 'system' | 'serif' | 'monospace';
export interface ThemeSchema {
  schemaVersion: 1;
  id: string;
  name: string;
  appearance: 'light' | 'dark';
  colors: ColorTokens;
  typography: { body: Font; display: Font; lineHeightRatio: number };
  fontSizes: NumericTokens<typeof fontSizes>;
  fontWeights: { semibold: '500' | '600' | '700'; bold: '600' | '700' | '800' };
  spacing: NumericTokens<typeof spacing>;
  radii: { sm: number; md: number; lg: number; topRight: number };
  opacity: NumericTokens<typeof opacity>;
  borders: { standard: number; accent: number };
  depth: { elevation: number; shadowOpacity: number; glowRadius: number };
  components: { button: 'solid' | 'outlined'; card: 'flat' | 'raised'; badge: 'soft' | 'outline'; navigation: 'underline' | 'tinted' };
  decoration: 'none' | 'fantasy' | 'blueprint';
  icons: { settings: 'gear'; phone: 'telephone' };
  assets: { emblem: 'none' | 'isekai-emblem' };
  motion: { transitionMs: number };
  flavour?: string;
}

const classic: ThemeSchema = {
  schemaVersion: 1, id: 'asec-classic', name: 'ASEC Classic', appearance: 'light',
  colors: {
    ...colors, raised: '#FFFFFF', onPrimary: colors.textInverse, onDanger: colors.textInverse,
    information: '#1D4ED8', focus: '#1D4ED8', overlay: '#11182799',
  },
  typography: { body: 'system', display: 'system', lineHeightRatio: 1.35 },
  fontSizes, fontWeights, spacing, opacity,
  radii: { sm: 4, md: 8, lg: 16, topRight: 8 },
  borders: { standard: 1, accent: 2 },
  depth: { elevation: 0, shadowOpacity: 0, glowRadius: 0 },
  components: { button: 'solid', card: 'flat', badge: 'soft', navigation: 'underline' },
  decoration: 'none', icons: { settings: 'gear', phone: 'telephone' },
  assets: { emblem: 'none' }, motion: { transitionMs: 0 },
};

const isekai: ThemeSchema = {
  ...classic,
  id: 'isekai-shift', name: 'Isekai Shift', appearance: 'dark',
  colors: {
    surfaceMuted: '#0B0806', surface: '#150F1F', raised: '#1E1630', surfaceSubtle: '#1E1630',
    textPrimary: '#F4ECDC', textSecondary: '#E4D9F0', textMuted: '#B9AECB', textSubtle: '#B9AECB',
    textInverse: '#150F1F', border: '#7A68A8', borderLight: '#493A64', borderStrong: '#A78BFA',
    primary: '#A78BFA', primaryLight: '#2B2142', secondary: '#33274B', neutral: '#B9AECB',
    success: '#4AD9B0', successLight: '#10352D', destructive: '#FF6B5E', destructiveDark: '#FF897F',
    destructiveDeep: '#FFB7B0', destructiveLight: '#421F28', destructiveLightStrong: '#512631',
    warning: '#F5B544', warningAccent: '#F5B544', warningLight: '#342617',
    onPrimary: '#150F1F', onDanger: '#150F1F', information: '#C4B5FD', focus: '#F5B544', overlay: '#0B0806CC',
  },
  typography: { ...classic.typography, display: 'serif' },
  radii: { sm: 4, md: 8, lg: 14, topRight: 2 },
  depth: { elevation: 2, shadowOpacity: 0.24, glowRadius: 6 },
  components: { button: 'solid', card: 'raised', badge: 'soft', navigation: 'tinted' },
  decoration: 'fantasy', assets: { emblem: 'isekai-emblem' },
};

const circuit: ThemeSchema = {
  ...classic,
  id: 'circuit', name: 'Circuit',
  colors: {
    ...classic.colors,
    surfaceMuted: '#E9EFF5', surface: '#FFFFFF', raised: '#F6FAFD', surfaceSubtle: '#DCE7F1',
    primary: '#0B6E69', primaryLight: '#DBF1EE', secondary: '#DCE7F1', neutral: '#273D54',
    textPrimary: '#0D1B2A', textSecondary: '#273D54', textMuted: '#39516A', textSubtle: '#435A70',
    border: '#4A6078', borderLight: '#B0C3D5', borderStrong: '#4A6078',
    warning: '#B8420C', warningAccent: '#B8420C', warningLight: '#FFF0E5',
    information: '#195783', focus: '#0B6E69', overlay: '#0D1B2A99',
  },
  typography: { ...classic.typography, display: 'monospace' },
  radii: { sm: 0, md: 2, lg: 4, topRight: 0 },
  components: { button: 'outlined', card: 'flat', badge: 'outline', navigation: 'underline' },
  decoration: 'blueprint',
};

const between = (value: unknown, min: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

export function validateTheme(value: unknown): value is ThemeSchema {
  if (!value || typeof value !== 'object') return false;
  const theme = value as Partial<ThemeSchema>;
  const pick = (entry: unknown, choices: readonly string[]) => typeof entry === 'string' && choices.includes(entry);
  const everyNumber = (entry: Record<string, number> | undefined, keys: object, min: number, max: number) =>
    Boolean(entry && Object.keys(keys).every((key) => between(entry[key], min, max)));
  return theme.schemaVersion === 1 && typeof theme.id === 'string' && /^[a-z][a-z0-9-]{1,47}$/.test(theme.id) &&
    typeof theme.name === 'string' && theme.name.trim().length > 0 && theme.name.length <= 60 &&
    pick(theme.appearance, ['light', 'dark']) &&
    Object.keys(classic.colors).every((key) => {
      const color = theme.colors?.[key as keyof ColorTokens];
      return typeof color === 'string' && (key === 'overlay' ? /^#[0-9a-f]{8}$/i : /^#[0-9a-f]{6}$/i).test(color);
    }) &&
    pick(theme.typography?.body, ['system', 'serif', 'monospace']) && pick(theme.typography?.display, ['system', 'serif', 'monospace']) &&
    between(theme.typography?.lineHeightRatio, 1.15, 1.75) &&
    pick(theme.fontWeights?.semibold, ['500', '600', '700']) && pick(theme.fontWeights?.bold, ['600', '700', '800']) &&
    everyNumber(theme.fontSizes, classic.fontSizes, 11, 48) && everyNumber(theme.spacing, classic.spacing, 0, 64) &&
    everyNumber(theme.radii, classic.radii, 0, 40) && everyNumber(theme.opacity, classic.opacity, 0.25, 1) &&
    everyNumber(theme.borders, classic.borders, 1, 5) && between(theme.depth?.elevation, 0, 12) &&
    between(theme.depth?.shadowOpacity, 0, 0.6) && between(theme.depth?.glowRadius, 0, 16) &&
    pick(theme.components?.button, ['solid', 'outlined']) && pick(theme.components?.card, ['flat', 'raised']) &&
    pick(theme.components?.badge, ['soft', 'outline']) && pick(theme.components?.navigation, ['underline', 'tinted']) &&
    pick(theme.decoration, ['none', 'fantasy', 'blueprint']) && theme.icons?.settings === 'gear' &&
    theme.icons?.phone === 'telephone' && pick(theme.assets?.emblem, ['none', 'isekai-emblem']) &&
    between(theme.motion?.transitionMs, 0, 450) && (theme.flavour === undefined ||
      (typeof theme.flavour === 'string' && theme.flavour.length <= 140));
}

export const themeRegistry: Readonly<Record<string, ThemeSchema>> = Object.freeze(Object.fromEntries(
  [classic, isekai, circuit].filter(validateTheme).map((theme) => [theme.id, theme]),
));

export function resolveTheme(id: string): ThemeSchema {
  return Object.prototype.hasOwnProperty.call(themeRegistry, id) ? themeRegistry[id] : classic;
}
