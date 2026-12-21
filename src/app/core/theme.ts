export type Theme = 'green' | 'blue' | 'dark';

export interface ThemeOption {
  readonly id: Theme;
  /** i18n key shown in the selector. */
  readonly labelKey: string;
  readonly colorScheme: 'light' | 'dark';
}

/**
 * Registry of available themes. Adding a theme is:
 * 1. define its tokens in styles.scss under `:root[data-theme='<id>']`;
 * 2. add its option to this list.
 */
export const THEMES: readonly ThemeOption[] = [
  { id: 'green', labelKey: 'Green theme', colorScheme: 'light' },
  { id: 'blue', labelKey: 'Blue theme', colorScheme: 'light' },
  { id: 'dark', labelKey: 'Dark mode', colorScheme: 'dark' },
];

export const DEFAULT_THEME: Theme = 'blue';

export function isTheme(value: unknown): value is Theme {
  return typeof value === 'string' && THEMES.some((theme) => theme.id === value);
}

export function themeOption(theme: Theme): ThemeOption {
  return THEMES.find((option) => option.id === theme) ?? THEMES[0];
}
