import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { DayKey, toIsoDate, todayKey } from '../../../core/models';
import { I18nService } from '../../../core/i18n.service';
import { StickyHeaderDirective } from '../../../shared/sticky-header.directive';
import { RoutineStore } from '../../../core/routine-store';
import { StepCounterService } from '../../../core/step-counter.service';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-train',
  imports: [RouterLink, StickyHeaderDirective],
  templateUrl: './train.component.html',
  styleUrl: './train.component.scss',
})
export class TrainComponent implements OnInit {
  protected readonly store = inject(RoutineStore);
  private readonly router = inject(Router);
  private readonly stepsCounter = inject(StepCounterService);
  protected readonly i18n = inject(I18nService);

  protected readonly today = todayKey();
  protected readonly selections = computed(() => this.store.daySelections());
  protected readonly selected = signal<DayKey | null>(this.store.defaultDay());
  /** Live sensor reading when available; otherwise the last saved value (null if none). */
  protected readonly steps = computed(
    () => this.stepsCounter.steps() ?? this.store.stepsOn(toIsoDate(new Date())),
  );

  ngOnInit(): void {
    // Si la app quedó abierta de una semana para otra, aquí se vacían los registros.
    this.store.syncWeek();
  }

  protected pick(day: DayKey): void {
    this.selected.set(day);
  }

  protected start(): void {
    const day = this.selected();
    if (day) {
      this.store.syncWeek();
      void this.router.navigate(['/entrenar', day]);
    }
  }
}
