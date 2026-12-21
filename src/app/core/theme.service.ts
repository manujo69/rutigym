import { Injectable, effect, inject } from '@angular/core';

import { RoutineStore } from './routine-store';
import { THEMES, themeOption } from './theme';

/** Applies the stored theme to the document root. */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly store = inject(RoutineStore);
  readonly themes = THEMES;

  constructor() {
    effect(() => {
      const theme = this.store.theme();
      if (typeof document === 'undefined') {
        return;
      }
      const root = document.documentElement;
      root.dataset['theme'] = theme;
      root.style.colorScheme = themeOption(theme).colorScheme;
      const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
      if (meta) {
        const background = getComputedStyle(root).getPropertyValue('--bg').trim();
        if (background) {
          meta.content = background;
        }
      }
    });
  }
}
