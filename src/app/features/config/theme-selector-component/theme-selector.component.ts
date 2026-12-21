import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';

import { I18nService } from '../../../core/i18n.service';
import { RoutineStore } from '../../../core/routine-store';
import { THEMES, Theme } from '../../../core/theme';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-theme-selector',
  templateUrl: './theme-selector.component.html',
  styles: [':host { display: block; }'],
})
export class ThemeSelectorComponent {
  protected readonly store = inject(RoutineStore);
  protected readonly i18n = inject(I18nService);
  protected readonly themes = THEMES;
  readonly picked = output<Theme>();

  protected pick(theme: Theme): void {
    this.store.setTheme(theme);
    this.picked.emit(theme);
  }
}
