import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { I18nService } from '../../../core/i18n.service';
import { RoutineStore } from '../../../core/routine-store';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-home',
  imports: [RouterLink],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
})
export class HomeComponent {
  protected readonly store = inject(RoutineStore);
  protected readonly i18n = inject(I18nService);
  protected readonly languageLabel = computed(
    () => this.i18n.languages.find((item) => item.id === this.store.language())?.label ?? '',
  );
}
