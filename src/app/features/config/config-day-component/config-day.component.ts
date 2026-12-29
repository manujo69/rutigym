import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { exerciseById } from '../../../core/exercise-catalog';
import { DAY_ORDER, DayKey } from '../../../core/models';
import { I18nService } from '../../../core/i18n.service';
import { StickyHeaderDirective } from '../../../shared/sticky-header.directive';
import { RoutineStore } from '../../../core/routine-store';

interface RoutineRow {
  readonly id: string;
  readonly name: string;
  readonly group: string;
  readonly series: number;
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-config-day',
  imports: [RouterLink, StickyHeaderDirective],
  templateUrl: './config-day.component.html',
  styleUrl: './config-day.component.scss',
})
export class ConfigDayComponent {
  private readonly store = inject(RoutineStore);
  private readonly router = inject(Router);
  protected readonly i18n = inject(I18nService);

  readonly day = input.required<string>();

  protected readonly chips = computed(() => this.store.days());
  protected readonly dayKey = computed<DayKey | null>(() => {
    const value = this.day() as DayKey;
    return DAY_ORDER.includes(value) ? value : null;
  });
  protected readonly configured = computed(() => {
    const key = this.dayKey();
    return !!key && this.store.days().includes(key);
  });
  protected readonly dayLabel = computed(() => {
    const key = this.dayKey();
    return key ? this.i18n.dayName(key) : '';
  });
  protected readonly routineName = computed(() => {
    const key = this.dayKey();
    return key ? this.store.routineName(key) : '';
  });

  protected readonly routineType = computed(() => {
    const key = this.dayKey();
    return key ? this.store.routineType(key) : '';
  });

  protected retype(event: Event): void {
    const key = this.dayKey();
    if (key) {
      this.store.setRoutineType(key, (event.target as HTMLInputElement).value);
    }
  }

  protected rename(event: Event): void {
    const key = this.dayKey();
    if (key) {
      this.store.setRoutineName(key, (event.target as HTMLInputElement).value);
    }
  }

  protected readonly rows = computed<RoutineRow[]>(() => {
    const key = this.dayKey();
    if (!key) {
      return [];
    }
    return this.store.routinesFor(key).map((planned) => {
      const exercise = exerciseById(planned.exerciseId);
      return {
        id: planned.exerciseId,
        name: exercise ? this.i18n.exerciseName(exercise) : planned.exerciseId,
        group: exercise ? this.i18n.group(exercise.group) : '',
        series: planned.series,
      };
    });
  });
  protected readonly totalSeries = computed(() =>
    this.rows().reduce((total, row) => total + row.series, 0),
  );

  protected adjust(exerciseId: string, delta: number): void {
    const key = this.dayKey();
    if (!key || !this.configured()) {
      return;
    }
    this.store.setSeries(key, exerciseId, this.store.seriesFor(key, exerciseId) + delta);
  }

  protected move(exerciseId: string, delta: -1 | 1): void {
    const key = this.dayKey();
    if (!key || !this.configured()) {
      return;
    }
    this.store.moveExercise(key, exerciseId, delta);
  }

  protected remove(exerciseId: string): void {
    const key = this.dayKey();
    if (!key || !this.configured()) {
      return;
    }
    this.store.removeExercise(key, exerciseId);
  }

  protected addExercises(): void {
    void this.router.navigate(['/configurar/rutinas', this.day(), 'agregar']);
  }
}
