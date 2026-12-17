import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';

import { I18nService } from '../../../core/i18n.service';
import { Language } from '../../../core/i18n/i18n';
import { RoutineStore } from '../../../core/routine-store';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-language-selector',
  templateUrl: './language-selector.component.html',
  styles: [':host { display: block; }'],
})
export class LanguageSelectorComponent {
  protected readonly store = inject(RoutineStore);
  protected readonly i18n = inject(I18nService);
  readonly picked = output<Language>();

  protected pick(language: Language): void {
    this.store.setLanguage(language);
    this.picked.emit(language);
  }
}
