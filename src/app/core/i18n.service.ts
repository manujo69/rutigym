import { Injectable, computed, effect, inject } from '@angular/core';

import type { Exercise, ExerciseGroup, DayKey } from './models';
import { muscleName } from './muscle-names';
import {
  LANGUAGES,
  LOCALES,
  Language,
  TranslationParams,
  dayLetter,
  dayName,
  defaultRoutineName,
  formatDays,
  formatKg,
  formatSessionDate,
  groupLabel,
  translate,
} from './i18n/i18n';
import { RoutineStore } from './routine-store';

@Injectable({ providedIn: 'root' })
export class I18nService {
  private readonly store = inject(RoutineStore);

  readonly languages = LANGUAGES;
  readonly language = this.store.language;
  readonly locale = computed(() => LOCALES[this.language()]);

  constructor() {
    effect(() => {
      const language = this.language();
      if (typeof document !== 'undefined') {
        document.documentElement.lang = language;
      }
    });
  }

  t(key: string, params?: TranslationParams): string {
    return translate(this.language(), key, params);
  }

  dayLetter(day: DayKey): string {
    return dayLetter(this.language(), day);
  }

  dayName(day: DayKey): string {
    return dayName(this.language(), day);
  }

  formatDays(days: readonly DayKey[]): string {
    return formatDays(days, this.language());
  }

  defaultRoutineName(day: DayKey): string {
    return defaultRoutineName(this.language(), day);
  }

  formatKg(value: number): string {
    return formatKg(value, this.language());
  }

  formatSessionDate(isoDate: string): string {
    return formatSessionDate(isoDate, this.locale());
  }

  group(group: ExerciseGroup | string): string {
    return groupLabel(this.language(), group);
  }

  exerciseName(exercise: Exercise | undefined | null, fallback = ''): string {
    return exercise ? this.t(exercise.name) : fallback;
  }

  muscle(muscle: string): string {
    return this.t(muscleName(muscle));
  }
}
