import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { exerciseById } from '../../../core/exercise-catalog';
import { DAY_LABELS, DAY_ORDER, DayKey } from '../../../core/models';
import { RoutineStore } from '../../../core/routine-store';

interface ExerciseRow {
  readonly id: string;
  readonly name: string;
  readonly total: number;
  readonly done: number;
}

interface ExerciseSection {
  readonly group: string;
  readonly exercises: readonly ExerciseRow[];
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-train-day',
  imports: [RouterLink],
  templateUrl: './train-day.component.html',
  styleUrl: './train-day.component.scss',
})
export class TrainDayComponent implements OnInit {
  protected readonly store = inject(RoutineStore);
  private readonly router = inject(Router);

  readonly day = input.required<string>();

  protected readonly dayKey = computed<DayKey | null>(() => {
    const value = this.day() as DayKey;
    return DAY_ORDER.includes(value) ? value : null;
  });
  protected readonly dayLabel = computed(() => {
    const key = this.dayKey();
    return key ? DAY_LABELS[key].long : '';
  });
  protected readonly progress = computed(() => {
    const key = this.dayKey();
    return key ? this.store.dayProgressFor(key) : { done: 0, total: 0 };
  });
  protected readonly percent = computed(() => {
    const { done, total } = this.progress();
    return total === 0 ? 0 : Math.round((done / total) * 100);
  });
  protected readonly sections = computed<ExerciseSection[]>(() => {
    const key = this.dayKey();
    if (!key) {
      return [];
    }
    return this.store.groupedExercises(key).map((section) => ({
      group: section.group,
      exercises: section.exercises.map((planned) => {
        const exercise = exerciseById(planned.exerciseId);
        const progress = this.store.progressFor(key, planned.exerciseId);
        return {
          id: planned.exerciseId,
          name: exercise?.name ?? planned.exerciseId,
          total: progress.total,
          done: progress.done,
        };
      }),
    }));
  });
  /** Solo se entra al día que hoy toca. */
  protected readonly allowed = computed(() => {
    const key = this.dayKey();
    return key !== null && this.store.availableDay() === key;
  });
  protected readonly blockedHint = computed(() => {
    const available = this.store.availableDay();
    if (!available) {
      return this.store.trainedToday() ? 'Ya entrenaste hoy.' : 'Hoy es día de descanso.';
    }
    return `Hoy te toca ${DAY_LABELS[available].long}.`;
  });

  protected readonly plannedCount = computed(() => {
    const key = this.dayKey();
    return key ? this.store.routinesFor(key).length : 0;
  });

  ngOnInit(): void {
    this.store.syncToday();
  }

  protected open(exerciseId: string): void {
    const key = this.dayKey();
    if (key) {
      void this.router.navigate(['/entrenar', key, exerciseId]);
    }
  }

  /** Snapshots the finished day into the history and clears its active log. */
  protected finishDay(): void {
    const key = this.dayKey();
    if (!key) {
      return;
    }
    this.store.finishDay(key);
    void this.router.navigate(['/entrenar']);
  }
}
