import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { exerciseById } from '../../../core/exercise-catalog';
import { DAY_ORDER, DayKey } from '../../../core/models';
import { I18nService } from '../../../core/i18n.service';
import { StickyHeaderDirective } from '../../../shared/sticky-header.directive';
import { RoutineStore } from '../../../core/routine-store';

interface ExerciseRow {
  readonly id: string;
  readonly name: string;
  readonly total: number;
  readonly done: number;
}

const RING_RADIUS = 29;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-train-day',
  imports: [RouterLink, StickyHeaderDirective],
  templateUrl: './train-day.component.html',
  styleUrl: './train-day.component.scss',
})
export class TrainDayComponent {
  protected readonly store = inject(RoutineStore);
  private readonly router = inject(Router);
  protected readonly i18n = inject(I18nService);

  readonly day = input.required<string>();

  protected readonly dayKey = computed<DayKey | null>(() => {
    const value = this.day() as DayKey;
    return DAY_ORDER.includes(value) ? value : null;
  });
  protected readonly dayLabel = computed(() => {
    const key = this.dayKey();
    return key ? this.store.routineName(key) : '';
  });
  protected readonly progress = computed(() => {
    const key = this.dayKey();
    return key ? this.store.dayProgressFor(key) : { done: 0, total: 0 };
  });
  protected readonly percent = computed(() => {
    const { done, total } = this.progress();
    return total === 0 ? 0 : Math.round((done / total) * 100);
  });
  protected readonly ringCircumference = Number(RING_CIRCUMFERENCE.toFixed(2));
  protected readonly ringDashOffset = computed(() =>
    Number((RING_CIRCUMFERENCE * (1 - this.percent() / 100)).toFixed(2)),
  );
  protected readonly exercises = computed<ExerciseRow[]>(() => {
    const key = this.dayKey();
    if (!key) {
      return [];
    }
    return this.store.routinesFor(key).map((planned) => {
      const exercise = exerciseById(planned.exerciseId);
      const progress = this.store.progressFor(key, planned.exerciseId);
      return {
        id: planned.exerciseId,
        name: exercise ? this.i18n.exerciseName(exercise) : planned.exerciseId,
        total: progress.total,
        done: progress.done,
      };
    });
  });
  protected readonly groupCount = computed(() => {
    const key = this.dayKey();
    if (!key) {
      return 0;
    }
    const groups = new Set(
      this.store.routinesFor(key).map((planned) => exerciseById(planned.exerciseId)?.group),
    );
    groups.delete(undefined);
    return groups.size;
  });
  protected readonly plannedCount = computed(() => {
    const key = this.dayKey();
    return key ? this.store.routinesFor(key).length : 0;
  });

  /** Primer ejercicio con series pendientes; si están todas, el primero de la rutina. */
  protected readonly continueId = computed<string | null>(() => {
    const pending = this.exercises().find((exercise) => exercise.done < exercise.total);
    return (pending ?? this.exercises()[0])?.id ?? null;
  });

  protected continueRoutine(): void {
    const key = this.dayKey();
    const id = this.continueId();
    if (key && id) {
      void this.router.navigate(['/entrenar', key, id]);
    }
  }

  protected open(exerciseId: string): void {
    const key = this.dayKey();
    if (key) {
      void this.router.navigate(['/entrenar', key, exerciseId]);
    }
  }

  /** Guarda el avance de la rutina en Progreso y vuelve a «Elige tu día». */
  protected exit(): void {
    const key = this.dayKey();
    if (key) {
      this.store.leaveRoutine(key);
    }
    void this.router.navigate(['/entrenar']);
  }
}
