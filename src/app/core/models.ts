export type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export type ExerciseGroup = 'CORE' | 'PIERNAS' | 'BRAZOS' | 'ESPALDA' | 'PECHO' | 'HOMBRO';

import {
  Language,
  dayLetter as dayLetterIntl,
  dayName as dayNameIntl,
  formatKg as formatKgIntl,
  formatSessionDate as formatSessionDateIntl,
  translate,
} from './i18n/i18n';

export type { Language } from './i18n/i18n';

export type ImageModel = 'man' | 'woman';

export interface Exercise {
  readonly id: string;
  readonly name: string;
  readonly group: ExerciseGroup;
  /** Machine illustration served from `public/exercises/`. Omitted when there is no photo. */
  readonly image?: string;
  /** Female-model version of the same photo; falls back to `image` when missing. */
  readonly womanImage?: string;
  /** Muscles of the diagram (`data-muscle` names) that the exercise works. */
  readonly muscles?: readonly string[];
  /** Display names for the work, when the diagram lacks that exact muscle. */
  readonly names?: readonly string[];
}

export interface PlannedExercise {
  readonly exerciseId: string;
  readonly series: number;
}

/** Nombre visible de la rutina de cada día. */
export type RoutineNames = Readonly<Partial<Record<DayKey, string>>>;

/** Etiqueta de tipo de rutina (FULL BODY, CORE…) editable por día. */
export type RoutineTypes = Readonly<Partial<Record<DayKey, string>>>;

export interface TrainingPlan {
  readonly days: readonly DayKey[];
  /** One independent, ordered routine per day. Days outside the plan may keep their stored routine. */
  readonly routines: Readonly<Partial<Record<DayKey, readonly PlannedExercise[]>>>;
  /** Nombre de cada rutina; si falta, se usa `Rutina Lunes`. */
  readonly names?: RoutineNames;
  /** Tipo de rutina (FULL BODY, CORE…); si falta, se deduce del contenido. */
  readonly types?: RoutineTypes;
  readonly updatedAt: string;
}

/** Values used by a set; one row of the session log. */
export interface SetEntry {
  readonly reps: number;
  readonly kg: number;
  readonly done: boolean;
}

export interface ExerciseValues {
  readonly reps: number;
  readonly kg: number;
}

export type ExerciseLogs = Readonly<Record<string, readonly SetEntry[]>>;

export type SessionLogs = Readonly<Partial<Record<DayKey, ExerciseLogs>>>;

/** A finished workout: the snapshot of an exercise with the values of every series. */
export interface SessionExercise {
  readonly exerciseId: string;
  readonly sets: readonly SetEntry[];
}

export interface WorkoutSession {
  readonly id: string;
  /** Local calendar date, `YYYY-MM-DD`. */
  readonly date: string;
  readonly day: DayKey;
  readonly exercises: readonly SessionExercise[];
  /** Seeded demo data, safe to delete. */
  readonly demo?: boolean;
}

export type WeekDayState = 'done' | 'planned' | 'rest';

export interface WeekDay {
  readonly date: string;
  readonly day: DayKey;
  readonly letter: string;
  readonly label: string;
  readonly state: WeekDayState;
}

export const DAY_ORDER: readonly DayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

export const DAY_LABELS: Readonly<Record<DayKey, { letter: string; long: string }>> = {
  mon: { letter: 'L', long: 'LUNES' },
  tue: { letter: 'M', long: 'MARTES' },
  wed: { letter: 'X', long: 'MIÉRCOLES' },
  thu: { letter: 'J', long: 'JUEVES' },
  fri: { letter: 'V', long: 'VIERNES' },
  sat: { letter: 'S', long: 'SÁBADO' },
  sun: { letter: 'D', long: 'DOMINGO' },
};

export const MIN_SERIES = 1;
export const MAX_SERIES = 10;
export const DEFAULT_SERIES = 3;

/** Objetivo diario de pasos. */
export const DEFAULT_STEPS_GOAL = 10_000;
export const MIN_STEPS_GOAL = 1_000;

export function clampStepsGoal(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_STEPS_GOAL;
  }
  return Math.max(MIN_STEPS_GOAL, Math.round(value));
}

/** Session defaults: used only when the exercise has never been logged. */
export const DEFAULT_REPS = 10;
export const DEFAULT_KG = 20;
export const REPS_STEP = 1;
export const KG_STEP = 2.5;
export const MAX_REPS = 999;
export const MAX_KG = 500;

/** Maps a JavaScript `Date.getDay()` index (0 = Sunday) to a `DayKey`. */
export function dayKeyFromJsDay(jsDay: number): DayKey {
  return DAY_ORDER[(jsDay + 6) % 7];
}

export function todayKey(date: Date = new Date()): DayKey {
  return dayKeyFromJsDay(date.getDay());
}

export function sortDays(days: readonly DayKey[]): DayKey[] {
  return [...days].sort((a, b) => DAY_ORDER.indexOf(a) - DAY_ORDER.indexOf(b));
}

/** Formats `['mon','wed','fri']` as `LUNES, MIÉRCOLES y VIERNES` in the active language. */
export function dayLetter(day: DayKey, language: Language = 'es'): string {
  return dayLetterIntl(language, day);
}

export function dayName(day: DayKey, language: Language = 'es'): string {
  return dayNameIntl(language, day);
}

export function formatDays(days: readonly DayKey[], language: Language = 'es'): string {
  const ordered = sortDays(days);
  if (ordered.length === 0) {
    return '';
  }
  const names = ordered.map((day) => dayNameIntl(language, day));
  if (names.length === 1) {
    return names[0];
  }
  return translate(language, '{a} y {b}', {
    a: names.slice(0, -1).join(', '),
    b: names[names.length - 1],
  });
}

/** Nombre por defecto de la rutina de un día: `Rutina Lunes`. */
export function defaultRoutineName(day: DayKey, language: Language = 'es'): string {
  return translate(language, 'RUTINA {day}', { day: dayNameIntl(language, day) });
}

export function clampSeries(value: number): number {
  if (Number.isNaN(value)) {
    return DEFAULT_SERIES;
  }
  return Math.min(MAX_SERIES, Math.max(MIN_SERIES, Math.round(value)));
}

export function clampReps(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_REPS;
  }
  return Math.min(MAX_REPS, Math.max(0, Math.round(value)));
}

export function clampKg(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_KG;
  }
  return Math.min(MAX_KG, Math.max(0, Math.round(value * 10) / 10));
}

/** Local calendar date as `YYYY-MM-DD` (no UTC drift). */
export function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseIsoDate(value: string): Date {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, (month ?? 1) - 1, day ?? 1);
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  next.setDate(next.getDate() + days);
  return next;
}

/** Monday of the week that contains `date`. */
export function startOfWeek(date: Date): Date {
  const offset = (date.getDay() + 6) % 7;
  return addDays(date, -offset);
}

/** `2026-11-11` → `MIÉ, 11 NOV` in the given language. */
export function formatSessionDate(isoDate: string, language: Language = 'es'): string {
  return formatSessionDateIntl(isoDate, language);
}

/** `80` → `80`, `82.5` → `82,5` (or `82.5` in English). */
export function formatKg(value: number, language: Language = 'es'): string {
  return formatKgIntl(value, language);
}
