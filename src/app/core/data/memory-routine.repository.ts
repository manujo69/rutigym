import { Injectable } from '@angular/core';

import {
  DayKey,
  ExerciseValues,
  PlannedExercise,
  RoutineNames,
  RoutineTypes,
  SetEntry,
  WorkoutSession,
} from '../models';
import {
  PendingChange,
  RemoteChange,
  RoutineMap,
  RoutineRepository,
  RoutineSnapshot,
} from './routine.repository';

/** Test double: same contract, no SQLite, state kept in memory. */
@Injectable()
export class MemoryRoutineRepository implements RoutineRepository {
  private days: DayKey[] = [];
  private routines: Record<string, PlannedExercise[]> = {};
  private names: Record<string, string> = {};
  private types: Record<string, string> = {};
  private logs: Record<string, Record<string, SetEntry[]>> = {};
  private lastValues: Record<string, ExerciseValues> = {};
  private sessions: WorkoutSession[] = [];
  private steps: Record<string, number> = {};
  private meta: Record<string, string> = {};

  async load(): Promise<RoutineSnapshot> {
    return {
      days: [...this.days],
      routines: structuredClone(this.routines) as RoutineMap,
      names: { ...this.names } as RoutineNames,
      types: { ...this.types } as RoutineTypes,
      logs: structuredClone(this.logs),
      lastValues: { ...this.lastValues },
      sessions: structuredClone(this.sessions),
      steps: { ...this.steps },
      meta: { ...this.meta },
    };
  }

  async savePlan(days: readonly DayKey[], routines: RoutineMap): Promise<void> {
    this.days = [...days];
    this.routines = structuredClone(routines) as Record<string, PlannedExercise[]>;
  }

  async saveRoutine(day: DayKey, routine: readonly PlannedExercise[]): Promise<void> {
    this.routines[day] = routine.map((item) => ({ ...item }));
  }

  async saveRoutineName(day: DayKey, name: string): Promise<void> {
    if (name.trim()) {
      this.names[day] = name.trim();
    } else {
      delete this.names[day];
    }
  }

  async saveRoutineType(day: DayKey, label: string): Promise<void> {
    if (label.trim()) {
      this.types[day] = label.trim();
    } else {
      delete this.types[day];
    }
  }

  async saveSets(day: DayKey, exerciseId: string, entries: readonly SetEntry[]): Promise<void> {
    this.logs[day] ??= {};
    this.logs[day][exerciseId] = entries.map((entry) => ({ ...entry }));
  }

  async deleteDayLogs(day: DayKey): Promise<void> {
    delete this.logs[day];
  }

  async saveLastValue(exerciseId: string, values: ExerciseValues): Promise<void> {
    this.lastValues[exerciseId] = { ...values };
  }

  async saveSteps(date: string, steps: number): Promise<void> {
    this.steps[date] = steps;
  }

  async replaceSessions(sessions: readonly WorkoutSession[]): Promise<void> {
    this.sessions = structuredClone(sessions) as WorkoutSession[];
  }

  async clearPlan(): Promise<void> {
    this.days = [];
    this.routines = {};
    this.names = {};
    this.types = {};
  }

  async setMeta(key: string, value: string): Promise<void> {
    this.meta[key] = value;
  }

  async getPendingChanges(): Promise<readonly PendingChange[]> {
    return [];
  }

  async markSynced(): Promise<void> {
    // The in-memory double has no sync bookkeeping; specs drive the real SQLite repository.
  }

  async applyRemoteChanges(_changes: readonly RemoteChange[]): Promise<number> {
    return 0;
  }

  async resetLocalData(): Promise<void> {
    this.days = [];
    this.routines = {};
    this.names = {};
    this.types = {};
    this.logs = {};
    this.lastValues = {};
    this.sessions = [];
    this.steps = {};
    this.meta = {};
  }
}
