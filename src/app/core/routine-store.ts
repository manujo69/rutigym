import { Injectable, computed, inject, signal } from '@angular/core';

import { GROUP_ORDER, exerciseById } from './exercise-catalog';
import {
  DEFAULT_KG,
  DEFAULT_REPS,
  DEFAULT_SERIES,
  DAY_LABELS,
  DEFAULT_STEPS_GOAL,
  MIN_STEPS_GOAL,
  dayLetter,
  DAY_ORDER,
  DayKey,
  Exercise,
  ExerciseGroup,
  ExerciseValues,
  ImageModel,
  Language,
  MAX_SERIES,
  PlannedExercise,
  SessionExercise,
  SessionLogs,
  SetEntry,
  RoutineNames,
  RoutineTypes,
  TrainingPlan,
  WeekDay,
  WorkoutSession,
  addDays,
  clampKg,
  clampReps,
  clampSeries,
  clampStepsGoal,
  defaultRoutineName,
  dayKeyFromJsDay,
  formatDays,
  parseIsoDate,
  sortDays,
  startOfWeek,
  toIsoDate,
  todayKey,
} from './models';
import { ROUTINE_REPOSITORY, RoutineMap, RoutineSnapshot } from './data/routine.repository';
import { translate } from './i18n/i18n';
import { DEFAULT_THEME, Theme, isTheme } from './theme';
import { parseBackup, serializeBackup } from './backup';

const LEGACY_PLAN_KEY = 'rutigym.plan.v2';
const LEGACY_LOGS_KEY = 'rutigym.logs.v2';
const LEGACY_LAST_VALUES_KEY = 'rutigym.last-values.v1';
const LEGACY_SESSIONS_KEY = 'rutigym.sessions.v1';
const LEGACY_DEMO_KEY = 'rutigym.demo-seeded.v1';
const LEGACY_MIGRATED_META = 'legacy_migrated';
const DEMO_SEEDED_META = 'demo_seeded';
const ACTIVE_WEEK_META = 'active_week';
const IMAGE_MODEL_META = 'image_model';
const LANGUAGE_META = 'language';
const STEPS_GOAL_META = 'steps_goal';
const THEME_META = 'theme';
const LANGUAGES: readonly Language[] = ['es', 'en', 'ca', 'gl', 'eu'];

type LastValues = Readonly<Record<string, ExerciseValues>>;
type LastSets = Readonly<Record<string, readonly SetEntry[]>>;

interface LegacyData {
  readonly days: readonly DayKey[];
  readonly routines: RoutineMap;
  readonly logs: SessionLogs;
  readonly lastValues: LastValues;
  readonly sessions: readonly WorkoutSession[];
  readonly demoSeeded: boolean;
}

function readLegacyJson<T>(key: string): T | null {
  if (typeof localStorage === 'undefined') {
    return null;
  }
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export interface GroupedExercises {
  readonly group: ExerciseGroup;
  readonly exercises: readonly PlannedExercise[];
}

export type ImportResult =
  | { readonly ok: true; readonly days: number; readonly exercises: number }
  | { readonly ok: false; readonly error: string };

export interface DaySelection {
  readonly day: DayKey;
  readonly label: string;
  readonly exercises: number;
  readonly totalSeries: number;
  readonly doneSeries: number;
}

/**
 * Single source of truth for the weekly plan — one independent routine per day — the
 * per-day workout log (extra sets included), the last values used per exercise and the
 * finished sessions. State is signal based; persistence goes through `RoutineRepository`
 * (SQLite in the app) and is loaded once during app bootstrap.
 */
@Injectable({ providedIn: 'root' })
export class RoutineStore {
  private readonly repository = inject(ROUTINE_REPOSITORY);

  private readonly planState = signal<TrainingPlan | null>(null);
  private readonly logsState = signal<SessionLogs>({});
  private readonly lastValuesState = signal<LastValues>({});
  private readonly sessionsState = signal<readonly WorkoutSession[]>([]);
  private readonly stepsState = signal<Readonly<Record<string, number>>>({});
  private readonly draftDaysState = signal<readonly DayKey[] | null>(null);
  private readonly demoSeededState = signal(false);
  private readonly imageModelState = signal<ImageModel>('man');
  private readonly languageState = signal<Language>('es');
  private readonly stepsGoalState = signal(DEFAULT_STEPS_GOAL);
  private readonly themeState = signal<Theme>(DEFAULT_THEME);
  /** Lunes ISO de la semana a la que pertenecen los registros activos. */
  private activeWeek: string | null = null;
  private initialized = false;

  readonly plan = this.planState.asReadonly();
  readonly hasPlan = computed(() => {
    const plan = this.planState();
    return !!plan && plan.days.length > 0;
  });
  readonly days = computed<readonly DayKey[]>(() => this.planState()?.days ?? []);
  readonly daysLabel = computed(() => formatDays(this.days(), this.language()));
  readonly today = computed(() => todayKey());
  readonly totalExercises = computed(() =>
    this.days().reduce((total, day) => total + this.routinesFor(day).length, 0),
  );
  readonly totalSeries = computed(() =>
    this.days().reduce(
      (total, day) => total + this.routinesFor(day).reduce((sum, item) => sum + item.series, 0),
      0,
    ),
  );

  /** Days picked in the setup flow before the plan is saved. */
  readonly draftDays = this.draftDaysState.asReadonly();
  /** Model shown in the exercise photos. */
  readonly imageModel = this.imageModelState.asReadonly();
  /** Active UI language. */
  readonly language = this.languageState.asReadonly();
  /** Daily step goal. */
  readonly stepsGoal = this.stepsGoalState.asReadonly();
  /** Active app theme. */
  readonly theme = this.themeState.asReadonly();

  /** Loads the persisted state once. Called by the app initializer before rendering. */
  async init(): Promise<void> {
    if (this.initialized) {
      return;
    }

    let snapshot = await this.repository.load();
    if (snapshot.meta[LEGACY_MIGRATED_META] !== '1' && this.isBlank(snapshot)) {
      const legacy = this.readLegacy();
      if (legacy) {
        await this.importLegacy(legacy);
        await this.repository.setMeta(LEGACY_MIGRATED_META, '1');
        snapshot = await this.repository.load();
      }
    }

    this.loadState(snapshot);
    const storedWeek = snapshot.meta[ACTIVE_WEEK_META];
    if (storedWeek) {
      this.activeWeek = storedWeek;
      this.syncWeek();
    } else {
      // Primera vez con este modelo: los registros abiertos son de la semana en curso.
      this.activeWeek = toIsoDate(startOfWeek(new Date()));
      const week = this.activeWeek;
      this.persist(() => this.repository.setMeta(ACTIVE_WEEK_META, week));
    }
    this.initialized = true;
  }

  /** Re-reads SQLite after a remote sync pull so the screens show the downloaded state. */
  async reload(): Promise<void> {
    this.loadState(await this.repository.load());
  }

  setDraftDays(days: readonly DayKey[] | null): void {
    this.draftDaysState.set(days ? sortDays(days) : null);
  }

  setImageModel(model: ImageModel): void {
    if (this.imageModelState() === model) {
      return;
    }
    this.imageModelState.set(model);
    this.persist(() => this.repository.setMeta(IMAGE_MODEL_META, model));
  }

  setLanguage(language: Language): void {
    if (this.languageState() === language) {
      return;
    }
    this.languageState.set(language);
    this.persist(() => this.repository.setMeta(LANGUAGE_META, language));
  }

  setTheme(theme: Theme): void {
    if (this.themeState() === theme) {
      return;
    }
    this.themeState.set(theme);
    this.persist(() => this.repository.setMeta(THEME_META, theme));
  }

  setStepsGoal(goal: number): void {
    const normalized = clampStepsGoal(goal);
    if (this.stepsGoalState() === normalized) {
      return;
    }
    this.stepsGoalState.set(normalized);
    this.persist(() => this.repository.setMeta(STEPS_GOAL_META, String(normalized)));
  }

  /** Every configured day starts with an empty routine. */
  routinesFor(day: DayKey): readonly PlannedExercise[] {
    return this.planState()?.routines?.[day] ?? [];
  }

  isPlanned(day: DayKey, exerciseId: string): boolean {
    return this.routinesFor(day).some((item) => item.exerciseId === exerciseId);
  }

  /** Configured series for that exercise on that day, or 0 when it is not part of the routine. */
  seriesFor(day: DayKey, exerciseId: string): number {
    return this.routinesFor(day).find((item) => item.exerciseId === exerciseId)?.series ?? 0;
  }

  addExercise(day: DayKey, exerciseId: string, series: number = DEFAULT_SERIES): void {
    if (!this.planState() || !exerciseById(exerciseId) || this.isPlanned(day, exerciseId)) {
      return;
    }
    this.updateRoutine(day, [...this.routinesFor(day), { exerciseId, series: clampSeries(series) }]);
  }

  setSeries(day: DayKey, exerciseId: string, series: number): void {
    if (!this.isPlanned(day, exerciseId)) {
      return;
    }
    this.updateRoutine(
      day,
      this.routinesFor(day).map((item) =>
        item.exerciseId === exerciseId ? { ...item, series: clampSeries(series) } : item,
      ),
    );
  }

  removeExercise(day: DayKey, exerciseId: string): void {
    this.updateRoutine(
      day,
      this.routinesFor(day).filter((item) => item.exerciseId !== exerciseId),
    );
  }

  /** Moves an exercise one position in the routine order. */
  moveExercise(day: DayKey, exerciseId: string, delta: -1 | 1): void {
    const routine = this.routinesFor(day);
    const index = routine.findIndex((item) => item.exerciseId === exerciseId);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= routine.length) {
      return;
    }
    const reordered = [...routine];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
    this.updateRoutine(day, reordered);
  }

  clearDayRoutine(day: DayKey): void {
    this.updateRoutine(day, []);
  }

  groupedExercises(day: DayKey): GroupedExercises[] {
    const routine = this.routinesFor(day);
    return GROUP_ORDER.map((group) => ({
      group,
      exercises: routine.filter((item) => exerciseById(item.exerciseId)?.group === group),
    })).filter((section) => section.exercises.length > 0);
  }

  exerciseFor(planned: PlannedExercise): Exercise | undefined {
    return exerciseById(planned.exerciseId);
  }

  /** Saves the configured days; routines of days that stay in the plan are preserved. */
  savePlan(days: readonly DayKey[]): void {
    const previous = this.planState();
    const routines: Partial<Record<DayKey, readonly PlannedExercise[]>> = {
      ...(previous?.routines ?? {}),
    };
    const keep = sortDays(days.filter((day) => DAY_ORDER.includes(day)));
    for (const day of keep) {
      routines[day] ??= [];
    }

    const plan: TrainingPlan = {
      days: keep,
      routines,
      names: previous?.names ?? {},
      types: previous?.types ?? {},
      updatedAt: new Date().toISOString(),
    };
    this.planState.set(plan);
    this.draftDaysState.set(null);
    this.persist(() => this.repository.savePlan(plan.days, plan.routines));
  }

  clearPlan(): void {
    this.planState.set(null);
    this.draftDaysState.set(null);
    this.persist(() => this.repository.clearPlan());
  }

  /** Portable JSON copy of the plan and the history, so data can move between devices. */
  exportBackup(): string {
    const plan = this.planState();
    return serializeBackup({
      days: plan?.days ?? [],
      routines: plan?.routines ?? {},
      names: plan?.names ?? {},
      types: plan?.types ?? {},
      logs: this.logsState(),
      lastValues: this.lastValuesState(),
      sessions: this.sessionsState(),
      steps: this.stepsState(),
    });
  }

  /** Replaces the plan and the history with a backup the user pasted. */
  async importBackup(raw: string): Promise<ImportResult> {
    const parsed = parseBackup(raw);
    if (!parsed.ok) {
      return parsed;
    }

    const { days, routines, names, types, logs, lastValues, sessions } = parsed.backup;
    // Los pasos se acumulan: al importar se queda el número más alto de cada fecha.
    const steps = { ...this.stepsState() };
    const stepsToSave: Array<[string, number]> = [];
    for (const [date, count] of Object.entries(parsed.backup.steps ?? {})) {
      if (count > (steps[date] ?? 0)) {
        steps[date] = count;
        stepsToSave.push([date, count]);
      }
    }

    this.planState.set({ days, routines, names, types, updatedAt: new Date().toISOString() });
    this.logsState.set(logs);
    this.lastValuesState.set(lastValues);
    this.sessionsState.set(sessions);
    this.stepsState.set(steps);
    this.draftDaysState.set(null);
    this.activeWeek = toIsoDate(startOfWeek(new Date()));

    try {
      await this.repository.savePlan(days, routines as RoutineMap);
      for (const day of DAY_ORDER) {
        await this.repository.saveRoutineName(day, names?.[day] ?? '');
        await this.repository.saveRoutineType(day, types?.[day] ?? '');
      }
      for (const day of DAY_ORDER) {
        await this.repository.deleteDayLogs(day);
      }
      for (const [day, byExercise] of Object.entries(logs)) {
        for (const [exerciseId, entries] of Object.entries(byExercise ?? {})) {
          await this.repository.saveSets(day as DayKey, exerciseId, entries);
        }
      }
      for (const [exerciseId, values] of Object.entries(lastValues)) {
        await this.repository.saveLastValue(exerciseId, values);
      }
      await this.repository.replaceSessions(sessions);
      await this.repository.setMeta(ACTIVE_WEEK_META, this.activeWeek);
      for (const [date, count] of stepsToSave) {
        await this.repository.saveSteps(date, count);
      }
    } catch {
      return {
        ok: false,
        error: translate(this.language(), 'No se pudo guardar la copia en este dispositivo.'),
      };
    }

    return {
      ok: true,
      days: days.length,
      exercises: days.reduce((total, day) => total + (routines[day]?.length ?? 0), 0),
    };
  }

  /** Last values used for an exercise, or the session defaults when it was never logged. */
  lastValuesFor(exerciseId: string): ExerciseValues {
    return this.lastValuesState()[exerciseId] ?? { reps: DEFAULT_REPS, kg: DEFAULT_KG };
  }

  /**
   * Planned series plus any extra series added in this session. Each series is seeded from the
   * same position of the last occasion that recorded that exercise, so a progressive session
   * starts where the previous one ended; series beyond it repeat the last recorded one. Falls back
   * to the last values of that exercise and then to 10 reps / 20 kg.
   */
  setsFor(day: DayKey, exerciseId: string): SetEntry[] {
    const stored = this.logsState()[day]?.[exerciseId] ?? [];
    const total = Math.max(this.seriesFor(day, exerciseId), stored.length);
    const previous = this.previousSetsFor(day, exerciseId);
    const fallback: ExerciseValues =
      stored[stored.length - 1] ?? previous[previous.length - 1] ?? this.lastValuesFor(exerciseId);

    return Array.from({ length: total }, (_, index) => {
      const entry = stored[index];
      if (entry) {
        return { reps: clampReps(entry.reps), kg: clampKg(entry.kg), done: entry.done };
      }
      const seed = previous[index] ?? fallback;
      return { reps: clampReps(seed.reps), kg: clampKg(seed.kg), done: false };
    });
  }

  /**
   * Applies a change to one series and copies the changed weights or reps to the following pending
   * series; a series already marked as done keeps the values it was logged with.
   */
  updateSet(
    day: DayKey,
    exerciseId: string,
    index: number,
    changes: Partial<ExerciseValues>,
  ): void {
    const current = this.setsFor(day, exerciseId);
    if (!current[index]) {
      return;
    }

    const kg = changes.kg === undefined ? undefined : clampKg(changes.kg);
    const reps = changes.reps === undefined ? undefined : clampReps(changes.reps);

    this.saveSets(
      day,
      exerciseId,
      current.map((entry, position) => {
        if (position === index) {
          return { reps: reps ?? entry.reps, kg: kg ?? entry.kg, done: entry.done };
        }
        if (position > index && !entry.done) {
          return { reps: reps ?? entry.reps, kg: kg ?? entry.kg, done: entry.done };
        }
        return entry;
      }),
    );
  }

  /** Appends one extra series to the session log of that exercise. */
  addSeries(day: DayKey, exerciseId: string): void {
    const current = this.setsFor(day, exerciseId);
    const previous = current[current.length - 1];
    const seed = previous ?? this.lastValuesFor(exerciseId);
    this.saveSets(day, exerciseId, [
      ...current,
      { reps: clampReps(seed.reps), kg: clampKg(seed.kg), done: false },
    ]);
  }

  /**
   * Series of the last occasion that recorded that exercise, in order: the newest finished session
   * that includes it, then the active log of another day, then nothing. The open log of `day` is
   * not a previous occasion: those entries are already the stored ones.
   */
  private previousSetsFor(day: DayKey, exerciseId: string): readonly SetEntry[] {
    const logged = this.lastSetsByExercise()[exerciseId];
    if (logged) {
      return logged;
    }

    const logs = this.logsState();
    for (const other of DAY_ORDER) {
      const entries = other === day ? undefined : logs[other]?.[exerciseId];
      if (entries && entries.length > 0) {
        return entries;
      }
    }

    return [];
  }

  saveSets(day: DayKey, exerciseId: string, entries: readonly SetEntry[]): void {
    const dayLogs = { ...(this.logsState()[day] ?? {}) };
    const normalized = entries.map((entry) => ({
      reps: clampReps(entry.reps),
      kg: clampKg(entry.kg),
      done: entry.done,
    }));
    dayLogs[exerciseId] = normalized;
    this.logsState.set({ ...this.logsState(), [day]: dayLogs });

    this.persist(() => this.repository.saveSets(day, exerciseId, normalized));

    const last = normalized[normalized.length - 1];
    if (last) {
      const values = { reps: last.reps, kg: last.kg };
      this.lastValuesState.set({ ...this.lastValuesState(), [exerciseId]: values });
      this.persist(() => this.repository.saveLastValue(exerciseId, values));
    }
  }

  progressFor(day: DayKey, exerciseId: string): { done: number; total: number } {
    const sets = this.setsFor(day, exerciseId);
    return { done: sets.filter((entry) => entry.done).length, total: sets.length };
  }

  dayProgressFor(day: DayKey): { done: number; total: number } {
    return this.routinesFor(day).reduce(
      (acc, item) => {
        const progress = this.progressFor(day, item.exerciseId);
        return { done: acc.done + progress.done, total: acc.total + progress.total };
      },
      { done: 0, total: 0 },
    );
  }

  /** Configured days in weekday order, ready for the "Entrenar" list. */
  daySelections(): DaySelection[] {
    return this.days().map((day) => {
      const progress = this.dayProgressFor(day);
      return {
        day,
        label: this.routineName(day),
        exercises: this.routinesFor(day).length,
        totalSeries: progress.total,
        doneSeries: progress.done,
      };
    });
  }

  /** Nombre visible de la rutina: el editado o `Rutina Lunes`. */
  routineName(day: DayKey): string {
    const custom = this.planState()?.names?.[day]?.trim();
    return custom || defaultRoutineName(day, this.language());
  }

  /** Tipo de rutina: el editado o el que se deduce del contenido. */
  routineType(day: DayKey): string {
    const custom = this.planState()?.types?.[day]?.trim();
    return custom || this.focusFor(day);
  }

  /** Tipo editado, o null si se deduce del contenido. */
  customRoutineType(day: DayKey): string | null {
    const custom = this.planState()?.types?.[day]?.trim();
    return custom || null;
  }

  /** Guarda el tipo de rutina; vacío vuelve al deducido. */
  setRoutineType(day: DayKey, value: string): void {
    const plan = this.planState();
    if (!plan || !plan.days.includes(day)) {
      return;
    }
    const label = value.trim().slice(0, 40);
    const types: Record<string, string> = { ...(plan.types ?? {}) };
    if (label) {
      types[day] = label;
    } else {
      delete types[day];
    }
    this.planState.set({ ...plan, types, updatedAt: new Date().toISOString() });
    this.persist(() => this.repository.saveRoutineType(day, label));
  }

  /** Nombre editado, o null si el día usa el de fábrica. */
  customRoutineName(day: DayKey): string | null {
    const custom = this.planState()?.names?.[day]?.trim();
    return custom || null;
  }

  /** Guarda el nombre de la rutina; vacío vuelve al de fábrica. */
  setRoutineName(day: DayKey, value: string): void {
    const plan = this.planState();
    if (!plan || !plan.days.includes(day)) {
      return;
    }
    const name = value.trim().slice(0, 40);
    const names: Record<string, string> = { ...(plan.names ?? {}) };
    if (name) {
      names[day] = name;
    } else {
      delete names[day];
    }
    this.planState.set({ ...plan, names, updatedAt: new Date().toISOString() });
    this.persist(() => this.repository.saveRoutineName(day, name));
  }

  /** Today when it belongs to the plan, otherwise the first configured day. */
  defaultDay(): DayKey | null {
    if (!this.hasPlan()) {
      return null;
    }
    const current = todayKey();
    return this.days().includes(current) ? current : this.days()[0];
  }

  /** Finished workouts, newest first. */
  readonly sessions = computed<readonly WorkoutSession[]>(() =>
    [...this.sessionsState()].sort((a, b) => {
      if (a.date !== b.date) {
        return a.date < b.date ? 1 : -1;
      }
      return DAY_ORDER.indexOf(a.day) - DAY_ORDER.indexOf(b.day);
    }),
  );

  /**
   * Series of the newest real session that recorded each exercise, indexed by exercise.
   * Demo sessions are ignored: they only exist to populate the progress screen.
   */
  private readonly lastSetsByExercise = computed<LastSets>(() => {
    const latest: Record<string, readonly SetEntry[]> = {};
    for (const session of this.sessions()) {
      if (session.demo) {
        continue;
      }
      for (const exercise of session.exercises) {
        if (exercise.sets.length === 0) {
          continue;
        }
        const known = latest[exercise.exerciseId];
        if (!known) {
          latest[exercise.exerciseId] = exercise.sets;
        }
      }
    }
    return latest;
  });

  /**
   * Guarda el avance de una rutina en Progreso con la fecha de su día dentro de la
   * semana activa. Si ya había sesión esa semana se actualiza; si no queda ninguna
   * serie hecha, se retira. El registro activo no se toca.
   */
  saveRoutineProgress(day: DayKey): void {
    this.storeRoutineSession(day, this.activeWeekIso());
  }

  /**
   * Sale de la rutina hacia «Elige tu día»: guarda lo hecho en la semana activa y,
   * si mientras tanto ha empezado otra semana, vacía los registros activos.
   */
  leaveRoutine(day: DayKey, reference: Date = new Date()): void {
    this.saveRoutineProgress(day);
    this.syncWeek(reference);
  }

  /**
   * Cambia la semana activa. Al entrar en una semana nueva guarda las sesiones de la
   * anterior y vacía los registros activos; el historial de sesiones se conserva.
   */
  syncWeek(reference: Date = new Date()): void {
    const week = toIsoDate(startOfWeek(reference));
    if (this.activeWeek === week) {
      return;
    }
    if (this.activeWeek !== null) {
      this.snapshotWeek(this.activeWeek);
    }
    this.clearActiveLogs();
    this.activeWeek = week;
    this.persist(() => this.repository.setMeta(ACTIVE_WEEK_META, week));
  }

  private activeWeekIso(): string {
    return this.activeWeek ?? toIsoDate(startOfWeek(new Date()));
  }

  /** Fecha ISO del día de la rutina en la semana que empieza en `weekStart` (lunes). */
  private routineDate(weekStart: string, day: DayKey): string {
    return toIsoDate(addDays(parseIsoDate(weekStart), DAY_ORDER.indexOf(day)));
  }

  private storeRoutineSession(day: DayKey, weekStart: string): void {
    const date = this.routineDate(weekStart, day);
    const id = `${date}-${day}`;
    const session = this.snapshotDay(day, date);
    const sessions = this.sessionsState();

    if (!session) {
      if (sessions.some((item) => item.id === id)) {
        this.persistSessions(sessions.filter((item) => item.id !== id));
      }
      return;
    }

    this.persistSessions([...sessions.filter((item) => item.id !== id), session]);
  }

  private snapshotWeek(weekStart: string): void {
    const logs = this.logsState();
    for (const day of DAY_ORDER) {
      if (logs[day] && Object.keys(logs[day] ?? {}).length > 0) {
        this.storeRoutineSession(day, weekStart);
      }
    }
  }

  private clearActiveLogs(): void {
    const days = Object.keys(this.logsState()) as DayKey[];
    if (days.length === 0) {
      return;
    }
    this.logsState.set({});
    for (const day of days) {
      this.persist(() => this.repository.deleteDayLogs(day));
    }
  }

  /** The seven days of the week that contains `reference`, with their state. */
  weekOverview(reference: Date = new Date()): WeekDay[] {
    const monday = startOfWeek(reference);
    const sessions = this.sessionsState();

    return DAY_ORDER.map((day, index) => {
      const date = toIsoDate(addDays(monday, index));
      const planned = this.days().includes(day);
      return {
        date,
        day,
        letter: dayLetter(day, this.language()),
        label: planned ? this.routineType(day) : translate(this.language(), 'Descanso'),
        state: sessions.some((session) => session.date === date)
          ? 'done'
          : planned
            ? 'planned'
            : 'rest',
      };
    });
  }

  /** Pasos registrados ese día, o null si el sensor nunca dio una lectura. */
  stepsOn(date: string): number | null {
    return this.stepsState()[date] ?? null;
  }

  /**
   * Aplica los pasos por fecha procedentes del sistema (Health Connect). Manda el
   * sistema: en las fechas que devuelve sustituye lo guardado o importado del JSON.
   */
  mergeStepsFromSystem(entries: Readonly<Record<string, number>>): void {
    const current = { ...this.stepsState() };
    const changed: Array<[string, number]> = [];
    for (const [date, raw] of Object.entries(entries)) {
      if (!Number.isFinite(raw)) {
        continue;
      }
      const count = Math.max(0, Math.round(raw));
      if (current[date] === count) {
        continue;
      }
      current[date] = count;
      changed.push([date, count]);
    }
    if (changed.length === 0) {
      return;
    }
    this.stepsState.set(current);
    for (const [date, count] of changed) {
      this.persist(() => this.repository.saveSteps(date, count));
    }
  }

  /**
   * Importa días ya cerrados por el servicio del sensor. Nunca baja un valor
   * ya guardado (el JSON o una corrección manual pueden ser mayores).
   */
  mergeStepsFromSensor(entries: Readonly<Record<string, number>>): void {
    const current = { ...this.stepsState() };
    const changed: Array<[string, number]> = [];
    for (const [date, raw] of Object.entries(entries)) {
      if (!Number.isFinite(raw)) {
        continue;
      }
      const count = Math.max(0, Math.round(raw));
      const known = current[date];
      if (known !== undefined && known >= count) {
        continue;
      }
      current[date] = count;
      changed.push([date, count]);
    }
    if (changed.length === 0) {
      return;
    }
    this.stepsState.set(current);
    for (const [date, count] of changed) {
      this.persist(() => this.repository.saveSteps(date, count));
    }
  }

  /**
   * Guarda los pasos del día en curso. La pantalla se entera al instante y la
   * escritura en SQLite va por detrás, sin bloquear al sensor.
   */
  saveTodaySteps(steps: number, reference: Date = new Date()): void {
    const date = toIsoDate(reference);
    const count = Math.max(0, Math.round(steps));
    if (this.stepsState()[date] === count) {
      return;
    }
    this.stepsState.set({ ...this.stepsState(), [date]: count });
    this.persist(() => this.repository.saveSteps(date, count));
  }

  /** Seeds one demo week only when there is no history and nothing was ever seeded. */
  ensureDemoHistory(reference: Date = new Date()): void {
    if (this.sessionsState().length > 0 || this.demoSeededState()) {
      return;
    }

    this.demoSeededState.set(true);
    this.persist(() => this.repository.setMeta(DEMO_SEEDED_META, '1'));

    const monday = startOfWeek(reference);
    const today = toIsoDate(reference);
    const demoPlan: Array<{ offset: number; exercises: Array<[string, number, number]> }> = [
      {
        offset: -7,
        exercises: [
          ['core-plancha', 20, 0],
          ['core-crunch-polea', 15, 15],
          ['core-rueda', 12, 10],
        ],
      },
      {
        offset: -5,
        exercises: [
          ['piernas-sentadilla', 10, 40],
          ['piernas-prensa', 12, 90],
          ['piernas-extension', 15, 35],
        ],
      },
      {
        offset: -3,
        exercises: [
          ['brazos-curl-barra', 12, 25],
          ['brazos-press-frances', 10, 20],
          ['brazos-jalon-triceps', 15, 30],
        ],
      },
      {
        offset: 0,
        exercises: [
          ['core-plancha', 22, 0],
          ['core-elevacion-piernas', 15, 0],
        ],
      },
      {
        offset: 2,
        exercises: [
          ['piernas-prensa', 14, 95],
          ['piernas-curl-femoral', 12, 40],
        ],
      },
    ];

    const demo: WorkoutSession[] = [];
    for (const entry of demoPlan) {
      const date = addDays(monday, entry.offset);
      const iso = toIsoDate(date);
      if (iso > today) {
        continue;
      }
      demo.push({
        id: `${iso}-${dayKeyFromJsDay(date.getDay())}`,
        date: iso,
        day: dayKeyFromJsDay(date.getDay()),
        demo: true,
        exercises: entry.exercises.map(([exerciseId, reps, kg]) => ({
          exerciseId,
          sets: [0, 1, 2].map((index) => ({
            reps: clampReps(reps - index),
            kg: clampKg(kg + index * 2.5),
            done: true,
          })),
        })),
      });
    }

    this.persistSessions(demo);
  }

  clearDemoSessions(): void {
    this.demoSeededState.set(true);
    this.persist(() => this.repository.setMeta(DEMO_SEEDED_META, '1'));
    this.persistSessions(this.sessionsState().filter((session) => !session.demo));
  }

  /** Applies the persisted snapshot to the signals. Not to be confused with Angular hydration: this app has no SSR. */
  private loadState(snapshot: RoutineSnapshot): void {
    this.planState.set(
      snapshot.days.length > 0
        ? {
            days: snapshot.days,
            routines: snapshot.routines,
            names: snapshot.names,
            types: snapshot.types,
            updatedAt: new Date().toISOString(),
          }
        : null,
    );
    this.logsState.set(snapshot.logs);
    this.lastValuesState.set(snapshot.lastValues);
    this.sessionsState.set(snapshot.sessions);
    this.stepsState.set({ ...snapshot.steps });
    this.demoSeededState.set(snapshot.meta[DEMO_SEEDED_META] === '1');
    this.imageModelState.set(
      snapshot.meta[IMAGE_MODEL_META] === 'woman' ? 'woman' : 'man',
    );
    const storedLanguage = snapshot.meta[LANGUAGE_META] as Language | undefined;
    this.languageState.set(
      storedLanguage && LANGUAGES.includes(storedLanguage) ? storedLanguage : 'es',
    );
    const storedStepsGoal = Number(snapshot.meta[STEPS_GOAL_META]);
    this.stepsGoalState.set(
      Number.isFinite(storedStepsGoal) && storedStepsGoal >= MIN_STEPS_GOAL
        ? Math.round(storedStepsGoal)
        : DEFAULT_STEPS_GOAL,
    );
    const storedTheme = snapshot.meta[THEME_META];
    this.themeState.set(isTheme(storedTheme) ? storedTheme : DEFAULT_THEME);
  }

  private isBlank(snapshot: RoutineSnapshot): boolean {
    return (
      snapshot.days.length === 0 &&
      snapshot.sessions.length === 0 &&
      Object.keys(snapshot.logs).length === 0
    );
  }

  private readLegacy(): LegacyData | null {
    const plan = readLegacyJson<{ days?: DayKey[]; routines?: RoutineMap }>(LEGACY_PLAN_KEY);
    const logs = readLegacyJson<SessionLogs>(LEGACY_LOGS_KEY) ?? {};
    const lastValues = readLegacyJson<LastValues>(LEGACY_LAST_VALUES_KEY) ?? {};
    const sessions = readLegacyJson<WorkoutSession[]>(LEGACY_SESSIONS_KEY) ?? [];
    const demoSeeded = readLegacyJson<boolean>(LEGACY_DEMO_KEY) === true;
    const days = (plan?.days ?? []).filter((day) => DAY_ORDER.includes(day));

    if (days.length === 0 && sessions.length === 0 && Object.keys(logs).length === 0) {
      return null;
    }

    return { days, routines: plan?.routines ?? {}, logs, lastValues, sessions, demoSeeded };
  }

  private async importLegacy(legacy: LegacyData): Promise<void> {
    await this.repository.savePlan(legacy.days, legacy.routines);

    for (const [day, exercises] of Object.entries(legacy.logs)) {
      if (!DAY_ORDER.includes(day as DayKey) || !exercises) {
        continue;
      }
      for (const [exerciseId, entries] of Object.entries(exercises)) {
        await this.repository.saveSets(day as DayKey, exerciseId, entries);
      }
    }

    for (const [exerciseId, values] of Object.entries(legacy.lastValues)) {
      await this.repository.saveLastValue(exerciseId, values);
    }

    if (legacy.sessions.length > 0) {
      await this.repository.replaceSessions(legacy.sessions);
    }
    if (legacy.demoSeeded) {
      await this.repository.setMeta(DEMO_SEEDED_META, '1');
    }
  }

  private updateRoutine(day: DayKey, routine: readonly PlannedExercise[]): void {
    const plan = this.planState();
    if (!plan) {
      return;
    }
    this.planState.set({
      ...plan,
      routines: { ...plan.routines, [day]: routine.map((item) => ({ ...item })) },
      updatedAt: new Date().toISOString(),
    });
    this.persist(() => this.repository.saveRoutine(day, routine));
  }

  /** Completed series of a day as a dated session, or null when nothing was done. */
  private snapshotDay(day: DayKey, date: string): WorkoutSession | null {
    const exercises: SessionExercise[] = this.routinesFor(day)
      .map((item) => ({ exerciseId: item.exerciseId, sets: this.setsFor(day, item.exerciseId) }))
      .filter((item) => item.sets.some((set) => set.done));

    return exercises.length > 0 ? { id: `${date}-${day}`, date, day, exercises } : null;
  }

  private persistSessions(sessions: readonly WorkoutSession[]): void {
    this.sessionsState.set(sessions);
    this.persist(() => this.repository.replaceSessions(sessions));
  }

  private focusFor(day: DayKey): string {
    const routine = this.routinesFor(day);
    if (routine.length === 0) {
      return translate(this.language(), 'Libre');
    }
    const groups = new Set(
      routine.map((item) => exerciseById(item.exerciseId)?.group).filter(Boolean) as string[],
    );
    return groups.size > 1
      ? 'FULL BODY'
      : translate(this.language(), [...groups][0] as string);
  }

  private persist(write: () => Promise<void>): void {
    void write().catch((error) => {
      console.error('[Rutigym] no se pudo guardar en SQLite', error);
    });
  }
}
