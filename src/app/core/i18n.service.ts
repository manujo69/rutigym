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
  formatDayMonth as formatDayMonthI18n,
  formatDays,
  formatKg,
  formatLongDate as formatLongDateI18n,
  formatMonthYear as formatMonthYearI18n,
  formatSessionDate as formatSessionDateI18n,
  formatShortDays,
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

  formatMonthYear(year: number, monthIndex: number): string {
    return formatMonthYearI18n(this.language(), year, monthIndex);
  }

  formatDayMonth(date: Date, withConnector = true): string {
    return formatDayMonthI18n(this.language(), date, withConnector);
  }

  formatLongDate(date: Date): string {
    return formatLongDateI18n(this.language(), date);
  }

  formatSessionDate(isoDate: string): string {
    return formatSessionDateI18n(isoDate, this.language());
  }

  formatShortDays(days: readonly DayKey[]): string {
    return formatShortDays(days, this.language());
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
