import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { exerciseById, exerciseImage } from '../../../core/exercise-catalog';
import {
  DAY_ORDER,
  DayKey,
  ExerciseValues,
  KG_STEP,
  REPS_STEP,
  SetEntry,
  clampKg,
  clampReps,
} from '../../../core/models';
import { I18nService } from '../../../core/i18n.service';
import { StickyHeaderDirective } from '../../../shared/sticky-header.directive';
import { RoutineStore } from '../../../core/routine-store';
import { hasPreviousSession } from '../../../core/session-stats';
import { ExerciseStatsComponent } from '../../progress/exercise-stats-component/exercise-stats.component';
import { MuscleMapComponent } from '../muscle-map-component/muscle-map.component';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-exercise-log',
  imports: [RouterLink, MuscleMapComponent, ExerciseStatsComponent, StickyHeaderDirective],
  templateUrl: './exercise-log.component.html',
  styleUrl: './exercise-log.component.scss',
})
export class ExerciseLogComponent {
  private readonly store = inject(RoutineStore);
  private readonly router = inject(Router);
  protected readonly i18n = inject(I18nService);

  readonly day = input.required<string>();
  readonly exerciseId = input.required<string>();

  protected readonly dayKey = computed<DayKey | null>(() => {
    const value = this.day() as DayKey;
    return DAY_ORDER.includes(value) ? value : null;
  });
  protected readonly exercise = computed(() => exerciseById(this.exerciseId()));
  /** Posición del ejercicio dentro de la rutina visible: 2 de 6. */
  protected readonly position = computed(() => {
    const day = this.dayKey();
    if (!day) {
      return null;
    }
    const routine = this.store
      .groupedExercises(day)
      .flatMap((section) => section.exercises.map((item) => item.exerciseId));
    const index = routine.indexOf(this.exerciseId());
    return index >= 0 ? { index: index + 1, total: routine.length } : null;
  });
  protected readonly heroImage = computed(() =>
    exerciseImage(this.exercise(), this.store.imageModel()),
  );
  private readonly narrowImageSrc = signal<string | null>(null);
  protected readonly narrowImage = computed(
    () => this.narrowImageSrc() !== null && this.narrowImageSrc() === this.heroImage(),
  );
  private readonly wideImageSrc = signal<string | null>(null);
  protected readonly wideImage = computed(
    () => this.wideImageSrc() !== null && this.wideImageSrc() === this.heroImage(),
  );
  protected readonly muscles = computed(() => this.exercise()?.muscles ?? []);
  /** Solo hay comparación posible si el ejercicio ya se registró otro día. */
  protected readonly canCompare = computed(() =>
    hasPreviousSession(this.store.sessions(), this.exerciseId()),
  );
  protected readonly statsOpen = signal(false);
  /** One label per worked muscle: the exercise can override them for precision. */
  protected readonly labels = computed(() => {
    const names = this.exercise()?.names;
    return names && names.length > 0
      ? names.map((label) => this.i18n.t(label))
      : this.muscles().map((muscle) => this.i18n.muscle(muscle));
  });
  protected readonly statsLabel = computed(() => {
    const exercise = this.exercise();
    return exercise
      ? this.i18n.t('Ver estadísticas de {name}', {
          name: this.i18n.exerciseName(exercise),
        })
      : this.i18n.t('Ver estadísticas de este ejercicio');
  });
  protected readonly planned = computed(() => {
    const day = this.dayKey();
    return !!day && this.store.isPlanned(day, this.exerciseId());
  });
  protected readonly entries = computed<readonly SetEntry[]>(() => {
    const day = this.dayKey();
    return day ? this.store.setsFor(day, this.exerciseId()) : [];
  });
  protected readonly doneCount = computed(
    () => this.entries().filter((entry) => entry.done).length,
  );
  protected readonly percent = computed(() => {
    const total = this.entries().length;
    return total === 0 ? 0 : Math.round((this.doneCount() / total) * 100);
  });

  protected onHeroImageLoad(event: Event): void {
    const img = event.target as HTMLImageElement;
    if (img.naturalWidth <= 0 || img.naturalHeight <= 0) {
      return;
    }
    const ratio = img.naturalWidth / img.naturalHeight;
    // Las fotos con proporción muy vertical necesitan un respiro a la izquierda.
    this.narrowImageSrc.set(ratio < 0.55 ? this.heroImage() : null);
    // Las muy horizontales usan un marco más ancho con menos margen izquierdo.
    this.wideImageSrc.set(ratio >= 2.4 ? this.heroImage() : null);
  }

  protected formatKg(value: number): string {
    return this.i18n.formatKg(value);
  }

  protected toggleDone(index: number): void {
    const entry = this.entries()[index];
    this.patch(index, { done: !entry.done });
  }

  protected adjustReps(index: number, direction: -1 | 1): void {
    this.update(index, { reps: clampReps(this.entries()[index].reps + direction * REPS_STEP) });
  }

  protected adjustKg(index: number, direction: -1 | 1): void {
    this.update(index, { kg: clampKg(this.entries()[index].kg + direction * KG_STEP) });
  }

  protected addSeries(): void {
    const day = this.dayKey();
    if (day) {
      this.store.addSeries(day, this.exerciseId());
    }
  }

  /** Vuelve al ejercicio anterior del día; desde el primero, a la rutina. */
  protected previous(): void {
    const day = this.dayKey();
    if (!day) {
      return;
    }
    const routine = this.store
      .groupedExercises(day)
      .flatMap((section) => section.exercises.map((item) => item.exerciseId));
    const index = routine.indexOf(this.exerciseId());
    const previousId = index > 0 ? routine[index - 1] : undefined;
    void this.router.navigate(previousId ? ['/entrenar', day, previousId] : ['/entrenar', day]);
  }

  /** Saves nothing extra (every tap is persisted) and moves to the next exercise of the day. */
  protected next(): void {
    const day = this.dayKey();
    if (!day) {
      return;
    }
    // El orden que ve el usuario: agrupado por músculo y sin ejercicios retirados.
    const routine = this.store
      .groupedExercises(day)
      .flatMap((section) => section.exercises.map((item) => item.exerciseId));
    const index = routine.indexOf(this.exerciseId());
    const nextId = index >= 0 ? routine[index + 1] : routine[0];
    void this.router.navigate(nextId ? ['/entrenar', day, nextId] : ['/entrenar', day]);
  }

  private update(index: number, changes: Partial<ExerciseValues>): void {
    const day = this.dayKey();
    if (day) {
      this.store.updateSet(day, this.exerciseId(), index, changes);
    }
  }

  private patch(index: number, changes: Partial<SetEntry>): void {
    const day = this.dayKey();
    if (!day) {
      return;
    }
    const entries = this.entries().map((entry, position) =>
      position === index ? { ...entry, ...changes } : entry,
    );
    this.store.saveSets(day, this.exerciseId(), entries);
  }
}
