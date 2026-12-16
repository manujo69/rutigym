import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  NgZone,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NgSelectModule } from '@ng-select/ng-select';

import { GROUP_ORDER, exerciseImage, exercisesOfGroup } from '../../../core/exercise-catalog';
import { DAY_ORDER, DayKey, Exercise } from '../../../core/models';
import { I18nService } from '../../../core/i18n.service';
import { RoutineStore } from '../../../core/routine-store';

/** Minúsculas y sin acentos, para comparar nombres al buscar. */
function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-config-add-exercises',
  imports: [RouterLink, FormsModule, NgSelectModule],
  templateUrl: './config-add-exercises.component.html',
  styleUrl: './config-add-exercises.component.scss',
})
export class ConfigAddExercisesComponent implements AfterViewInit {
  private readonly store = inject(RoutineStore);
  private readonly router = inject(Router);
  protected readonly i18n = inject(I18nService);
  private readonly zone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);
  private readonly header = viewChild<ElementRef<HTMLElement>>('header');
  /** Alto del bloque fijo, para que la lista no quede debajo. */
  protected readonly headerHeight = signal(0);

  readonly day = input.required<string>();

  protected readonly groups = GROUP_ORDER.map((group) => ({
    group,
    exercises: exercisesOfGroup(group),
  }));
  protected readonly groupOptions = computed(() => [
    { value: 'TODOS', label: this.i18n.t('TODOS') },
    ...GROUP_ORDER.map((group) => ({ value: group, label: this.i18n.t(group) })),
  ]);
  protected readonly groupFilter = signal<string>('TODOS');
  protected readonly query = signal('');
  /** Con texto o un grupo elegido, el buscador muestra la X de limpiar. */
  protected readonly filtering = computed(
    () => this.query().trim().length > 0 || this.groupFilter() !== 'TODOS',
  );
  /** Grupos y ejercicios que pasan el desplegable y, desde 2 letras, el texto. */
  protected readonly filteredGroups = computed(() => {
    const group = this.groupFilter();
    const term = normalize(this.query().trim());
    const byText = term.length >= 2;

    return this.groups
      .filter((section) => group === 'TODOS' || section.group === group)
      .map((section) => ({
        group: section.group,
        exercises: section.exercises.filter(
          (exercise) =>
            !byText || normalize(this.i18n.exerciseName(exercise)).includes(term),
        ),
      }))
      .filter((section) => section.exercises.length > 0);
  });
  protected readonly resultCount = computed(() =>
    this.filteredGroups().reduce((total, section) => total + section.exercises.length, 0),
  );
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
    return key ? this.store.routineName(key) : '';
  });
  protected readonly selected = signal<ReadonlySet<string>>(new Set<string>());
  protected readonly count = computed(() => this.selected().size);

  protected imageFor(exercise: Exercise): string {
    return exerciseImage(exercise, this.store.imageModel()) ?? '';
  }

  protected isSelected(exerciseId: string): boolean {
    return this.selected().has(exerciseId);
  }

  protected isAdded(exerciseId: string): boolean {
    const key = this.dayKey();
    return !!key && this.store.isPlanned(key, exerciseId);
  }

  protected pickGroup(value: unknown): void {
    this.groupFilter.set(String(value));
  }

  protected pickQuery(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected clearSearch(): void {
    this.query.set('');
    this.groupFilter.set('TODOS');
  }

  protected toggle(exerciseId: string): void {
    if (this.isAdded(exerciseId)) {
      return;
    }
    this.selected.update((current) => {
      const next = new Set(current);
      if (next.has(exerciseId)) {
        next.delete(exerciseId);
      } else {
        next.add(exerciseId);
      }
      return next;
    });
  }

  protected addSelected(): void {
    const key = this.dayKey();
    if (!key || !this.configured() || this.count() === 0) {
      return;
    }
    for (const exerciseId of this.selected()) {
      this.store.addExercise(key, exerciseId);
    }
    void this.router.navigate(['/configurar/rutinas', key]);
  }

  ngAfterViewInit(): void {
    const element = this.header()?.nativeElement;
    if (!element || typeof ResizeObserver === 'undefined') {
      return;
    }
    const observer = new ResizeObserver(() =>
      this.zone.run(() => this.headerHeight.set(element.offsetHeight)),
    );
    observer.observe(element);
    this.headerHeight.set(element.offsetHeight);
    this.destroyRef.onDestroy(() => observer.disconnect());
  }
}
