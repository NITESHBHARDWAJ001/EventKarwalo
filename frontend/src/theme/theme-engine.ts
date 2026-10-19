import { paletteOf, useAppearance, type Mode } from '@/stores/appearance.store';
import { DEFAULT_THEME, type ThemeConfig, type ThemeOverride } from './theme.schema';

const RADIUS: Record<ThemeConfig['radius'], [string, string, string]> = {
  sharp: ['2px', '4px', '6px'],
  soft: ['6px', '10px', '16px'],
  round: ['10px', '16px', '24px'],
};

const DENSITY: Record<ThemeConfig['density'], string> = {
  compact: '0.85',
  comfortable: '1',
  spacious: '1.15',
};

const HEADING_FONTS: Record<ThemeConfig['fontHeading'], string> = {
  fraunces: '"Fraunces", Georgia, serif',
  inter: '"Inter", system-ui, sans-serif',
  sora: '"Sora", system-ui, sans-serif',
  'plex-serif': '"IBM Plex Serif", Georgia, serif',
};

const BODY_FONTS: Record<ThemeConfig['fontBody'], string> = {
  inter: '"Inter", system-ui, sans-serif',
  'plex-sans': '"IBM Plex Sans", system-ui, sans-serif',
  'dm-sans': '"DM Sans", system-ui, sans-serif',
};

/** Pick black/white text for a background colour (WCAG relative luminance). */
export function readableOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? '#1c1a17' : '#ffffff';
}

/** Merge partial overrides onto a full theme (used when the API returns a partial). */
export function mergeTheme(base: ThemeConfig, override?: ThemeOverride): ThemeConfig {
  if (!override) return base;
  const defined = Object.fromEntries(Object.entries(override).filter(([, v]) => v !== undefined));
  return { ...base, ...defined };
}

/** Convert a controlled ThemeConfig into CSS variables. Never accepts raw CSS. */
export function themeToCssVars(theme: ThemeConfig): Record<string, string> {
  const [sm, md, lg] = RADIUS[theme.radius];
  return {
    '--ek-primary': theme.primary,
    '--ek-primary-fg': readableOn(theme.primary),
    '--ek-secondary': theme.secondary,
    '--ek-secondary-fg': readableOn(theme.secondary),
    '--ek-accent': theme.accent,
    '--ek-radius-sm': sm,
    '--ek-radius-md': md,
    '--ek-radius-lg': lg,
    '--ek-density': DENSITY[theme.density],
    '--ek-font-heading': HEADING_FONTS[theme.fontHeading],
    '--ek-font-body': BODY_FONTS[theme.fontBody],
  };
}

/**
 * shadcn's semantic variables are declared on :root as aliases (--primary: var(--ek-primary)), which resolve
 * at :root. To theme a sub-tree (the public event page) they must be re-declared on that element.
 */
const SCOPED_ALIASES: Record<string, string> = {
  '--background': 'var(--ek-background)', '--foreground': 'var(--ek-text)', '--card': 'var(--ek-surface)', '--card-foreground': 'var(--ek-text)',
  '--popover': 'var(--ek-surface)', '--popover-foreground': 'var(--ek-text)', '--primary': 'var(--ek-primary)', '--primary-foreground': 'var(--ek-primary-fg)',
  '--secondary': 'var(--ek-surface-muted)', '--secondary-foreground': 'var(--ek-text)', '--muted': 'var(--ek-surface-muted)', '--muted-foreground': 'var(--ek-text-muted)',
  '--accent': 'var(--ek-surface-muted)', '--accent-foreground': 'var(--ek-text)', '--destructive': 'var(--ek-danger)', '--border': 'var(--ek-border)',
  '--input': 'var(--ek-border)', '--ring': 'var(--ek-primary)', '--radius': 'var(--ek-radius-md)',
};

/** Inline style that themes one element and everything inside it, without touching the rest of the page. */
export function themeStyle(theme: ThemeConfig): Record<string, string> {
  return { ...themeToCssVars(theme), ...SCOPED_ALIASES, fontFamily: 'var(--ek-font-body)' };
}

export function resolveMode(mode: ThemeConfig['mode']): 'light' | 'dark' {
  if (mode !== 'system') return mode;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** The class that pins a branded page (an event microsite) to the organizer's chosen mode, whatever the visitor prefers for the app. */
export const modeClass = (mode: ThemeConfig['mode']) => (resolveMode(mode) === 'dark' ? 'dark' : 'ek-light');

let rootTheme: ThemeConfig = DEFAULT_THEME;

/** The visitor's own appearance (mode and palette) on top of a theme. Sunset leaves the theme's colours alone. */
function withPersonalLook(theme: ThemeConfig): { theme: ThemeConfig; dark: boolean } {
  const { mode, palette } = useAppearance.getState();
  const p = palette === 'sunset' ? null : paletteOf(palette);
  return { theme: p ? { ...theme, primary: p.primary, secondary: p.secondary, accent: p.accent } : theme, dark: resolveMode(mode as Mode as ThemeConfig['mode']) === 'dark' };
}

/** Apply a theme to an element (document root by default; a wrapper for public event pages). */
export function applyTheme(theme: ThemeConfig, target: HTMLElement = document.documentElement): void {
  const isRoot = target === document.documentElement;
  let dark = resolveMode(theme.mode) === 'dark';
  if (isRoot) {
    rootTheme = theme;
    const mine = withPersonalLook(theme);
    theme = mine.theme; dark = mine.dark; // on the app itself, the person's choice wins over the organization's mode
  }
  for (const [k, v] of Object.entries(themeToCssVars(theme))) target.style.setProperty(k, v);
  target.classList.toggle('dark', dark);
  if (target === document.documentElement && theme.faviconUrl) {
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = theme.faviconUrl;
  }
}

export { DEFAULT_THEME };

/** Re-apply the current theme whenever the person changes their look, or the system switches between light and dark. */
export function watchAppearance(): void {
  useAppearance.subscribe(() => applyTheme(rootTheme));
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (useAppearance.getState().mode === 'system') applyTheme(rootTheme); });
  applyTheme(rootTheme);
}
